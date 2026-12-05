import { useState } from "react";
import { BrandHeader } from "./components/BrandHeader";
import { PrimaryNavigation } from "./components/PrimaryNavigation";
import { createMockSessionSnapshot, applyMockSessionCommand } from "./models/mockSession";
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

  function openPreparedSession(request: PrepareSessionRequest) {
    setSession(createMockSessionSnapshot(request));
    setActiveView("now-playing");
  }

  function handleSessionCommand(request: SessionCommandRequest) {
    if (!session || request.sessionId !== session.id) {
      return;
    }

    const response = applyMockSessionCommand(session, request);
    setSession(response.session);

    if (request.command === "reset") {
      setMoodResetVersion((version) => version + 1);
      setActiveView("mood");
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
            onQueueReady={openPreparedSession}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "now-playing"}>
          <NowPlayingView
            session={session}
            onCommand={handleSessionCommand}
            onOpenMood={() => setActiveView("mood")}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "settings"}>
          <SettingsView />
        </div>
      </main>
    </div>
  );
}