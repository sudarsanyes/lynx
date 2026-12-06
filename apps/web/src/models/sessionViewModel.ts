import type { SessionSnapshot } from "@lynx/contracts";

export interface NowPlayingViewModel {
  title: string;
  artist: string;
  album: string;
  releaseYear?: number;
  artworkUrl: string | null;
  currentTrackNumber: number;
  totalTracks: number;
  progressPercent: number;
  elapsedTime: string;
  remainingTime: string;
  positionMs: number;
  durationMs: number;
  queueRemainingMessage: string;
  status: SessionSnapshot["status"];
}

function formatTime(milliseconds: number): string {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function toNowPlayingViewModel(
  session: SessionSnapshot,
): NowPlayingViewModel {
  const currentTrackNumber = Math.max(
    0,
    Math.min(session.currentTrackNumber, session.totalTracks),
  );
  const durationMs = Math.max(0, session.currentTrack?.durationMs ?? 0);
  const positionMs = Math.min(durationMs, Math.max(0, session.positionMs));
  const remainingMs = Math.max(0, durationMs - positionMs);
  const queueRemainingMinutes = Math.ceil(Math.max(0, session.queueRemainingMs) / 60_000);
  const queueRemainingMessage = queueRemainingMinutes > 0
    ? `about ${queueRemainingMinutes} more ${queueRemainingMinutes === 1 ? "minute" : "mins"} of awesomeness queued up for you`
    : "you made it through the whole mix—take a bow";

  return {
    title: session.currentTrack?.title ?? "nothing playing",
    artist: session.currentTrack?.artist ?? "",
    album: session.currentTrack?.album ?? "",
    releaseYear: session.currentTrack?.releaseYear,
    artworkUrl: session.currentTrack?.artworkUrl ?? null,
    currentTrackNumber,
    totalTracks: session.totalTracks,
    progressPercent: durationMs > 0 ? (positionMs / durationMs) * 100 : 0,
    elapsedTime: formatTime(positionMs),
    remainingTime: formatTime(remainingMs),
    positionMs,
    durationMs,
    queueRemainingMessage,
    status: session.status,
  };
}
