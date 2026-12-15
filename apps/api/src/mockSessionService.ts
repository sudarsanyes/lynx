import type {
  PrepareSessionRequest,
  PrepareSessionResponse,
  SessionCommandRequest,
  SessionCommandResponse,
  SessionArtworkResponse,
  SessionSnapshot,
  SessionQueueResponse,
  SessionStatus,
  MoodTrackSuggestion,
  Track,
} from "@lynx/contracts";
import type { MoodSearchConfiguration, MoodSearchService } from "./moodSearchService.js";
import { findAlbumArtwork } from "./albumArtworkService.js";
import {
  commandMusicAssistantQueue,
  getMusicAssistantQueueState,
  getMusicAssistantStatus,
  playMusicAssistantTrack,
  resolveMusicAssistantCandidate,
  type MusicAssistantCandidateMatch,
} from "./musicAssistantProvider.js";
import {
  deletePlaybackSession,
  loadPlaybackSession,
  savePlaybackSession,
} from "./supabaseSessionStore.js";
import type { PersistedPlaybackSession, SessionOwnerContext } from "./supabaseSessionStore.js";

interface StoredMockSession {
  snapshot: SessionSnapshot;
  queue: Track[];
  lastAdvancedAt: number;
  selectedDeviceId: string | null;
  ownerUserId: string | null;
}

