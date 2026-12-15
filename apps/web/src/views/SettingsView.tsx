import "../styles/settings.css";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../services/supabase";
import { getSavedSecret, saveSecret } from "../services/desktopSettings";
import type {
  MusicAssistantConnectRequest,
  MusicAssistantConnectionStatus,
} from "@lynx/contracts";

type SettingsViewProps = {
  selectedDeviceId: string | null;
  onDeviceChange: (deviceId: string | null) => void;
  onConnectionStatusChange: (status: MusicAssistantConnectionStatus) => void;
};

const tokenStorageKey = "lynx.musicAssistantAccessToken";
const addressStorageKey = "lynx.musicAssistantServerAddress";
const portStorageKey = "lynx.musicAssistantPort";
const reconnectStorageKey = "lynx.musicAssistantAutoReconnect";
const geminiApiKeyStorageKey = "lynx.geminiApiKey";
const geminiModelStorageKey = "lynx.geminiModel";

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
  selectedDeviceId,
  onDeviceChange,
  onConnectionStatusChange,
}: SettingsViewProps) {
  const [serverAddress, setServerAddress] = useState(() =>
    readStoredValue(addressStorageKey) ?? "192.168.2.2",
  );
  const [port, setPort] = useState(() => readStoredValue(portStorageKey) ?? "8095");
  const [accessToken, setAccessToken] = useState(() =>
    "",
  );
  const [geminiApiKey, setGeminiApiKey] = useState(() =>
    "",
  );
  const [geminiModel, setGeminiModel] = useState(() =>
    readStoredValue(geminiModelStorageKey) ?? "gemini-3.5-flash-lite",
  );
  const [connection, setConnection] = useState<MusicAssistantConnectionStatus>({ connected: false });
  const selectedPlayerId = selectedDeviceId ?? "";
  const selectedDeviceIdRef = useRef(selectedDeviceId);
  selectedDeviceIdRef.current = selectedDeviceId;
  const [connectionState, setConnectionState] = useState<"idle" | "connecting" | "error">("idle");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const authEventReceived = useRef(false);
  const handledAuthCodes = useRef(new Set<string>());
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [geminiSettingsMessage, setGeminiSettingsMessage] = useState("");

  async function saveGeminiApiKey(value: string) {
    setGeminiApiKey(value);
    try {
      await saveSecret("geminiApiKey", value.trim());
    } catch {
      setGeminiSettingsMessage("could not save the Gemini key securely on this device");
    }
  }

  function saveGeminiModel(value: string) {
    setGeminiModel(value);
    try {
      if (value.trim()) window.localStorage.setItem(geminiModelStorageKey, value.trim());
      else window.localStorage.removeItem(geminiModelStorageKey);
    } catch {
      setGeminiSettingsMessage("could not save the Gemini model in this browser");
    }
  }

  useEffect(() => {
    let active = true;
    void Promise.all([
      getSavedSecret("musicAssistantAccessToken"),
      getSavedSecret("geminiApiKey"),
    ]).then(([token, apiKey]) => {
      if (!active) return;
      setAccessToken(token ?? "");
      setGeminiApiKey(apiKey ?? "");
    }).catch(() => {
      if (active) setGeminiSettingsMessage("could not read saved secure settings on this device");
    });
    return () => { active = false; };
  }, []);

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

    const unsubscribeDesktopAuth = window.sideaDesktop?.onAuthCallback((url) => {
      let callback: URL;
      try { callback = new URL(url); } catch { return; }
      const code = callback.searchParams.get("code");
      const error = callback.searchParams.get("error_description") ?? callback.searchParams.get("error");
      if (error) {
        setAuthMessage(googleAuthErrorMessage(new Error(error)));
        setAuthBusy(false);
        return;
      }
      if (!code) {
        setAuthMessage("Google returned without a sign-in code. Try signing in again.");
        setAuthBusy(false);
        return;
      }
      if (handledAuthCodes.current.has(code)) return;
      handledAuthCodes.current.add(code);
      setAuthBusy(true);
      void authClient!.auth.exchangeCodeForSession(code).then(({ data, error: exchangeError }) => {
        if (!active) return;
        if (exchangeError) setAuthMessage(googleAuthErrorMessage(exchangeError));
        else {
          authEventReceived.current = true;
          setAuthSession(data.session);
          setAuthMessage("");
        }
      }).catch((error) => {
        if (active) setAuthMessage(error instanceof Error ? error.message : "Could not complete Google sign-in.");
      }).finally(() => { if (active) setAuthBusy(false); });
    });

    void restoreAuthSession();

    return () => {
      active = false;
      unsubscribeDesktopAuth?.();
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
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.sideaDesktop ? "sidea://auth/callback" : window.location.origin,
        ...(window.sideaDesktop ? { skipBrowserRedirect: true } : {}),
      },
    });
    if (error) {
      setAuthMessage(googleAuthErrorMessage(error));
      setAuthBusy(false);
      return;
    }
    if (window.sideaDesktop && data.url) {
      try {
        await window.sideaDesktop.openExternal(data.url);
      } catch (error) {
        setAuthMessage(error instanceof Error ? error.message : "Could not open Google sign-in.");
        setAuthBusy(false);
      }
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
        const savedToken = await getSavedSecret("musicAssistantAccessToken");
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
        await saveSecret("musicAssistantAccessToken", accessToken);
        if (!window.sideaDesktop) window.localStorage.setItem(tokenStorageKey, accessToken);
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

  async function clearSavedToken() {
    try {
      await saveSecret("musicAssistantAccessToken", "");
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

      <details className="settings-disclosure gemini-settings">
        <summary><span>gemini</span></summary>
        <div className="gemini-settings-fields">
          <div className="field-group">
            <label className="field-label" htmlFor="gemini-api-key">api key</label>
            <div className="token-control-row">
              <input
                id="gemini-api-key"
                type="password"
                autoComplete="new-password"
                value={geminiApiKey}
                onChange={(event) => void saveGeminiApiKey(event.target.value)}
                placeholder="paste your Gemini API key"
              />
              <button
                className="token-clear"
                type="button"
                onClick={() => void saveGeminiApiKey("")}
                disabled={!geminiApiKey}
                aria-label="Clear saved Gemini API key"
              >clear</button>
            </div>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="gemini-model">model</label>
            <input
              id="gemini-model"
              type="text"
              value={geminiModel}
              onChange={(event) => saveGeminiModel(event.target.value)}
              placeholder="gemini-3.5-flash-lite"
            />
          </div>
          {geminiSettingsMessage && (
            <p className="settings-status settings-status-error" role="alert">
              {geminiSettingsMessage}
            </p>
          )}
        </div>
      </details>

      <details className="settings-disclosure provider-settings">
        <summary className="provider-settings-summary"><span>music assistant</span></summary>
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
                onClick={() => void clearSavedToken()}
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
        </form>
      </details>
    </section>
  );
}
