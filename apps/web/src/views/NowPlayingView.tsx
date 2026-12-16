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
  isMiniPlayer: boolean;
  onToggleMiniPlayer: () => void;
};

export function NowPlayingView({
  session,
  onRevealQueue,
  onFindAlbumArtwork,
  onCommand,
  onOpenMood,
  errorMessage,
  isMiniPlayer,
  onToggleMiniPlayer,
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
    const needsCatalogueArtwork = !track?.artworkUrl || track.artworkUrl.startsWith("data:image/svg+xml");
    if (!session || !track?.providerTrackId || !needsCatalogueArtwork) return;

    const key = `${session.id}:${track.providerTrackId}`;
    let active = true;
    setArtworkLookupKey(key);
    void onFindAlbumArtwork(session.id, track.providerTrackId)
      .then((url) => {
        if (!active) return;
        if (url) setFallbackArtwork({ key, url });
        else if (track.artworkUrl) setFailedArtworkUrl(track.artworkUrl);
      })
      .catch(() => {
        if (active && track.artworkUrl) setFailedArtworkUrl(track.artworkUrl);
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

  function renderAlbumArtwork(className = "") {
    return (
      <div
        className={`album-art ${className}`.trim()}
        role="img"
        aria-label={`Album artwork for ${viewModel.title}`}
        title={viewModel.title}
      >
        {displayedArtworkUrl && failedArtworkUrl !== displayedArtworkUrl ? (
          <img
            className="album-art-image"
            src={displayedArtworkUrl}
            alt=""
            onError={() => void handleArtworkError()}
          />
        ) : (
          <img className="album-art-image" src="/side-a-icon.svg" alt="" />
        )}
      </div>
    );
  }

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

  if (isMiniPlayer) {
    return (
      <section className="view-panel mini-player-view" aria-label="SIDE A mini player">
        <div className="mini-player-topbar">
          <span className="mini-player-wordmark">side a<span>.</span></span>
          <div className="mini-player-window-actions">
            <button
              className="mini-player-window-button"
              type="button"
              onClick={onToggleMiniPlayer}
              aria-label="Restore full SIDE A window"
              title="Restore full window"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
              </svg>
            </button>
            <button
              className="mini-player-window-button"
              type="button"
              onClick={() => void window.sideaDesktop?.closeWindow()}
              aria-label="Close SIDE A"
              title="Close SIDE A"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4 4 8 8m0-8-8 8" />
              </svg>
            </button>
          </div>
        </div>
        {renderAlbumArtwork("mini-player-artwork")}
        <div className="transport mini-player-transport" role="group" aria-label="Playback controls">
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
        <div
          className="session-progress mini-player-progress"
          role="progressbar"
          aria-label={`Track progress for ${viewModel.title}`}
          aria-valuemin={0}
          aria-valuemax={viewModel.durationMs}
          aria-valuenow={viewModel.positionMs}
          aria-valuetext={`${viewModel.elapsedTime} elapsed, ${viewModel.remainingTime} remaining`}
        >
          <span style={{ width: viewModel.progressPercent + "%" }} />
        </div>
      </section>
    );
  }

  return (
    <section className="view-panel now-playing-view" aria-label="Now Playing">
      {errorMessage && <p className="playback-error" role="alert">{errorMessage}</p>}
      <div className="now-playing-hero">
        {renderAlbumArtwork()}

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
          <div className="track-heading-actions">
            <p className="session-count" aria-live="polite">
              {viewModel.currentTrackNumber} <span>/ {viewModel.totalTracks}</span>
            </p>
          </div>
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
        <button className="reset-session" type="button" onClick={() => sendCommand("reset")}>
          reset session
        </button>
      </div>
    </section>
  );
}
