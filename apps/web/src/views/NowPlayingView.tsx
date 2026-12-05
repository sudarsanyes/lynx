import "../styles/now-playing.css";
import { PlaybackIcon } from "../components/PlaybackIcon";
import { toNowPlayingViewModel } from "../models/sessionViewModel";
import type {
  SessionCommand,
  SessionCommandRequest,
  SessionSnapshot,
} from "@lynx/contracts";

type NowPlayingViewProps = {
  session: SessionSnapshot | null;
  onCommand: (request: SessionCommandRequest) => void;
  onOpenMood: () => void;
  errorMessage: string | null;
};

export function NowPlayingView({
  session,
  onCommand,
  onOpenMood,
  errorMessage,
}: NowPlayingViewProps) {
  const activeSession = session;
  if (!activeSession) {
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

  const viewModel = toNowPlayingViewModel(activeSession);
  const isPlaying = viewModel.status === "playing";

  const activeSessionId = activeSession.id;

  function sendCommand(command: SessionCommand) {
    onCommand({ sessionId: activeSessionId, command });
  }

  return (
    <section className="view-panel now-playing-view" aria-label="Now Playing">
      {errorMessage && <p className="playback-error" role="alert">{errorMessage}</p>}
      <div
        className="album-art"
        role="img"
        aria-label={"Monochrome abstract artwork for " + viewModel.title}
      >
        {viewModel.artworkUrl ? (
          <img
            className="album-art-image"
            src={viewModel.artworkUrl}
            alt=""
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

      <div className="track-details">
        <h1 className="track-title">{viewModel.title}</h1>
        <p className="track-artist">{viewModel.artist}</p>
        <p className="track-album">
          {viewModel.album}
          {viewModel.releaseYear ? " (" + viewModel.releaseYear + ")" : ""}
        </p>
      </div>

      <div className="player-controls">
        <div className="transport">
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

        <p className="session-count" aria-live="polite">
          {viewModel.currentTrackNumber} <span>/ {viewModel.totalTracks}</span>
        </p>

        <div
          className="session-progress"
          role="progressbar"
          aria-label="Session progress"
          aria-valuemin={0}
          aria-valuemax={viewModel.totalTracks}
          aria-valuenow={viewModel.currentTrackNumber}
        >
          <span style={{ width: viewModel.progressPercent + "%" }} />
        </div>
        <p className="preview-note">mock playback preview</p>
        <button
          className="reset-session"
          type="button"
          onClick={() => sendCommand("reset")}
        >
          reset session
        </button>
      </div>
    </section>
  );
}
