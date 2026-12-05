import "../styles/mood.css";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type {
  PrepareSessionRequest,
  ProviderId,
  SessionPreparationPhase,
  SessionPreparationProgress,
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
  onQueueReady: (request: PrepareSessionRequest) => void;
};

export function MoodView({ resetVersion, onQueueReady }: MoodViewProps) {
  const [mood, setMood] = useState("");
  const [preparationState, setPreparationState] =
    useState<PreparationState>("idle");
  const [progress, setProgress] =
    useState<SessionPreparationProgress | null>(null);

  useEffect(() => {
    if (preparationState !== "preparing") {
      return;
    }

    const progressTimers = preparationSteps.map((step, index) =>
      window.setTimeout(
        () => setProgress(step),
        index * 900,
      ),
    );
    const readyTimer = window.setTimeout(
      () => setPreparationState("ready"),
      preparationSteps.length * 900,
    );

    return () => {
      progressTimers.forEach(window.clearTimeout);
      window.clearTimeout(readyTimer);
    };
  }, [preparationState]);

  useEffect(() => {
    setMood("");
    setProgress(null);
    setPreparationState("idle");
  }, [resetVersion]);

  function submitMood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mood.trim() && preparationState === "idle") {
      setProgress(preparationSteps[0]);
      setPreparationState("preparing");
    }
  }

  function updateMood(value: string) {
    setMood(value);
    setProgress(null);
    setPreparationState("idle");
  }

  function openSession() {
    const request: PrepareSessionRequest = {
      moodPrompt: mood.trim(),
      providerId: "mock" satisfies ProviderId,
    };
    onQueueReady(request);
  }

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

        {preparationState === "preparing" && progress && (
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

        {preparationState === "ready" && (
          <>
            <div className="preparation-status queue-ready" role="status">
              <span className="queue-ready-mark" aria-hidden="true">
                ✓
              </span>
              <span>ten tracks, lined up and ready.</span>
            </div>
            <p className="queue-preview-note">
              mock queue preview · backend wiring comes next
            </p>
            <button
              className="ready-action"
              type="button"
              onClick={openSession}
            >
              open now playing <span aria-hidden="true">→</span>
            </button>
          </>
        )}
      </form>
    </section>
  );
}