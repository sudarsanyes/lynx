import "../styles/settings.css";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../services/supabase";
import type {
  MusicAssistantConnectRequest,
  MusicAssistantConnectionStatus,
  ProviderId,
} from "@lynx/contracts";

type Provider = Extract<ProviderId, "music-assistant" | "mock">;

type SettingsViewProps = {
  providerId: Provider;
  selectedDeviceId: string | null;
  onProviderChange: (providerId: Provider) => void;
  onDeviceChange: (deviceId: string | null) => void;
  onConnectionStatusChange: (status: MusicAssistantConnectionStatus) => void;
};

const tokenStorageKey = "lynx.musicAssistantAccessToken";
const addressStorageKey = "lynx.musicAssistantServerAddress";
const portStorageKey = "lynx.musicAssistantPort";
const reconnectStorageKey = "lynx.musicAssistantAutoReconnect";

function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function googleAuthErrorMessage(error: Error): string {
  let detail = error.message;
  try {
    const response = JSON.parse(detail) as { msg?: unknown; message?: unknown };
    if (typeof response.msg === "string") detail = response.msg;
    else if (typeof response.message === "string") detail = response.message;
  } catch {
    // Supabase may return a plain-text auth error instead of JSON.
  }

  if (/invalid api key|invalid api_key/i.test(detail)) {
    return "Supabase rejected the key. Put the current project publishable key in apps/web/.env.local, then restart the web app.";
  }
  if (/unsupported provider|provider is not enabled/i.test(detail)) {
    return "Google sign-in is not enabled in Supabase yet. Enable Google under Authentication → Sign In / Providers and add your Google OAuth client ID and secret.";
  }
  if (/code verifier not found|pkce/i.test(detail)) {
    return "Google returned to a different browser session. Start sign-in again and finish it in this same browser profile and tab.";
  }
  if (/redirect.*(allow|url|not permitted)|url.*not allowed/i.test(detail)) {
    return "Add this app URL to Supabase Auth → URL Configuration → Redirect URLs, then try again.";
  }
  return detail;
}

async function requestConnection(
  config: MusicAssistantConnectRequest,
): Promise<Extract<MusicAssistantConnectionStatus, { connected: true }>> {
  const response = await fetch("/api/providers/music-assistant/connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(config),
  });
  const result = await response.json() as Record<string, unknown> & { error?: string };
  if (!response.ok || result.connected !== true) {
    throw new Error(result.error ?? "Could not connect to Music Assistant.");
  }
  return result as unknown as Extract<MusicAssistantConnectionStatus, { connected: true }>;
}

