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
  status: SessionSnapshot["status"];
}

export function toNowPlayingViewModel(
  session: SessionSnapshot,
): NowPlayingViewModel {
  const currentTrackNumber = Math.max(
    0,
    Math.min(session.currentTrackNumber, session.totalTracks),
  );

  return {
    title: session.currentTrack?.title ?? "nothing playing",
    artist: session.currentTrack?.artist ?? "",
    album: session.currentTrack?.album ?? "",
    releaseYear: session.currentTrack?.releaseYear,
    artworkUrl: session.currentTrack?.artworkUrl ?? null,
    currentTrackNumber,
    totalTracks: session.totalTracks,
    progressPercent: (currentTrackNumber / session.totalTracks) * 100,
    status: session.status,
  };
}