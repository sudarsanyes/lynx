import type {
  PrepareSessionRequest,
  PrepareSessionResponse,
  SessionCommandRequest,
  SessionCommandResponse,
  SessionSnapshot,
} from "@lynx/contracts";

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
): Promise<SessionSnapshot> {
  const response = await fetch("/api/sessions/prepare", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const result = await response.json() as PrepareSessionResponse;
  return result.session;
}

export async function getSession(sessionId: string): Promise<SessionSnapshot> {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`);
  if (!response.ok) throw new Error(await errorMessage(response));
  const result = await response.json() as { session: SessionSnapshot };
  return result.session;
}

export async function sendSessionCommand(
  request: SessionCommandRequest,
): Promise<SessionCommandResponse> {
  const response = await fetch(
    `/api/sessions/${encodeURIComponent(request.sessionId)}/commands`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: request.command }),
    },
  );
  if (!response.ok) throw new Error(await errorMessage(response));
  return await response.json() as SessionCommandResponse;
}
