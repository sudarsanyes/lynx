import "../styles/mood.css";
import { useEffect, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type {
  PrepareSessionRequest,
  ProviderId,
  SessionPreparationPhase,
  SessionPreparationProgress,
  SessionStatus,
  SessionSnapshot,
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

type MoodViewProps = {
  resetVersion: number;
  sessionStatus: SessionStatus | null;
  onPrepareMood: (request: PrepareSessionRequest) => Promise<SessionSnapshot>;
  onStartSession: (sessionId: string) => Promise<void>;
  onResumeQueue: () => void;
  actionError: string | null;
};

export function MoodView({
  resetVersion,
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
  }, [resetVersion]);

  async function beginPreparation() {
    const moodPrompt = mood.trim();
    if (!moodPrompt || preparationState !== "idle") return;

    setPreparationError(null);
    setProgressIndex(0);
    setPreparationState("preparing");
    const request: PrepareSessionRequest = {
      moodPrompt,
      providerId: "mock" satisfies ProviderId,
    };

    try {
      const session = await onPrepareMood(request);
      setPreparedSessionId(session.id);
      setPreparationState("ready");
    } catch (error) {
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
    if (canResumeQueue) {
      onResumeQueue();
    } else if (sessionStatus === "ready" && preparedSessionId) {
      void onStartSession(preparedSessionId);
    } else {
      void beginPreparation();
    }
  }

  const canResumeQueue =
    sessionStatus === "playing" || sessionStatus === "paused" || sessionStatus === "stopped";
  const readyActionLabel = canResumeQueue
    ? sessionStatus === "playing" ? "back to the groove" : "resume the groove"
    : sessionStatus === "completed" ? "make another mood mix" : "start my mood mix";
  const readyMessage = canResumeQueue
    ? sessionStatus === "playing"
      ? "your ten-track mix is already playing."
      : "your queue is waiting right where you left it."
    : "ten tracks, lined up and ready.";
  const progress: SessionPreparationProgress = preparationSteps[progressIndex];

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
            disabled={preparationState === "preparing"}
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
              mock search · ten tracks kept offstage
            </p>
            <button
              className="ready-action"
              type="button"
              onClick={activateReadyAction}
            >
              {readyActionLabel} <span aria-hidden="true">→</span>
            </button>
          </>
        )}
      </form>
    </section>
  );
}
