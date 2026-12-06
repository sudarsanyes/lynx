import "../styles/mood.css";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type {
  PrepareSessionRequest,
  ProviderId,
  SessionPreparationPhase,
  SessionPreparationProgress,
  SessionStatus,
  MusicAssistantConnectionStatus,
  PlaybackDevice,
  SessionSnapshot,
  Track,
} from "@lynx/contracts";

type PreparationState = "idle" | "preparing" | "ready";

const preparationMessages: Record<SessionPreparationPhase, string> = {
  "searching-catalogue": "warming up the tiny record scouts…",
  "resolving-tracks": "finding ten tracks that get along…",
  "checking-playability": "checking every track can actually play…",
  "shuffling-queue": "shuffling once. the queue is keeping its secrets…",
};

const preparationSteps: SessionPreparationProgress[] = [
  {
    phase: "searching-catalogue",
    resolvedTrackCount: 0,
    requiredTrackCount: 10,
  },
  {
    phase: "resolving-tracks",
    resolvedTrackCount: 5,
    requiredTrackCount: 10,
  },
  {
    phase: "checking-playability",
    resolvedTrackCount: 10,
    requiredTrackCount: 10,
  },
  {
    phase: "shuffling-queue",
    resolvedTrackCount: 10,
    requiredTrackCount: 10,
  },
];

