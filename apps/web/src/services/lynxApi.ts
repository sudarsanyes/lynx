import type {
  PrepareSessionRequest,
  PrepareSessionResponse,
  SessionCommandRequest,
  SessionArtworkResponse,
  SessionCommandResponse,
  SessionQueueResponse,
  SessionSnapshot,
} from "@lynx/contracts";
import { getSavedSecret } from "./desktopSettings";


function logGeminiDiagnostic(label: string, value: unknown): void {
  const diagnostic = value && typeof value === "object"
    ? value as Record<string, unknown>
    : { details: value };
  console.group(`[LYNX Gemini debug] ${label}`);
  console.log("Model:", diagnostic.model);
  const prompt = diagnostic.prompt && typeof diagnostic.prompt === "object"
    ? diagnostic.prompt as Record<string, unknown>
    : null;
  if (typeof prompt?.systemInstruction === "string") {
    console.log("System instruction:\n" + prompt.systemInstruction);
  }
  if (typeof prompt?.userPrompt === "string") {
    console.log("User prompt JSON:\n" + prompt.userPrompt);
  }
  if (typeof diagnostic.rawResponse === "string") {
    try {
      const response = JSON.parse(diagnostic.rawResponse) as { suggestions?: unknown };
      if (Array.isArray(response.suggestions)) {
        console.table(response.suggestions);
      } else {
        console.log("Gemini response:", response);
      }
    } catch {
      console.log("Gemini raw response:", diagnostic.rawResponse);
    }
  }
  console.groupEnd();
}

function requestHeaders(accessToken?: string, hasJsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasJsonBody) headers["content-type"] = "application/json";
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  return headers;
}

async function geminiConfigurationHeaders(): Promise<Record<string, string>> {
  try {
    const apiKey = (await getSavedSecret("geminiApiKey"))?.trim();
    const model = window.localStorage.getItem("lynx.geminiModel")?.trim();
    return {
      ...(apiKey ? { "x-gemini-api-key": apiKey } : {}),
      ...(model ? { "x-gemini-model": model } : {}),
    };
  } catch {
    return {};
  }
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json() as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // Use the status message below when the response is not JSON.
  }
  return `LYNX API returned HTTP ${response.status}.`;
}

export async function prepareSession(
  request: PrepareSessionRequest,
  accessToken?: string,
): Promise<SessionSnapshot> {
  const response = await fetch("/api/sessions/prepare", {
    method: "POST",
    headers: { ...requestHeaders(accessToken, true), ...await geminiConfigurationHeaders() },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown; debug?: unknown } | null;
    if (body?.debug) logGeminiDiagnostic("Shortlist rejected", body.debug);
    throw new Error(typeof body?.error === "string" ? body.error : `LYNX API returned HTTP ${response.status}.`);
  }
  const result = await response.json() as PrepareSessionResponse;
  if (result.debug) logGeminiDiagnostic("Shortlist received", result.debug);
  return result.session;
}

export async function getSession(
  sessionId: string,
  accessToken?: string,
): Promise<SessionSnapshot> {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    headers: requestHeaders(accessToken),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const result = await response.json() as { session: SessionSnapshot };
  return result.session;
}

export async function findSessionTrackArtwork(
  sessionId: string,
  providerTrackId: string,
  accessToken?: string,
): Promise<string | null> {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/artwork`, {
    method: "POST",
    headers: requestHeaders(accessToken, true),
    body: JSON.stringify({ providerTrackId }),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const result = await response.json() as SessionArtworkResponse;
  return result.artworkUrl;
}

export async function getSessionQueue(
  sessionId: string,
  accessToken?: string,
): Promise<SessionQueueResponse> {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/queue`, {
    headers: requestHeaders(accessToken),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  return await response.json() as SessionQueueResponse;
}

export async function getActiveSession(accessToken: string): Promise<SessionSnapshot | null> {
  const response = await fetch("/api/sessions/active", {
    headers: requestHeaders(accessToken),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const result = await response.json() as { session: SessionSnapshot | null };
  return result.session;
}

export async function sendSessionCommand(
  request: SessionCommandRequest,
  accessToken?: string,
): Promise<SessionCommandResponse> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(request.sessionId)}/commands`,
    {
      method: "POST",
      headers: requestHeaders(accessToken, true),
      body: JSON.stringify({ command: request.command }),
    },
  );
  if (!response.ok) throw new Error(await errorMessage(response));
  return await response.json() as SessionCommandResponse;
}
