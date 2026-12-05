import { useEffect, useState } from "react";
import { BrandHeader } from "./components/BrandHeader";
import { PrimaryNavigation } from "./components/PrimaryNavigation";
import { getSession, prepareSession, sendSessionCommand } from "./services/lynxApi";
import { MoodView } from "./views/MoodView";
import { NowPlayingView } from "./views/NowPlayingView";
import { SettingsView } from "./views/SettingsView";
import type {
  PrepareSessionRequest,
  SessionCommandRequest,
  SessionSnapshot,
} from "@lynx/contracts";
import type { ViewId } from "./types";
import "./styles/global.css";

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("mood");
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [moodResetVersion, setMoodResetVersion] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || session.status !== "playing") {
      return;
    }

    let active = true;
    const timer = window.setInterval(() => {
      void getSession(session.id)
        .then((snapshot) => {
          if (active) setSession(snapshot);
        })
        .catch((error: unknown) => {
          if (active) setActionError(error instanceof Error ? error.message : "Could not update playback.");
        });
    }, 1_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [session?.id, session?.status]);

  async function prepareMood(request: PrepareSessionRequest): Promise<SessionSnapshot> {
    setActionError(null);
    const preparedSession = await prepareSession(request);
    setSession(preparedSession);
    return preparedSession;
  }

  async function startSession(sessionId: string) {
    setActionError(null);
    try {
      const response = await sendSessionCommand({ sessionId, command: "play" });
      if (!response.session) throw new Error("This prepared mix is no longer available.");
      setSession(response.session);
      setActiveView("now-playing");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not start the mix.");
    }
  }

  async function handleSessionCommand(request: SessionCommandRequest) {
    if (!session || request.sessionId !== session.id) return;

    setActionError(null);
    try {
      const response = await sendSessionCommand(request);
      setSession(response.session);
      if (request.command === "reset") {
        setMoodResetVersion((version) => version + 1);
        setActiveView("mood");
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update the session.");
    }
  }

  return (
    <div className="app-shell">
      <BrandHeader />
      <PrimaryNavigation
        activeView={activeView}
        onSelect={setActiveView}
      />
      <main className="main-content">
        <div className="view-slot" hidden={activeView !== "mood"}>
          <MoodView
            resetVersion={moodResetVersion}
            sessionStatus={session?.status ?? null}
            onPrepareMood={prepareMood}
            onStartSession={startSession}
            onResumeQueue={() => setActiveView("now-playing")}
            actionError={actionError}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "now-playing"}>
          <NowPlayingView
            session={session}
            onCommand={handleSessionCommand}
            onOpenMood={() => setActiveView("mood")}
            errorMessage={actionError}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "settings"}>
          <SettingsView />
        </div>
      </main>
    </div>
  );
}