function shuffleOnce(tracks: Track[]): Track[] {
  const shuffled = [...tracks];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

/** Backend-owned queue; ordinary session responses contain a snapshot only. */
export class MockSessionService {
  private readonly sessions = new Map<string, StoredMockSession>();

  constructor(private readonly moodSearch: MoodSearchService) {}

  async prepare(
    request: PrepareSessionRequest,
    owner: SessionOwnerContext | null = null,
    moodSearchConfiguration?: MoodSearchConfiguration,
  ): Promise<PrepareSessionResponse> {
    const result = await this.moodSearch.search({
      moodPrompt: request.moodPrompt,
      requiredTrackCount: 10,
      candidateCount: 20,
    }, moodSearchConfiguration);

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
      const resolvedCandidates = await resolveAllMusicAssistantSuggestions(result.suggestions);
      distinctPlayableTracks = resolvedCandidates.slice(0, 10).map((match) => match.track);
    } else if (request.providerId === "mock") {
      distinctPlayableTracks = result.suggestions.slice(0, 10).map((suggestion, index) => ({
        id: `mock-${crypto.randomUUID()}`,
        providerId: "mock",
        providerTrackId: `mock-${crypto.randomUUID()}`,
        title: suggestion.title,
        artist: suggestion.artist,
        album: suggestion.album ?? "",
        ...(suggestion.releaseYear ? { releaseYear: suggestion.releaseYear } : {}),
        durationMs: 210_000 + ((index * 7_919) % 80_000),
        artworkUrl: null,
      }));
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
      ...(result.moodSummary ? { moodSummary: result.moodSummary } : {}),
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

    const stored = {
      snapshot,
      queue,
      lastAdvancedAt: now,
      selectedDeviceId,
      ownerUserId: owner?.userId ?? null,
    };
    this.sessions.set(snapshot.id, stored);
    try {
      if (owner) await savePlaybackSession(owner, stored);
    } catch (error) {
      this.sessions.delete(snapshot.id);
      throw error;
    }
    return {
      session: this.withQueueRemaining(stored),
      ...(result.debug ? { debug: result.debug } : {}),
    };
  }

  async get(sessionId: string, owner: SessionOwnerContext | null = null): Promise<SessionSnapshot | null> {
    const stored = owner
      ? await this.restoreStoredSession(owner, sessionId)
      : this.sessions.get(sessionId);
    if (!stored || stored.ownerUserId !== (owner?.userId ?? null)) return null;

    if (stored.snapshot.providerId === "music-assistant" && stored.selectedDeviceId) {
      await this.refreshMusicAssistantState(stored);
    } else {
      this.advanceIfPlaying(stored, Date.now());
    }
    await this.persistIfOwned(stored, owner);
    return this.withQueueRemaining(stored);
  }

  async getQueue(
    sessionId: string,
    owner: SessionOwnerContext | null = null,
  ): Promise<SessionQueueResponse | null> {
    const stored = owner
      ? await this.restoreStoredSession(owner, sessionId)
      : this.sessions.get(sessionId);
    if (!stored || stored.ownerUserId !== (owner?.userId ?? null)) return null;
    return { sessionId, tracks: [...stored.queue] };
  }

  async findArtworkFallback(
    sessionId: string,
    providerTrackId: string,
    owner: SessionOwnerContext | null = null,
  ): Promise<SessionArtworkResponse | null> {
    const stored = owner
      ? await this.restoreStoredSession(owner, sessionId)
      : this.sessions.get(sessionId);
    if (!stored || stored.ownerUserId !== (owner?.userId ?? null)) return null;
    const track = stored.queue.find((item) => item.providerTrackId === providerTrackId);
    if (!track) return null;
    return { artworkUrl: await findAlbumArtwork(track) };
  }

  async getActive(owner: SessionOwnerContext): Promise<SessionSnapshot | null> {
    const row = await loadPlaybackSession(owner);
    if (!row) return null;
    const stored = this.fromPersisted(row);
    this.sessions.set(stored.snapshot.id, stored);
    return this.get(stored.snapshot.id, owner);
  }

  async command(
    request: SessionCommandRequest,
    owner: SessionOwnerContext | null = null,
  ): Promise<SessionCommandResponse> {
    const stored = owner
      ? await this.restoreStoredSession(owner, request.sessionId)
      : this.sessions.get(request.sessionId);
    if (!stored || stored.ownerUserId !== (owner?.userId ?? null)) {
      return { command: request.command, session: null };
    }

    const now = Date.now();
    if (stored.snapshot.providerId === "mock") this.advanceIfPlaying(stored, now);

    if (stored.snapshot.providerId === "music-assistant" && stored.selectedDeviceId) {
      if (request.command === "reset") {
        await commandMusicAssistantQueue(stored.selectedDeviceId, "stop");
        await commandMusicAssistantQueue(stored.selectedDeviceId, "clear");
        await this.deleteStoredSession(request.sessionId, owner);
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
      await this.deleteStoredSession(request.sessionId, owner);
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
      await this.persistIfOwned(stored, owner);
      return { command: request.command, session: this.withQueueRemaining(stored) };
    }

    const status: SessionStatus = request.command === "pause" ? "paused" : "playing";
    stored.snapshot = {
      ...stored.snapshot,
      status,
      updatedAt: new Date(now).toISOString(),
    };
    stored.lastAdvancedAt = now;
    await this.persistIfOwned(stored, owner);
    return { command: request.command, session: this.withQueueRemaining(stored) };
  }

  /** Stop only MA players that have an active LYNX-controlled session before desktop exit. */
  async stopForShutdown(): Promise<string[]> {
    const activeSessions = [...this.sessions.values()].filter((stored) =>
      stored.snapshot.providerId === "music-assistant" &&
      stored.selectedDeviceId &&
      (stored.snapshot.status === "playing" || stored.snapshot.status === "paused"),
    );
    const stoppedPlayers = new Set<string>();
    const failures: string[] = [];

    for (const stored of activeSessions) {
      const playerId = stored.selectedDeviceId;
      if (!playerId) continue;

      if (!stoppedPlayers.has(playerId)) {
        try {
          await commandMusicAssistantQueue(playerId, "stop");
          stoppedPlayers.add(playerId);
        } catch (error) {
          failures.push(error instanceof Error ? error.message : "Could not stop Music Assistant playback.");
        }
      }

      stored.snapshot = {
        ...stored.snapshot,
        status: "stopped",
        positionMs: 0,
        updatedAt: new Date().toISOString(),
      };
      stored.lastAdvancedAt = Date.now();
    }

    return failures;
  }

  private async restoreStoredSession(
    owner: SessionOwnerContext,
    sessionId: string,
  ): Promise<StoredMockSession | null> {
    const row = await loadPlaybackSession(owner, sessionId);
    if (!row) return null;
    const stored = this.fromPersisted(row);
    this.sessions.set(stored.snapshot.id, stored);
    return stored;
  }

  private fromPersisted(row: PersistedPlaybackSession): StoredMockSession {
    const storedLastAdvancedAt = Date.parse(row.last_advanced_at);
    return {
      snapshot: row.snapshot,
      queue: row.queue,
      selectedDeviceId: row.selected_device_id,
      lastAdvancedAt: Number.isFinite(storedLastAdvancedAt) ? storedLastAdvancedAt : Date.now(),
      ownerUserId: row.user_id,
    };
  }

  private async persistIfOwned(
    stored: StoredMockSession,
    owner: SessionOwnerContext | null,
  ): Promise<void> {
    stored.snapshot = this.withQueueRemaining(stored);
    if (owner && stored.ownerUserId === owner.userId) await savePlaybackSession(owner, stored);
  }

  private async deleteStoredSession(
    sessionId: string,
    owner: SessionOwnerContext | null,
  ): Promise<void> {
    if (owner) await deletePlaybackSession(owner);
    this.sessions.delete(sessionId);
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

async function resolveAllMusicAssistantSuggestions(
  suggestions: MoodTrackSuggestion[],
): Promise<Array<MusicAssistantCandidateMatch & { suggestionRank: number }>> {
  const resolved: Array<MusicAssistantCandidateMatch & { suggestionRank: number }> = [];
  const batchSize = 4;

  // Search every Gemini suggestion, then rank unique playable MA matches by metadata fit.
  for (let offset = 0; offset < suggestions.length; offset += batchSize) {
    const batch = await Promise.all(
      suggestions.slice(offset, offset + batchSize).map(async (suggestion, index) => ({
        match: await resolveMusicAssistantCandidate(suggestion),
        suggestionRank: offset + index,
      })),
    );
    for (const { match, suggestionRank } of batch) {
      if (match) resolved.push({ ...match, suggestionRank });
    }
  }

  resolved.sort((left, right) => right.matchScore - left.matchScore || left.suggestionRank - right.suggestionRank);
  const seen = new Set<string>();
  return resolved.filter(({ track }) => {
    if (seen.has(track.providerTrackId)) return false;
    seen.add(track.providerTrackId);
    return true;
  });
}
