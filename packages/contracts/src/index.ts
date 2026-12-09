export type ProviderId = "mock" | "music-assistant" | "spotify";
export type SessionTrackCount = 10;
export type MoodSearchCandidateCount = 20;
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
  selectedDeviceId?: string | null;
}

/** Internal mood-search input shared by all curation adapters. */
export interface MoodSearchRequest {
  moodPrompt: string;
  requiredTrackCount: SessionTrackCount;
  candidateCount: MoodSearchCandidateCount;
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

/** A real-world song suggestion generated from a listener mood, before provider resolution. */
export interface MoodTrackSuggestion {
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
}

/** Development-only response details for inspecting Gemini shortlist generation. */
export interface MoodSearchDiagnostic {
  model: string;
  prompt: {
    systemInstruction: string;
    userPrompt: string;
  };
  returnedSuggestionCount: number;
  rawResponse: string;
}

/** Twenty ranked song suggestions, later resolved against the selected provider. */
export interface MoodSearchResult {
  suggestions: MoodTrackSuggestion[];
  matchedThemes: string[];
  /** Short user-facing paraphrase of the listener's mood prompt. */
  moodSummary?: string;
  debug?: MoodSearchDiagnostic;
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
 * Public session snapshot. The backend keeps the queue private by default;
 * the full order is returned only through the explicit queue-reveal endpoint.
 */
export interface SessionSnapshot {
  id: string;
  providerId: ProviderId;
  moodPrompt: string;
  /** Gemini-generated short caption for the mood, retained with the session. */
  moodSummary?: string;
  status: SessionStatus;
  currentTrack: Track | null;
  currentTrackNumber: number;
  totalTracks: SessionTrackCount;
  selectedDevice: PlaybackDevice | null;
  positionMs: number;
  /** Aggregate duration still queued, including the unplayed part of the current track. */
  queueRemainingMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionQueueResponse {
  sessionId: string;
  tracks: Track[];
}

export interface SessionArtworkResponse {
  artworkUrl: string | null;
}

export interface PrepareSessionResponse {
  session: SessionSnapshot;
  /** Development-only model diagnostic; removed by the API in production. */
  debug?: MoodSearchDiagnostic;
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
