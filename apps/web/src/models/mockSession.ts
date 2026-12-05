import type {
  PrepareSessionRequest,
  SessionCommandRequest,
  SessionCommandResponse,
  SessionSnapshot,
} from "@lynx/contracts";

export function createMockSessionSnapshot(
  request: PrepareSessionRequest,
): SessionSnapshot {
  const timestamp = new Date().toISOString();

  return {
    id: "mock-session-" + crypto.randomUUID(),
    providerId: request.providerId,
    moodPrompt: request.moodPrompt,
    status: "playing",
    currentTrack: {
      id: "mock-track-uyire",
      providerId: request.providerId,
      providerTrackId: "mock-uyire-bombay-1995",
      title: "Uyire",
      artist: "A. R. Rahman",
      album: "Bombay",
      releaseYear: 1995,
      durationMs: 248_000,
      artworkUrl: null,
    },
    currentTrackNumber: 3,
    totalTracks: 10,
    selectedDevice: null,
    positionMs: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function applyMockSessionCommand(
  session: SessionSnapshot,
  request: SessionCommandRequest,
): SessionCommandResponse {
  if (request.sessionId !== session.id || request.command === "reset") {
    return { command: request.command, session: null };
  }

  const statusByCommand = {
    play: "playing",
    pause: "paused",
    stop: "stopped",
  } as const;

  return {
    command: request.command,
    session: {
      ...session,
      status: statusByCommand[request.command],
      positionMs: request.command === "stop" ? 0 : session.positionMs,
      updatedAt: new Date().toISOString(),
    },
  };
}