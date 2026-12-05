import Fastify from "fastify";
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
import { MockMoodSearchService } from "./mockMoodSearchService.js";
import { MockSessionService } from "./mockSessionService.js";

const app = Fastify({ logger: true });
const sessionService = new MockSessionService(new MockMoodSearchService());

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

  try {
    return await sessionService.prepare(body as unknown as PrepareSessionRequest);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Could not prepare a mood mix.";
    return reply.code(422).send({ error: message });
  }
});

app.get<{ Params: { sessionId: string } }>("/api/sessions/:sessionId", async (request, reply) => {
  let session;
  try {
    session = await sessionService.get(request.params.sessionId);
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
    const command = request.body?.command;
    if (command !== "play" && command !== "pause" && command !== "stop" && command !== "reset") {
      return reply.code(400).send({ error: "Unsupported session command." });
    }
    try {
      return await sessionService.command({
        sessionId: request.params.sessionId,
        command: command as SessionCommand,
      });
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
