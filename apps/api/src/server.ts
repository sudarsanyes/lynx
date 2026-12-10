import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  MusicAssistantConnectRequest,
  PrepareSessionRequest,
  SessionCommand,
} from "@lynx/contracts";
import {
  connectToMusicAssistant,
  disconnectMusicAssistant,
  getMusicAssistantStatus,
} from "./musicAssistantProvider.js";
import { GeminiMoodSearchService } from "./geminiMoodSearchService.js";
import { MockSessionService } from "./mockSessionService.js";
import {
  authenticateSessionOwner,
  isSessionDatabaseConfigured,
} from "./supabaseSessionStore.js";
import type { SessionOwnerContext } from "./supabaseSessionStore.js";

const apiDirectory = dirname(fileURLToPath(import.meta.url));
for (const envPath of [
  resolve(apiDirectory, "../../web/.env.local"),
  resolve(apiDirectory, "../.env.local"),
]) {
  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

const app = Fastify({ logger: true });
const sessionService = new MockSessionService(new GeminiMoodSearchService());

app.addHook("onRequest", async (request, reply) => {
  const expectedToken = process.env.LYNX_PROXY_TOKEN;
  if (!expectedToken) {
    if (process.env.NODE_ENV === "production") {
      return reply.code(503).send({ error: "The API proxy secret is not configured." });
    }
    return;
  }

  const providedToken = request.headers["x-lynx-proxy-token"];
  const expected = Buffer.from(expectedToken);
  const provided = typeof providedToken === "string" ? Buffer.from(providedToken) : Buffer.alloc(0);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return reply.code(403).send({ error: "This API is available only through the SIDE A app." });
  }
});

async function getSessionOwner(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<SessionOwnerContext | null | undefined> {
  const authorization = request.headers.authorization;
  if (authorization === undefined) return null;
  if (typeof authorization !== "string" || !/^Bearer\s+\S+$/i.test(authorization)) {
    reply.code(401).send({ error: "A valid Supabase sign-in token is required." });
    return undefined;
  }
  if (!isSessionDatabaseConfigured()) {
    reply.code(503).send({ error: "Supabase session storage is not configured in the Lynx API." });
    return undefined;
  }

  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  try {
    return await authenticateSessionOwner(accessToken);
  } catch (error) {
    reply.code(401).send({
      error: error instanceof Error ? error.message : "Could not verify the Supabase session.",
    });
    return undefined;
  }
}

app.get("/api/health", async () => ({
  status: "ok",
  service: "lynx-api",
}));

app.get("/api/providers/music-assistant/status", async () =>
  getMusicAssistantStatus(),
);

app.post("/api/providers/music-assistant/connect", async (request, reply) => {
  const body = request.body as Record<string, unknown> | null;
  if (
    !body ||
    typeof body.serverAddress !== "string" ||
    typeof body.port !== "number" ||
    typeof body.accessToken !== "string"
  ) {
    return reply.code(400).send({ error: "Server address, port, and access token are required." });
  }

  try {
    return await connectToMusicAssistant(body as unknown as MusicAssistantConnectRequest);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Could not connect to Music Assistant.";
    return reply.code(502).send({ error: message });
  }
});

app.delete("/api/providers/music-assistant/connection", async () => {
  disconnectMusicAssistant();
  return { connected: false };
});

app.post("/api/sessions/prepare", async (request, reply) => {
  const body = request.body as Record<string, unknown> | null;
  if (
    !body ||
    typeof body.moodPrompt !== "string" ||
    (body.providerId !== "mock" && body.providerId !== "music-assistant") ||
    (body.selectedDeviceId !== undefined && body.selectedDeviceId !== null && typeof body.selectedDeviceId !== "string")
  ) {
    return reply.code(400).send({ error: "A mood prompt and supported music provider are required." });
  }

  const owner = await getSessionOwner(request, reply);
  if (owner === undefined) return;

  try {
    const result = await sessionService.prepare(body as unknown as PrepareSessionRequest, owner);
    if (process.env.NODE_ENV !== "production") return result;
    return { session: result.session };
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Could not prepare a mood mix.";
    const debug = error && typeof error === "object" && "debug" in error
      ? (error as { debug?: unknown }).debug
      : undefined;
    return reply.code(422).send({
      error: message,
      ...(process.env.NODE_ENV !== "production" && debug ? { debug } : {}),
    });
  }
});

app.get("/api/sessions/active", async (request, reply) => {
  const owner = await getSessionOwner(request, reply);
  if (owner === undefined) return;
  if (!owner) return reply.code(401).send({ error: "Sign in to restore your saved session." });

  try {
    return { session: await sessionService.getActive(owner) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not restore the saved session.";
    return reply.code(502).send({ error: message });
  }
});

app.post<{ Params: { sessionId: string }; Body: { providerTrackId?: unknown } }>(
  "/api/sessions/:sessionId/artwork",
  async (request, reply) => {
    const owner = await getSessionOwner(request, reply);
    if (owner === undefined) return;
    const providerTrackId = request.body?.providerTrackId;
    if (typeof providerTrackId !== "string" || providerTrackId.length > 2_000) {
      return reply.code(400).send({ error: "A valid track ID is required for artwork lookup." });
    }
    try {
      const result = await sessionService.findArtworkFallback(request.params.sessionId, providerTrackId, owner);
      if (!result) return reply.code(404).send({ error: "Session track not found." });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not find album artwork.";
      return reply.code(502).send({ error: message });
    }
  },
);

app.get<{ Params: { sessionId: string } }>("/api/sessions/:sessionId/queue", async (request, reply) => {
  const owner = await getSessionOwner(request, reply);
  if (owner === undefined) return;

  try {
    const queue = await sessionService.getQueue(request.params.sessionId, owner);
    if (!queue) return reply.code(404).send({ error: "Session not found." });
    return queue;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reveal the session queue.";
    return reply.code(502).send({ error: message });
  }
});

app.get<{ Params: { sessionId: string } }>("/api/sessions/:sessionId", async (request, reply) => {
  const owner = await getSessionOwner(request, reply);
  if (owner === undefined) return;
  let session;
  try {
    session = await sessionService.get(request.params.sessionId, owner);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read playback status.";
    return reply.code(502).send({ error: message });
  }
  if (!session) return reply.code(404).send({ error: "Session not found." });
  return { session };
});

app.post<{ Params: { sessionId: string }; Body: { command?: unknown } }>(
  "/api/sessions/:sessionId/commands",
  async (request, reply) => {
    const owner = await getSessionOwner(request, reply);
    if (owner === undefined) return;
    const command = request.body?.command;
    if (command !== "play" && command !== "pause" && command !== "stop" && command !== "reset") {
      return reply.code(400).send({ error: "Unsupported session command." });
    }
    try {
      return await sessionService.command({
        sessionId: request.params.sessionId,
        command: command as SessionCommand,
      }, owner);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not control playback.";
      return reply.code(502).send({ error: message });
    }
  },
);

const start = async () => {
  const port = Number(process.env.PORT ?? 3001);

  try {
    await app.listen({ host: "0.0.0.0", port });
  } catch (error) {
    app.log.error(error);
    process.exitCode = 1;
  }
};

void start();
