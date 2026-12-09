import "../styles/now-playing.css";
import { useEffect, useState } from "react";
import { PlaybackIcon } from "../components/PlaybackIcon";
import { toNowPlayingViewModel } from "../models/sessionViewModel";
import type {
  SessionCommand,
  SessionCommandRequest,
  SessionQueueResponse,
  SessionSnapshot,
} from "@lynx/contracts";

type NowPlayingViewProps = {
  session: SessionSnapshot | null;
  onRevealQueue: (sessionId: string) => Promise<SessionQueueResponse>;
  onFindAlbumArtwork: (sessionId: string, providerTrackId: string) => Promise<string | null>;
  onCommand: (request: SessionCommandRequest) => void;
  onOpenMood: () => void;
  errorMessage: string | null;
};

export function NowPlayingView({
  session,
  onRevealQueue,
  onFindAlbumArtwork,
  onCommand,
  onOpenMood,
  errorMessage,
}: NowPlayingViewProps) {
  const [revealedQueue, setRevealedQueue] = useState<SessionQueueResponse | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [failedArtworkUrl, setFailedArtworkUrl] = useState<string | null>(null);
  const [fallbackArtwork, setFallbackArtwork] = useState<{ key: string; url: string } | null>(null);
  const [artworkLookupKey, setArtworkLookupKey] = useState<string | null>(null);

  useEffect(() => {
    setRevealedQueue(null);
    setQueueError(null);
  }, [session?.id]);

  useEffect(() => {
    setFailedArtworkUrl(null);
    setFallbackArtwork(null);
    setArtworkLookupKey(null);

    const track = session?.currentTrack;
    if (!session || !track?.providerTrackId || !track.artworkUrl?.startsWith("data:image/svg+xml")) return;

    const key = `${session.id}:${track.providerTrackId}`;
    let active = true;
    setArtworkLookupKey(key);
    void onFindAlbumArtwork(session.id, track.providerTrackId)
      .then((url) => {
        if (active && url) setFallbackArtwork({ key, url });
      })
      .catch(() => {
        // Keep the local cover when the open artwork catalogue has no match.
      });
    return () => { active = false; };
  }, [session?.id, session?.currentTrack?.providerTrackId, session?.currentTrack?.artworkUrl, onFindAlbumArtwork]);

  if (!session) {
    return (
      <section className="view-panel now-playing-view empty-now-playing">
        <h1 className="track-title">nothing playing</h1>
        <p>start with a mood to make a set of ten.</p>
        <button className="reset-session" type="button" onClick={onOpenMood}>
          go to mood <span aria-hidden="true">→</span>
        </button>
      </section>
    );
  }

  const activeSession = session;
  const viewModel = toNowPlayingViewModel(activeSession);
  const isPlaying = viewModel.status === "playing";
  const queueIsVisible = revealedQueue?.sessionId === activeSession.id;
  const activeSessionId = activeSession.id;
  const currentArtworkKey = `${activeSession.id}:${activeSession.currentTrack?.providerTrackId ?? ""}`;
  const displayedArtworkUrl = fallbackArtwork?.key === currentArtworkKey
    ? fallbackArtwork.url
    : viewModel.artworkUrl;

  async function handleArtworkError() {
    if (displayedArtworkUrl) setFailedArtworkUrl(displayedArtworkUrl);
    if (!activeSession.currentTrack || artworkLookupKey === currentArtworkKey) return;

    setArtworkLookupKey(currentArtworkKey);
    try {
      const fallbackUrl = await onFindAlbumArtwork(activeSessionId, activeSession.currentTrack.providerTrackId);
      if (fallbackUrl) setFallbackArtwork({ key: currentArtworkKey, url: fallbackUrl });
    } catch {
      // The local cover/abstract placeholder remains available if lookup fails.
    }
  }

  function sendCommand(command: SessionCommand) {
    onCommand({ sessionId: activeSessionId, command });
  }

  async function toggleQueue() {
    if (queueIsVisible) {
      setRevealedQueue(null);
      setQueueError(null);
      return;
    }
    if (queueLoading) return;

    setQueueLoading(true);
    setQueueError(null);
    try {
      setRevealedQueue(await onRevealQueue(activeSessionId));
    } catch (error) {
      setQueueError(error instanceof Error ? error.message : "Could not reveal the queue.");
    } finally {
      setQueueLoading(false);
    }
  }

  return (
    <section className="view-panel now-playing-view" aria-label="Now Playing">
      {errorMessage && <p className="playback-error" role="alert">{errorMessage}</p>}
      <div className="now-playing-hero">
        <div
          className="album-art"
          role="img"
          aria-label={"Monochrome abstract artwork for " + viewModel.title}
        >
          {displayedArtworkUrl && failedArtworkUrl !== displayedArtworkUrl ? (
            <img
              className="album-art-image"
              src={displayedArtworkUrl}
              alt=""
              onError={() => void handleArtworkError()}
            />
          ) : (
            <>
              <span className="album-art-ring album-art-ring-one" />
              <span className="album-art-ring album-art-ring-two" />
              <span className="album-art-center" />
              <span className="album-art-caption">SIDE A</span>
            </>
          )}
        </div>

        <div className="transport" role="group" aria-label="Playback controls">
          <button
            className="icon-control"
            type="button"
            onClick={() => sendCommand(isPlaying ? "pause" : "play")}
            disabled={viewModel.status === "completed"}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            <PlaybackIcon name={isPlaying ? "pause" : "play"} />
          </button>
          <button
            className="icon-control"
            type="button"
            onClick={() => sendCommand("stop")}
            disabled={viewModel.status === "stopped" || viewModel.status === "completed"}
            aria-label="Stop"
          >
            <PlaybackIcon name="stop" />
          </button>
        </div>
      </div>

      <div className="track-details">
        <div className="track-heading-row">
          <h1 className="track-title">
            <button
              className="track-title-queue-toggle"
              type="button"
              onClick={() => void toggleQueue()}
              aria-expanded={queueIsVisible}
              aria-controls="revealed-playback-queue"
              aria-label={queueIsVisible ? "Hide planned track order" : "Reveal planned track order"}
            >
              {viewModel.title}
            </button>
          </h1>
          <p className="session-count" aria-live="polite">
            {viewModel.currentTrackNumber} <span>/ {viewModel.totalTracks}</span>
          </p>
        </div>
        <p className="track-artist">{viewModel.artist}</p>
        <p className="track-album">
          {viewModel.album}
          {viewModel.releaseYear ? " (" + viewModel.releaseYear + ")" : ""}
        </p>
      </div>

      {(queueLoading || queueError || queueIsVisible) && (
        <section
          className="queue-reveal-panel"
          id="revealed-playback-queue"
          aria-label="Planned playing order"
        >
          {queueLoading && <p className="queue-reveal-status" role="status">unfolding the set…</p>}
          {queueError && <p className="queue-reveal-error" role="alert">{queueError}</p>}
          {queueIsVisible && (
            <ol
              className="revealed-playback-queue"
              aria-label="Tap the list to tuck it away"
              onClick={() => setRevealedQueue(null)}
            >
              {revealedQueue.tracks.map((track, index) => {
                const isCurrent = index + 1 === viewModel.currentTrackNumber;
                return (
                  <li
                    className={isCurrent ? "revealed-queue-track is-current" : "revealed-queue-track"}
                    key={track.providerTrackId}
                  >
                    <span className="revealed-queue-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="revealed-queue-copy">
                      <span>{track.title}</span>
                      <span>{track.artist}</span>
                    </span>
                    {isCurrent && <span className="revealed-queue-marker" aria-label="now playing">&#9834;</span>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      <div className="player-controls">
        <div
          className="session-progress"
          role="progressbar"
          aria-label="Track progress"
          aria-valuemin={0}
          aria-valuemax={viewModel.durationMs}
          aria-valuenow={viewModel.positionMs}
          aria-valuetext={`${viewModel.elapsedTime} elapsed, ${viewModel.remainingTime} remaining`}
        >
          <span style={{ width: viewModel.progressPercent + "%" }} />
        </div>
        <div className="track-time-labels" aria-hidden="true">
          <span>{viewModel.elapsedTime}</span>
          <span>−{viewModel.remainingTime}</span>
        </div>
        <p className="queue-time-remaining">{viewModel.queueRemainingMessage}</p>
        <p className="preview-note">mock playback preview</p>
        <button className="reset-session" type="button" onClick={() => sendCommand("reset")}>
          reset session
        </button>
      </div>
    </section>
  );
}