function getDirectTrackUrl(track: Track): string | null {
  const [provider] = track.providerTrackId.split("://", 1);
  if (provider.split("--", 1)[0] !== "ytmusic") return null;
  const trackId = track.providerTrackId.match(/\/track\/([^/?#]+)/)?.[1];
  return trackId
    ? `https://music.youtube.com/watch?v=${encodeURIComponent(trackId)}`
    : null;
}

type MoodViewProps = {
  resetVersion: number;
  configurationVersion: number;
  providerId: Extract<ProviderId, "music-assistant" | "mock">;
  selectedDeviceId: string | null;
  musicAssistantConnection: MusicAssistantConnectionStatus;
  onDeviceChange: (deviceId: string | null) => void;
  currentTrack: Track | null;
  selectedDevice: PlaybackDevice | null;
  sessionStatus: SessionStatus | null;
  onPrepareMood: (request: PrepareSessionRequest) => Promise<SessionSnapshot>;
  onStartSession: (sessionId: string) => Promise<void>;
  onResumeQueue: () => void;
  actionError: string | null;
};

export function MoodView({
  resetVersion,
  configurationVersion,
  providerId,
  selectedDeviceId,
  musicAssistantConnection,
  onDeviceChange,
  currentTrack,
  selectedDevice,
  sessionStatus,
  onPrepareMood,
  onStartSession,
  onResumeQueue,
  actionError,
}: MoodViewProps) {
  const [mood, setMood] = useState("");
  const [preparationState, setPreparationState] =
    useState<PreparationState>("idle");
  const [progressIndex, setProgressIndex] = useState(0);
  const [preparedSessionId, setPreparedSessionId] = useState<string | null>(null);
  const [preparationError, setPreparationError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const configurationVersionRef = useRef(configurationVersion);
  configurationVersionRef.current = configurationVersion;
  const preparedSessionIdRef = useRef(preparedSessionId);
  preparedSessionIdRef.current = preparedSessionId;

  useEffect(() => {
    if (preparationState !== "preparing") {
      return;
    }

    const progressTimer = window.setInterval(
      () => setProgressIndex((index) => (index + 1) % preparationSteps.length),
      700,
    );
    return () => window.clearInterval(progressTimer);
  }, [preparationState]);

  useEffect(() => {
    setMood("");
    setProgressIndex(0);
    setPreparedSessionId(null);
    setPreparationError(null);
    setPreparationState("idle");
    setStarting(false);
  }, [resetVersion]);

  useEffect(() => {
    setPreparedSessionId(null);
    setPreparationState("idle");
    setStarting(false);
    setPreparationError(preparedSessionIdRef.current
      ? "settings changed · give this mood mix a fresh lineup for the selected source."
      : null);
  }, [configurationVersion]);

  async function beginPreparation() {
    const moodPrompt = mood.trim();
    if (!moodPrompt || preparationState !== "idle") return;

    setPreparationError(null);
    setProgressIndex(0);
    setPreparationState("preparing");
    const requestConfigurationVersion = configurationVersionRef.current;
    const request: PrepareSessionRequest = {
      moodPrompt,
      providerId,
      selectedDeviceId,
    };

    try {
      const session = await onPrepareMood(request);
      if (configurationVersionRef.current !== requestConfigurationVersion) return;
      setPreparedSessionId(session.id);
      setPreparationState("ready");
    } catch (error) {
      if (configurationVersionRef.current !== requestConfigurationVersion) return;
      setPreparationError(
        error instanceof Error ? error.message : "Could not prepare your mood mix.",
      );
      setPreparationState("idle");
    }
  }

  function submitMood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void beginPreparation();
  }

  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.ctrlKey && event.key === "Enter") {
      event.preventDefault();
      void beginPreparation();
    }
  }

  function updateMood(value: string) {
    setMood(value);
    setPreparedSessionId(null);
    setPreparationError(null);
    setPreparationState("idle");
  }

  function activateReadyAction() {
    if (sessionStatus === "ready" && preparedSessionId) {
      setStarting(true);
      void onStartSession(preparedSessionId).finally(() => setStarting(false));
    } else if (canResumeQueue || hasRestoredReadySession) {
      onResumeQueue();
    } else {
      void beginPreparation();
    }
  }

  const canResumeQueue =
    sessionStatus === "playing" || sessionStatus === "paused" || sessionStatus === "stopped";
  const hasRestoredReadySession = sessionStatus === "ready" && !preparedSessionId;
  const hasResumableSession = canResumeQueue || hasRestoredReadySession;
  const readyActionLabel = hasRestoredReadySession
    ? "open the ready mix"
    : canResumeQueue
    ? sessionStatus === "playing"
      ? "back to the groove"
      : "resume the groove"
    : sessionStatus === "completed" ? "make another mood mix" : "start my mood mix";
  const readyMessage = hasRestoredReadySession
    ? "your ten-track mix is ready."
    : canResumeQueue
    ? sessionStatus === "playing"
      ? "your ten-track mix is already playing."
      : "your queue is waiting right where you left it."
    : "ten tracks, lined up and ready.";
  const progress: SessionPreparationProgress = preparationSteps[progressIndex];
  const hasAvailableMusicAssistantPlayer = musicAssistantConnection.connected
    && musicAssistantConnection.players.some((player) => player.available);

  return (
    <section className="view-panel mood-view" aria-labelledby="mood-title">
      <h1 className="page-title" id="mood-title">
        what are
        <br />
        you in the
        <br />
        mood for?
      </h1>

      <form className="mood-form" onSubmit={submitMood}>
        {providerId === "music-assistant" && (
          <div className="mood-device-picker">
            <label className="mood-device-label" htmlFor="mood-playback-device">
              playback device
            </label>
            <select
              id="mood-playback-device"
              value={selectedDeviceId ?? ""}
              onChange={(event) => onDeviceChange(event.target.value || null)}
              disabled={!hasAvailableMusicAssistantPlayer}
            >
              {!musicAssistantConnection.connected ? (
                <option value="">connect music assistant in settings</option>
              ) : !hasAvailableMusicAssistantPlayer ? (
                <option value="">no available playback devices</option>
              ) : (
                <option value="">choose a playback device</option>
              )}
              {musicAssistantConnection.connected && musicAssistantConnection.players.map((player) => (
                <option key={player.id} value={player.id} disabled={!player.available}>
                  {player.name}{player.available ? "" : " · unavailable"}
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="visually-hidden" htmlFor="mood-prompt">
          Describe your mood
        </label>
        <div className="prompt-composer">
          <span className="composer-caret" aria-hidden="true" />
          <textarea
            id="mood-prompt"
            value={mood}
            onChange={(event) => updateMood(event.target.value)}
            onKeyDown={handlePromptKeyDown}
            aria-keyshortcuts="Control+Enter"
            placeholder="e.g. 90s tamil, mellow and nostalgic"
            rows={2}
            disabled={preparationState === "preparing" || starting}
          />
          <button
            className="prompt-submit"
            type="submit"
            aria-label="Prepare a session"
            disabled={!mood.trim() || preparationState !== "idle"}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>

        {preparationState === "preparing" && (
          <div className="preparation-status" role="status" aria-live="polite">
            <span className="preparation-spinner" aria-hidden="true" />
            <span>
              {preparationMessages[progress.phase]}
              <span className="visually-hidden">
                {" "}
                {progress.resolvedTrackCount} of {progress.requiredTrackCount}
                tracks resolved.
              </span>
            </span>
          </div>
        )}

        {preparationError && (
          <p className="preparation-error" role="alert">{preparationError}</p>
        )}

        {actionError && (
          <p className="preparation-error" role="alert">{actionError}</p>
        )}

        {preparationState === "ready" && (
          <>
            <div className="preparation-status queue-ready" role="status">
              <span className="queue-ready-mark" aria-hidden="true">
                ✓
              </span>
              <span>{readyMessage}</span>
            </div>
            <p className="queue-preview-note">
              {providerId === "music-assistant"
                ? "music assistant · ten playable tracks kept offstage"
                : "mock source · ten tracks kept offstage"}
            </p>
            {providerId === "music-assistant" && currentTrack && (
              <div className="stream-diagnostics" aria-label="Music Assistant playback details">
                <p className="stream-diagnostic-row">
                  <span className="stream-diagnostic-label">track</span>
                  <span className="stream-diagnostic-value">
                    {currentTrack.title} · {currentTrack.artist}
                  </span>
                </p>
                <p className="stream-diagnostic-row">
                  <span className="stream-diagnostic-label">source uri</span>
                  <code className="stream-diagnostic-value">{currentTrack.providerTrackId}</code>
                </p>
                {getDirectTrackUrl(currentTrack) && (
                  <p className="stream-diagnostic-row">
                    <span className="stream-diagnostic-label">youtube music</span>
                    <a
                      className="stream-diagnostic-value stream-diagnostic-link"
                      href={getDirectTrackUrl(currentTrack) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {getDirectTrackUrl(currentTrack)}
                    </a>
                  </p>
                )}
                <p className="stream-diagnostic-row">
                  <span className="stream-diagnostic-label">ma player</span>
                  <span className="stream-diagnostic-value">
                    {selectedDevice?.name ?? "not selected"}
                  </span>
                </p>
              </div>
            )}
            {starting && (
              <div className="preparation-status" role="status" aria-live="polite">
                <span className="preparation-spinner" aria-hidden="true" />
                <span>sending the lineup to the listening room…</span>
              </div>
            )}
            <button
              className="ready-action"
              type="button"
              onClick={activateReadyAction}
              disabled={starting}
            >
              {starting ? "starting the mix…" : readyActionLabel} <span aria-hidden="true">→</span>
            </button>
          </>
        )}

        {hasResumableSession && preparationState !== "ready" && (
          <>
            <div className="preparation-status queue-ready" role="status">
              <span className="queue-ready-mark" aria-hidden="true">✓</span>
              <span>{readyMessage}</span>
            </div>
            <button
              className="ready-action"
              type="button"
              onClick={onResumeQueue}
            >
              {readyActionLabel} <span aria-hidden="true">→</span>
            </button>
          </>
        )}
      </form>
    </section>
  );
}
