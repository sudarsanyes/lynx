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

export interface Track {
  id: string;
  providerId: ProviderId;
  providerTrackId: string;
  title: string;
  artist: string;
  album: string;
  releaseYear?: number;
  durationMs: number;
  artworkUrl?: string | null;
}

export interface PlaybackDevice {
  id: string;
  providerId: ProviderId;
  name: string;
  model?: string;
}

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