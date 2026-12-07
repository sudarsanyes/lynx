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
import {
  commandMusicAssistantQueue,
  getMusicAssistantQueueState,
  getMusicAssistantStatus,
  playMusicAssistantTrack,
  resolveMusicAssistantCandidate,
} from "./musicAssistantProvider.js";

interface StoredMockSession {
  snapshot: SessionSnapshot;
  queue: Track[];
  lastAdvancedAt: number;
  selectedDeviceId: string | null;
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
    const result = await this.moodSearch.search({
      moodPrompt: request.moodPrompt,
      requiredTrackCount: 10,
      candidateCount: 20,
    });

    let distinctPlayableTracks: Track[];
    let selectedDevice: SessionSnapshot["selectedDevice"] = null;
    let selectedDeviceId: string | null = null;

    if (request.providerId === "music-assistant") {
      const connection = getMusicAssistantStatus();
      if (!connection.connected) {
        throw new Error("Connect Music Assistant in Settings before preparing a mix.");
      }
      selectedDeviceId = request.selectedDeviceId ?? null;
      const player = connection.players.find((item) => item.id === selectedDeviceId && item.available);
      if (!player || !selectedDeviceId) {
        throw new Error("Choose an available Music Assistant playback device in Settings.");
      }
      selectedDevice = {
        id: player.id,
        providerId: "music-assistant",
        name: player.name,
      };
      distinctPlayableTracks = await resolveTenMusicAssistantTracks(result.tracks);
    } else if (request.providerId === "mock") {
      distinctPlayableTracks = Array.from(
        new Map(result.tracks
          .slice(0, 10)
          .filter((track) => track.durationMs > 0)
          .map((track) => [track.providerTrackId, track])).values(),
      );
    } else {
      throw new Error("This provider is not available yet.");
    }

    if (distinctPlayableTracks.length !== 10) {
      if (request.providerId === "music-assistant") {
        throw new Error(`Music Assistant resolved only ${distinctPlayableTracks.length} of 10 distinct playable tracks. No partial mix was queued.`);
      }
      throw new Error("A complete mix could not be prepared. Ten distinct playable tracks are required.");
    }

    const queue = shuffleOnce(distinctPlayableTracks);
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    const snapshot: SessionSnapshot = {
      id: `${request.providerId}-session-${crypto.randomUUID()}`,
      providerId: request.providerId,
      moodPrompt: request.moodPrompt.trim(),
      status: "ready",
      currentTrack: queue[0],
      currentTrackNumber: 1,
      totalTracks: 10,
      selectedDevice,
      positionMs: 0,
      queueRemainingMs: queue.reduce((total, track) => total + track.durationMs, 0),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const stored = { snapshot, queue, lastAdvancedAt: now, selectedDeviceId };
    this.sessions.set(snapshot.id, stored);
    return { session: this.withQueueRemaining(stored) };
  }

  async get(sessionId: string): Promise<SessionSnapshot | null> {
    const stored = this.sessions.get(sessionId);
    if (!stored) return null;
    if (stored.snapshot.providerId === "music-assistant" && stored.selectedDeviceId) {
      await this.refreshMusicAssistantState(stored);
      return this.withQueueRemaining(stored);
    }
    this.advanceIfPlaying(stored, Date.now());
    return this.withQueueRemaining(stored);
  }

  async command(request: SessionCommandRequest): Promise<SessionCommandResponse> {
    const stored = this.sessions.get(request.sessionId);
    if (!stored) return { command: request.command, session: null };

    const now = Date.now();
    if (stored.snapshot.providerId === "mock") this.advanceIfPlaying(stored, now);

    if (stored.snapshot.providerId === "music-assistant" && stored.selectedDeviceId) {
      if (request.command === "reset") {
        await commandMusicAssistantQueue(stored.selectedDeviceId, "stop");
        await commandMusicAssistantQueue(stored.selectedDeviceId, "clear");
        this.sessions.delete(request.sessionId);
        return { command: request.command, session: null };
      }

      if (request.command === "play") {
        if (stored.snapshot.status === "ready" || stored.snapshot.status === "stopped") {
          await playMusicAssistantTrack(stored.selectedDeviceId, stored.queue[0]);
          if (stored.snapshot.status === "stopped") {
            stored.snapshot = {
              ...stored.snapshot,
              currentTrack: stored.queue[0],
              currentTrackNumber: 1,
              positionMs: 0,
            };
          }
        } else {
          await commandMusicAssistantQueue(stored.selectedDeviceId, "play");
        }
      } else {
        await commandMusicAssistantQueue(stored.selectedDeviceId, request.command);
      }
    }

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
      return { command: request.command, session: this.withQueueRemaining(stored) };
    }

