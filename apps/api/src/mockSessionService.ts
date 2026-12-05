import type {
  PrepareSessionRequest,
  PrepareSessionResponse,
  SessionCommandRequest,
  SessionCommandResponse,
  SessionSnapshot,
  SessionStatus,
  Track,
} from "@lynx/contracts";
import type { MoodSearchService } from "./mockMoodSearchService.js";

interface StoredMockSession {
  snapshot: SessionSnapshot;
  queue: Track[];
  lastAdvancedAt: number;
}

function shuffleOnce(tracks: Track[]): Track[] {
  const shuffled = [...tracks];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

/** Backend-owned in-memory session queue; public responses contain a snapshot only. */
export class MockSessionService {
  private readonly sessions = new Map<string, StoredMockSession>();

  constructor(private readonly moodSearch: MoodSearchService) {}

  async prepare(request: PrepareSessionRequest): Promise<PrepareSessionResponse> {
    if (request.providerId !== "mock") {
      throw new Error("This session endpoint currently supports the mock provider only.");
    }

    const result = await this.moodSearch.search({
      moodPrompt: request.moodPrompt,
      requiredTrackCount: 10,
    });
    const distinctPlayableTracks = Array.from(
      new Map(result.tracks
        .filter((track) => track.durationMs > 0)
        .map((track) => [track.providerTrackId, track])).values(),
    );

    if (distinctPlayableTracks.length !== 10) {
      throw new Error("A complete mix could not be prepared. Ten distinct playable tracks are required.");
    }

    const queue = shuffleOnce(distinctPlayableTracks);
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    const snapshot: SessionSnapshot = {
      id: `mock-session-${crypto.randomUUID()}`,
      providerId: "mock",
      moodPrompt: request.moodPrompt.trim(),
      status: "ready",
      currentTrack: queue[0],
      currentTrackNumber: 1,
      totalTracks: 10,
      selectedDevice: null,
      positionMs: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    this.sessions.set(snapshot.id, { snapshot, queue, lastAdvancedAt: now });
    return { session: snapshot };
  }

  get(sessionId: string): SessionSnapshot | null {
    const stored = this.sessions.get(sessionId);
    if (!stored) return null;
    this.advanceIfPlaying(stored, Date.now());
    return stored.snapshot;
  }

  command(request: SessionCommandRequest): SessionCommandResponse {
    const stored = this.sessions.get(request.sessionId);
    if (!stored) return { command: request.command, session: null };

    const now = Date.now();
    this.advanceIfPlaying(stored, now);

    if (request.command === "reset") {
      this.sessions.delete(request.sessionId);
      return { command: request.command, session: null };
    }

    if (request.command === "stop") {
      stored.snapshot = {
        ...stored.snapshot,
        status: "stopped",
        positionMs: 0,
        updatedAt: new Date(now).toISOString(),
      };
      stored.lastAdvancedAt = now;
      return { command: request.command, session: stored.snapshot };
    }

    const status: SessionStatus = request.command === "pause" ? "paused" : "playing";
    stored.snapshot = {
      ...stored.snapshot,
      status,
      updatedAt: new Date(now).toISOString(),
    };
    stored.lastAdvancedAt = now;
    return { command: request.command, session: stored.snapshot };
  }

  private advanceIfPlaying(stored: StoredMockSession, now: number): void {
    if (stored.snapshot.status !== "playing") return;

    let positionMs = stored.snapshot.positionMs + Math.max(0, now - stored.lastAdvancedAt);
    let currentTrackNumber = stored.snapshot.currentTrackNumber;
    let status: SessionStatus = stored.snapshot.status;

    while (positionMs >= stored.queue[currentTrackNumber - 1].durationMs) {
      positionMs -= stored.queue[currentTrackNumber - 1].durationMs;
      if (currentTrackNumber === stored.queue.length) {
        currentTrackNumber = stored.queue.length;
        positionMs = stored.queue[currentTrackNumber - 1].durationMs;
        status = "completed";
        break;
      }
      currentTrackNumber += 1;
    }

    stored.snapshot = {
      ...stored.snapshot,
      status,
      currentTrack: stored.queue[currentTrackNumber - 1],
      currentTrackNumber,
      positionMs,
      updatedAt: new Date(now).toISOString(),
    };
    stored.lastAdvancedAt = now;
  }
}
