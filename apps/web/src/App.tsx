import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { BrandHeader } from "./components/BrandHeader";
import { PrimaryNavigation } from "./components/PrimaryNavigation";
import { findSessionTrackArtwork, getActiveSession, getSession, getSessionQueue, prepareSession, sendSessionCommand } from "./services/lynxApi";
import { supabase } from "./services/supabase";
import { MoodView } from "./views/MoodView";
import { NowPlayingView } from "./views/NowPlayingView";
import { SettingsView } from "./views/SettingsView";
import type {
  PrepareSessionRequest,
  MusicAssistantConnectionStatus,
  ProviderId,
  SessionCommandRequest,
  SessionQueueResponse,
  SessionSnapshot,
} from "@lynx/contracts";
import type { ViewId } from "./types";
import "./styles/global.css";

type PlaybackProvider = Extract<ProviderId, "music-assistant" | "mock">;

function readSavedProvider(): PlaybackProvider {
  try {
    return window.localStorage.getItem("lynx.providerId") === "mock"
      ? "mock"
      : "music-assistant";
  } catch {
    return "music-assistant";
  }
}

function readSavedDeviceId(): string | null {
  try {
    return window.localStorage.getItem("lynx.musicAssistantDeviceId");
  } catch {
    return null;
  }
}

function readSavedSessionId(): string | null {
  try {
    return window.localStorage.getItem("lynx.sessionId");
  } catch {
    return null;
  }
}