    const status: SessionStatus = request.command === "pause" ? "paused" : "playing";
    stored.snapshot = {
      ...stored.snapshot,
      status,
      updatedAt: new Date(now).toISOString(),
    };
    stored.lastAdvancedAt = now;
    return { command: request.command, session: this.withQueueRemaining(stored) };
  }

  private withQueueRemaining(stored: StoredMockSession): SessionSnapshot {
    const currentIndex = Math.max(
      0,
      Math.min(stored.snapshot.currentTrackNumber - 1, stored.queue.length - 1),
    );
    const currentTrack = stored.queue[currentIndex];
    const currentTrackRemainingMs = currentTrack
      ? Math.max(0, currentTrack.durationMs - Math.max(0, stored.snapshot.positionMs))
      : 0;
    const laterTracksRemainingMs = stored.queue
      .slice(currentIndex + 1)
      .reduce((total, track) => total + track.durationMs, 0);

    return {
      ...stored.snapshot,
      queueRemainingMs: currentTrackRemainingMs + laterTracksRemainingMs,
    };
  }

  private async refreshMusicAssistantState(stored: StoredMockSession): Promise<void> {
    if (!stored.selectedDeviceId || stored.snapshot.status !== "playing") return;
    const remote = await getMusicAssistantQueueState(stored.selectedDeviceId);
    if (!remote) return;

    const now = Date.now();
    const remoteTrackIndex = remote.currentTrackUri
      ? stored.queue.findIndex((track) => track.providerTrackId === remote.currentTrackUri)
      : -1;

    // MA can advance its own queue item while remaining in the playing state.
    // Sync LYNX's public track metadata when MA reports an item from our lineup.
    if (remoteTrackIndex >= 0 && remoteTrackIndex !== stored.snapshot.currentTrackNumber - 1) {
      const currentTrack = stored.queue[remoteTrackIndex];
      stored.snapshot = {
        ...stored.snapshot,
        status: "playing",
        currentTrack,
        currentTrackNumber: remoteTrackIndex + 1,
        positionMs: remote.elapsedTimeMs,
        updatedAt: new Date(now).toISOString(),
      };
      stored.lastAdvancedAt = now;
      return;
    }

    const currentTrackNumber = stored.snapshot.currentTrackNumber;
    const currentTrack = stored.queue[currentTrackNumber - 1];
    const elapsedEstimate = stored.snapshot.positionMs + Math.max(0, now - stored.lastAdvancedAt);
    const elapsedMs = remote.state === "paused"
      ? remote.elapsedTimeMs
      : Math.max(remote.elapsedTimeMs, elapsedEstimate);

    if (remote.state === "playing" || remote.state === "paused") {
      if (remote.state === "playing" && elapsedMs >= currentTrack.durationMs - 1_500) {
        await this.advanceMusicAssistantTrack(stored, now);
        return;
      }

      stored.snapshot = {
        ...stored.snapshot,
        status: remote.state,
        positionMs: elapsedMs,
        updatedAt: new Date(now).toISOString(),
      };
      stored.lastAdvancedAt = now;
      return;
    }

    if (remote.state !== "idle") return;

    const trackFinished = elapsedMs >= currentTrack.durationMs - 1_500;
    if (trackFinished) {
      await this.advanceMusicAssistantTrack(stored, now);
      return;
    }

    // Allow MA a short startup window before treating an idle queue as an external stop.
    if (now - stored.lastAdvancedAt > 30_000) {
      stored.snapshot = {
        ...stored.snapshot,
        status: "stopped",
        positionMs: remote.elapsedTimeMs,
        updatedAt: new Date(now).toISOString(),
      };
    }
  }

  private async advanceMusicAssistantTrack(stored: StoredMockSession, now: number): Promise<void> {
    const currentTrackNumber = stored.snapshot.currentTrackNumber;
    if (currentTrackNumber >= stored.queue.length) {
      const finalTrack = stored.queue[stored.queue.length - 1];
      stored.snapshot = {
        ...stored.snapshot,
        status: "completed",
        currentTrack: finalTrack,
        currentTrackNumber: stored.queue.length,
        positionMs: finalTrack.durationMs,
        updatedAt: new Date(now).toISOString(),
      };
      return;
    }

    const nextTrackNumber = currentTrackNumber + 1;
    const nextTrack = stored.queue[nextTrackNumber - 1];
    await playMusicAssistantTrack(stored.selectedDeviceId!, nextTrack);
    stored.snapshot = {
      ...stored.snapshot,
      status: "playing",
      currentTrack: nextTrack,
      currentTrackNumber: nextTrackNumber,
      positionMs: 0,
      updatedAt: new Date(now).toISOString(),
    };
    stored.lastAdvancedAt = now;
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

async function resolveTenMusicAssistantTracks(candidates: Track[]): Promise<Track[]> {
  const resolved: Track[] = [];
  const seen = new Set<string>();
  const batchSize = 4;

  for (let offset = 0; offset < candidates.length && resolved.length < 10; offset += batchSize) {
    const batch = await Promise.all(
      candidates.slice(offset, offset + batchSize).map(resolveMusicAssistantCandidate),
    );

    for (const track of batch) {
      if (!track || seen.has(track.providerTrackId)) continue;
      seen.add(track.providerTrackId);
      resolved.push(track);
      if (resolved.length === 10) break;
    }
  }

  return resolved;
}
