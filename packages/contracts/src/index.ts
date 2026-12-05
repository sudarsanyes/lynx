export type ProviderId = "mock" | "music-assistant" | "spotify";
export type SessionTrackCount = 10;
export type SessionStatus =
  | "ready"
  | "playing"
  | "paused"
  | "stopped"
  | "completed";

export type SessionPreparationPhase =
  | "searching-catalogue"
  | "resolving-tracks"
  | "checking-playability"
  | "shuffling-queue";

export interface SessionPreparationProgress {
  phase: SessionPreparationPhase;
  resolvedTrackCount: number;
  requiredTrackCount: SessionTrackCount;
}

export interface PrepareSessionRequest {
  moodPrompt: string;
  providerId: ProviderId;
}

/** Internal generator input; shared so mock and future AI adapters use the same shape. */
export interface MoodSearchRequest {
  moodPrompt: string;
  requiredTrackCount: SessionTrackCount;
}

export interface Track {
  id: string;
  providerId: ProviderId;
  providerTrackId: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  language?: string;
  releaseYear?: number;
  durationMs: number;
  artworkUrl?: string | null;
}

/** Internal candidate result passed to the backend session service; never returned as the public queue. */
export interface MoodSearchResult {
  tracks: Track[];
  matchedThemes: string[];
}

export interface PlaybackDevice {
  id: string;
  providerId: ProviderId;
  name: string;
  model?: string;
}

export interface MusicAssistantConnectRequest {
  serverAddress: string;
  port: number;
  accessToken: string;
}

export interface MusicAssistantPlayer {
  id: string;
  name: string;
  available: boolean;
  playbackState?: string;
}

export type MusicAssistantConnectionStatus =
  | { connected: false }
  | {
      connected: true;
      serverAddress: string;
      port: number;
      serverName: string;
      serverVersion: string;
      players: MusicAssistantPlayer[];
    };

/**
 * Public client snapshot. The backend owns the queue and deliberately returns
 * only the current track and session progress, never the full track list.
 */
export interface SessionSnapshot {
  id: string;
  providerId: ProviderId;
  moodPrompt: string;
  status: SessionStatus;
  currentTrack: Track | null;
  currentTrackNumber: number;
  totalTracks: SessionTrackCount;
  selectedDevice: PlaybackDevice | null;
  positionMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface PrepareSessionResponse {
  session: SessionSnapshot;
}

export type SessionCommand = "play" | "pause" | "stop" | "reset";

export interface SessionCommandRequest {
  sessionId: string;
  command: SessionCommand;
}

export interface SessionCommandResponse {
  command: SessionCommand;
  session: SessionSnapshot | null;
}