function saveSessionId(sessionId: string | null) {
  try {
    if (sessionId) window.localStorage.setItem("lynx.sessionId", sessionId);
    else window.localStorage.removeItem("lynx.sessionId");
  } catch {
    // The active session remains usable until this page is closed.
  }
}

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("mood");
  const [providerId, setProviderId] = useState<PlaybackProvider>(readSavedProvider);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(readSavedDeviceId);
  const [configurationVersion, setConfigurationVersion] = useState(0);
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [musicAssistantConnection, setMusicAssistantConnection] =
    useState<MusicAssistantConnectionStatus>({ connected: false });
  const [moodResetVersion, setMoodResetVersion] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const authUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let active = true;
    let receivedAuthEvent = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedAuthEvent = true;
      setAuthSession(nextSession);
      setAuthReady(true);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setActionError(error.message);
      if (!receivedAuthEvent) setAuthSession(data.session);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const nextUserId = authSession?.user.id ?? null;
    if (authUserIdRef.current !== nextUserId) {
      setSession(null);
      saveSessionId(null);
    }
    authUserIdRef.current = nextUserId;
  }, [authSession?.user.id]);

  useEffect(() => {
    try {
      window.localStorage.setItem("lynx.providerId", providerId);
    } catch {
      // Settings still work for this browser session when storage is unavailable.
    }
  }, [providerId]);

  useEffect(() => {
    try {
      if (selectedDeviceId) {
        window.localStorage.setItem("lynx.musicAssistantDeviceId", selectedDeviceId);
      } else {
        window.localStorage.removeItem("lynx.musicAssistantDeviceId");
      }
    } catch {
      // Settings still work for this browser session when storage is unavailable.
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    if (!authReady) return;

    let active = true;
    async function restoreSavedSession() {
      if (session?.id) {
        window.clearInterval(retryTimer);
        return;
      }

      try {
        if (authSession?.access_token) {
          const snapshot = await getActiveSession(authSession.access_token);
          if (!active) return;
          if (snapshot) {
            setSession(snapshot);
            setActionError(null);
            saveSessionId(snapshot.id);
          } else {
            saveSessionId(null);
          }
          window.clearInterval(retryTimer);
          return;
        }

        const savedSessionId = readSavedSessionId();
        if (!savedSessionId) {
          window.clearInterval(retryTimer);
          return;
        }

        const snapshot = await getSession(savedSessionId);
        if (!active) return;
        setSession(snapshot);
        setActionError(null);
        saveSessionId(snapshot.id);
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Could not restore the session.";
        if (message.includes("HTTP 404")) {
          saveSessionId(null);
          window.clearInterval(retryTimer);
        } else {
          setActionError(message);
        }
      }
    }

    const retryTimer = window.setInterval(() => void restoreSavedSession(), 5_000);
    void restoreSavedSession();

    return () => {
      active = false;
      window.clearInterval(retryTimer);
    };
  }, [authReady, authSession?.access_token, musicAssistantConnection.connected, session?.id]);

  function changeProvider(nextProviderId: Extract<ProviderId, "music-assistant" | "mock">) {
    if (nextProviderId === providerId) return;
    setProviderId(nextProviderId);
    setConfigurationVersion((version) => version + 1);
  }

  function changeDevice(nextDeviceId: string | null) {
    if (nextDeviceId === selectedDeviceId) return;
    setSelectedDeviceId(nextDeviceId);
    setConfigurationVersion((version) => version + 1);
  }

  useEffect(() => {
    if (!session || session.status !== "playing") {
      return;
    }

    let active = true;
    const timer = window.setInterval(() => {
      void getSession(session.id, authSession?.access_token)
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
  }, [authSession?.access_token, session?.id, session?.status]);

  async function prepareMood(request: PrepareSessionRequest): Promise<SessionSnapshot> {
    setActionError(null);
    const preparedSession = await prepareSession(request, authSession?.access_token);
    setSession(preparedSession);
    saveSessionId(preparedSession.id);
    return preparedSession;
  }

  async function startSession(sessionId: string) {
    setActionError(null);
    try {
      const response = await sendSessionCommand(
        { sessionId, command: "play" },
        authSession?.access_token,
      );
      if (!response.session) throw new Error("This prepared mix is no longer available.");
      setSession(response.session);
      saveSessionId(response.session.id);
      setActiveView("now-playing");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not start the mix.");
    }
  }

  async function handleSessionCommand(request: SessionCommandRequest) {
    if (!session || request.sessionId !== session.id) return;

    setActionError(null);
    try {
      const response = await sendSessionCommand(request, authSession?.access_token);
      setSession(response.session);
      saveSessionId(response.session?.id ?? null);
      if (request.command === "reset") {
        setMoodResetVersion((version) => version + 1);
        setActiveView("mood");
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update the session.");
    }
  }

  const resolveAlbumArtwork = useCallback(
    (sessionId: string, providerTrackId: string) =>
      findSessionTrackArtwork(sessionId, providerTrackId, authSession?.access_token),
    [authSession?.access_token],
  );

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
            configurationVersion={configurationVersion}
            providerId={providerId}
            selectedDeviceId={selectedDeviceId}
            musicAssistantConnection={musicAssistantConnection}
            onDeviceChange={changeDevice}
            sessionStatus={session?.status ?? null}
            sessionMoodPrompt={session?.moodPrompt ?? ""}
            sessionMoodSummary={session?.moodSummary ?? null}
            onPrepareMood={prepareMood}
            onStartSession={startSession}
            onResumeQueue={() => setActiveView("now-playing")}
            actionError={actionError}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "now-playing"}>
          <NowPlayingView
            session={session}
            onFindAlbumArtwork={resolveAlbumArtwork}
            onRevealQueue={(sessionId) => getSessionQueue(sessionId, authSession?.access_token)}
            onCommand={handleSessionCommand}
            onOpenMood={() => setActiveView("mood")}
            errorMessage={actionError}
          />
        </div>
        <div className="view-slot" hidden={activeView !== "settings"}>
          <SettingsView
            providerId={providerId}
            selectedDeviceId={selectedDeviceId}
            onProviderChange={changeProvider}
            onDeviceChange={changeDevice}
            onConnectionStatusChange={setMusicAssistantConnection}
          />
        </div>
      </main>
    </div>
  );
}