export function SettingsView({
  providerId,
  selectedDeviceId,
  onProviderChange,
  onDeviceChange,
  onConnectionStatusChange,
}: SettingsViewProps) {
  const [serverAddress, setServerAddress] = useState(() =>
    readStoredValue(addressStorageKey) ?? "192.168.2.2",
  );
  const [port, setPort] = useState(() => readStoredValue(portStorageKey) ?? "8095");
  const [accessToken, setAccessToken] = useState(() =>
    readStoredValue(tokenStorageKey) ?? "",
  );
  const [connection, setConnection] = useState<MusicAssistantConnectionStatus>({ connected: false });
  const selectedPlayerId = selectedDeviceId ?? "";
  const selectedDeviceIdRef = useRef(selectedDeviceId);
  selectedDeviceIdRef.current = selectedDeviceId;
  const [connectionState, setConnectionState] = useState<"idle" | "connecting" | "error">("idle");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const authEventReceived = useRef(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");

  useEffect(() => {
    const authClient = supabase;
    if (!authClient) return;

    let active = true;
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, session) => {
      authEventReceived.current = true;
      setAuthSession(session);
      setAuthMessage("");
    });

    const callbackUrl = new URL(window.location.href);
    const authCode = callbackUrl.searchParams.get("code");
    const callbackError = callbackUrl.searchParams.get("error_description")
      ?? callbackUrl.searchParams.get("error");

    function clearOAuthCallback() {
      for (const key of ["code", "error", "error_description", "error_code", "error_uri"]) {
        callbackUrl.searchParams.delete(key);
      }
      window.history.replaceState(window.history.state, "", callbackUrl.toString());
    }

    async function restoreAuthSession() {
      if (callbackError) {
        clearOAuthCallback();
        setAuthMessage(googleAuthErrorMessage(new Error(callbackError)));
        return;
      }

      if (authCode) {
        setAuthBusy(true);
        try {
          const { data, error } = await authClient!.auth.exchangeCodeForSession(authCode);
          clearOAuthCallback();
          if (!active) return;
          if (error) {
            setAuthMessage(googleAuthErrorMessage(error));
            return;
          }
          authEventReceived.current = true;
          setAuthSession(data.session);
          setAuthMessage("");
        } catch (error) {
          clearOAuthCallback();
          if (active) {
            setAuthMessage(error instanceof Error ? error.message : "Could not complete Google sign-in.");
          }
        } finally {
          if (active) setAuthBusy(false);
        }
        return;
      }

      // Restore persisted auth state, but do not let a slower initial read overwrite a newer
      // SIGNED_IN or SIGNED_OUT event received while that read was in flight.
      const { data, error } = await authClient!.auth.getSession();
      if (!active) return;
      if (error) setAuthMessage(error.message);
      if (!authEventReceived.current) setAuthSession(data.session);
    }

    void restoreAuthSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signInWithGoogle() {
    if (!supabase) {
      setAuthMessage("add the Supabase URL and publishable key to enable sign-in.");
      return;
    }

    setAuthBusy(true);
    setAuthMessage("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setAuthMessage(googleAuthErrorMessage(error));
      setAuthBusy(false);
    }
  }

  async function signOutFromGoogle() {
    if (!supabase) return;
    setAuthBusy(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setAuthMessage(error.message);
      } else {
        setAuthSession(null);
        setAuthMessage("");
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Could not sign out.");
    } finally {
      setAuthBusy(false);
    }
  }

  function applyConnection(
    connected: Extract<MusicAssistantConnectionStatus, { connected: true }>,
    messagePrefix = "connected to",
  ) {
    setConnection(connected);
    onConnectionStatusChange(connected);
    setServerAddress(connected.serverAddress);
    setPort(String(connected.port));
    const preferredPlayer = connected.players.find(
      (player) => player.id === selectedDeviceIdRef.current && player.available,
    );
    onDeviceChange(preferredPlayer?.id ?? null);
    setConnectionState("idle");
    setConnectionMessage(`${messagePrefix} ${connected.serverName} · ${connected.serverVersion}`);
  }

  useEffect(() => {
    let active = true;
    async function restoreConnection() {
      try {
        const statusResponse = await fetch("/api/providers/music-assistant/status");
        const status = statusResponse.ok
          ? await statusResponse.json() as MusicAssistantConnectionStatus
          : { connected: false as const };
        if (!active) return;

        if (status.connected) {
          applyConnection(status);
          return;
        }

        onConnectionStatusChange({ connected: false });
        const savedToken = readStoredValue(tokenStorageKey);
        if (!savedToken || readStoredValue(reconnectStorageKey) === "false") return;

        setConnectionState("connecting");
        setConnectionMessage("reconnecting to your listening room…");
        const connected = await requestConnection({
          serverAddress: readStoredValue(addressStorageKey) ?? serverAddress,
          port: Number(readStoredValue(portStorageKey) ?? port),
          accessToken: savedToken,
        });
        if (!active) return;
        applyConnection(connected, "reconnected to");
      } catch (error) {
        if (!active) return;
        setConnection({ connected: false });
        onConnectionStatusChange({ connected: false });
        setConnectionState("error");
        setConnectionMessage(
          error instanceof Error ? error.message : "Could not reconnect to Music Assistant.",
        );
      }
    }

    void restoreConnection();

    return () => {
      active = false;
    };
  }, []);

  async function connectToProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConnectionState("connecting");
    setConnectionMessage("asking the server to say hello…");

    try {
      const config: MusicAssistantConnectRequest = {
        serverAddress,
        port: Number(port),
        accessToken,
      };
      const connected = await requestConnection(config);
      try {
        window.localStorage.setItem(tokenStorageKey, accessToken);
        window.localStorage.setItem(addressStorageKey, serverAddress);
        window.localStorage.setItem(portStorageKey, String(port));
        window.localStorage.setItem(reconnectStorageKey, "true");
      } catch {
        // The current connection remains usable if browser storage is unavailable.
      }
      setAccessToken(accessToken);
      applyConnection(connected);
    } catch (error) {
      setConnectionState("error");
      setConnectionMessage(
        error instanceof Error ? error.message : "Could not connect to Music Assistant.",
      );
    }
  }

  function clearSavedToken() {
    try {
      window.localStorage.removeItem(tokenStorageKey);
      window.localStorage.removeItem(reconnectStorageKey);
    } catch {
      // The visible field still clears if browser storage is unavailable.
    }
    setAccessToken("");
    setConnectionMessage("saved token cleared from this browser");
  }

  async function disconnectProvider() {
    await fetch("/api/providers/music-assistant/connection", { method: "DELETE" });
    try {
      window.localStorage.setItem(reconnectStorageKey, "false");
    } catch {
      // The server disconnect still applies if browser storage is unavailable.
    }
    setConnection({ connected: false });
    onConnectionStatusChange({ connected: false });
    onDeviceChange(null);
    setConnectionState("idle");
    setConnectionMessage("disconnected · your queue is still safe in its own little corner");
  }

  return (
    <section className="view-panel settings-view" aria-label="Settings">
      <div className="account-signin">
        {authSession?.user ? (
          <div className="account-signed-in">
            <p className="account-status">
              signed in as <span>{authSession.user.email ?? "google account"}</span>
            </p>
            <button
              className="account-signout"
              type="button"
              onClick={() => void signOutFromGoogle()}
              disabled={authBusy}
            >
              {authBusy ? "signing out…" : "sign out"}
            </button>
          </div>
        ) : (
          <button
            className="google-signin-button"
            type="button"
            onClick={() => void signInWithGoogle()}
            disabled={authBusy}
          >
            <span className="google-mark" aria-hidden="true">G</span>
            <span>{authBusy ? "opening google…" : "sign in with google"}</span>
          </button>
        )}
        <p className="account-kicker">
          {authSession?.user
            ? "signed in · shared session sync across devices is next."
            : "sign in to set up your side a account · synced sessions across devices are next."}
        </p>
        {!isSupabaseConfigured && (
          <p className="settings-status settings-status-error" role="status">
            Supabase sign-in needs its URL and publishable key in the web environment.
          </p>
        )}
        {authMessage && (
          <p className="settings-status settings-status-error" role="alert">
            {authMessage}
          </p>
        )}
      </div>

      <div className="provider-heading">
        <label className="visually-hidden" htmlFor="provider">
          Music provider
        </label>
        <select
          id="provider"
          className="provider-heading-select"
          value={providerId}
          onChange={(event) => onProviderChange(event.target.value as Provider)}
        >
          <option value="music-assistant">music assistant</option>
          <option value="mock">mock provider</option>
        </select>
        <span className="provider-chevron" aria-hidden="true" />
      </div>

      {providerId === "music-assistant" ? (
        <form className="settings-form" onSubmit={connectToProvider}>
          <div className="field-group">
            <label className="field-label" htmlFor="ma-address">
              server address
            </label>
            <input
              id="ma-address"
              type="text"
              autoComplete="url"
              value={serverAddress}
              onChange={(event) => setServerAddress(event.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ma-port">
              port
            </label>
            <input
              id="ma-port"
              type="number"
              min="1"
              max="65535"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ma-token">
              access token
            </label>
            <div className="token-control-row">
              <input
                id="ma-token"
                type="password"
                value={accessToken}
                onChange={(event) => setAccessToken(event.target.value)}
                placeholder="paste your long-lived access token"
                autoComplete="new-password"
                required
              />
              <button
                className="token-clear"
                type="button"
                onClick={clearSavedToken}
                disabled={!accessToken}
                aria-label="Clear saved Music Assistant token"
              >
                clear
              </button>
            </div>
          </div>

          {connection.connected && (
            <div className="field-group">
              <label className="field-label" htmlFor="ma-player">
                playback device
              </label>
              <select
                id="ma-player"
                value={selectedPlayerId}
                onChange={(event) => onDeviceChange(event.target.value || null)}
                disabled={!connection.players.length}
              >
                {connection.players.length
                  ? <option value="">choose a playback device</option>
                  : <option value="">no players found</option>}
                {connection.players.map((player) => (
                  <option key={player.id} value={player.id} disabled={!player.available}>
                    {player.name}{player.available ? "" : " · unavailable"}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="provider-actions">
            <button
              className="provider-connect"
              type="submit"
              disabled={connectionState === "connecting" || !accessToken}
            >
              {connectionState === "connecting" ? "connecting…" : connection.connected ? "reconnect" : "connect"}
            </button>
            {connection.connected && (
              <button className="provider-disconnect" type="button" onClick={disconnectProvider}>
                disconnect
              </button>
            )}
          </div>
          {connectionMessage && (
            <p className={connectionState === "error" ? "settings-status settings-status-error" : "settings-status"} role="status" aria-live="polite">
              {connectionMessage}
            </p>
          )}
          <p className="settings-note">
            address, port and token are stored in this browser · clear removes the saved token
          </p>
          {connection.connected && (
            <p className="settings-note">
              mood mixes search this provider and play through the selected device
            </p>
          )}
        </form>
      ) : (
        <p className="mock-provider-note">
          The mock source simulates Gemini's suggested songs without connecting to Music Assistant.
        </p>
      )}
    </section>
  );
}
