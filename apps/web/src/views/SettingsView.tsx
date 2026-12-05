import "../styles/settings.css";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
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
};

export function SettingsView({
  providerId,
  selectedDeviceId,
  onProviderChange,
  onDeviceChange,
}: SettingsViewProps) {
  const [serverAddress, setServerAddress] = useState("192.168.2.2");
  const [port, setPort] = useState("8095");
  const [accessToken, setAccessToken] = useState("");
  const [connection, setConnection] = useState<MusicAssistantConnectionStatus>({ connected: false });
  const selectedPlayerId = selectedDeviceId ?? "";
  const selectedDeviceIdRef = useRef(selectedDeviceId);
  selectedDeviceIdRef.current = selectedDeviceId;
  const [connectionState, setConnectionState] = useState<"idle" | "connecting" | "error">("idle");
  const [connectionMessage, setConnectionMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/providers/music-assistant/status")
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as MusicAssistantConnectionStatus;
      })
      .then((result) => {
        if (!active || !result) return;
        setConnection(result);
        if (result.connected) {
          setServerAddress(result.serverAddress ?? "192.168.2.2");
          setPort(String(result.port ?? 8095));
          const preferredPlayer = result.players.find(
            (player) => player.id === selectedDeviceIdRef.current && player.available,
          );
          onDeviceChange(preferredPlayer?.id ?? null);
          setConnectionMessage(
            `connected to ${result.serverName ?? "Music Assistant"} · ${result.serverVersion ?? ""}`,
          );
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  async function connectToProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConnectionState("connecting");
    setConnectionMessage("asking the server to say hello…");

    try {
      const response = await fetch("/api/providers/music-assistant/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          serverAddress,
          port: Number(port),
          accessToken,
        } satisfies MusicAssistantConnectRequest),
      });
      const result = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok || result.connected !== true) {
        throw new Error(result.error ?? "Could not connect to Music Assistant.");
      }

      const connected = result as unknown as Extract<MusicAssistantConnectionStatus, { connected: true }>;
      setConnection(connected);
      setAccessToken("");
      const preferredPlayer = connected.players.find(
        (player) => player.id === selectedDeviceId && player.available,
      );
      onDeviceChange(preferredPlayer?.id ?? null);
      setConnectionState("idle");
      setConnectionMessage(
        `connected to ${connected.serverName} · ${connected.serverVersion}`,
      );
    } catch (error) {
      setConnectionState("error");
      setConnectionMessage(
        error instanceof Error ? error.message : "Could not connect to Music Assistant.",
      );
    }
  }

  async function disconnectProvider() {
    await fetch("/api/providers/music-assistant/connection", { method: "DELETE" });
    setConnection({ connected: false });
    onDeviceChange(null);
    setConnectionState("idle");
    setConnectionMessage("disconnected · your queue is still safe in its own little corner");
  }

  return (
    <section className="view-panel settings-view" aria-label="Settings">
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
            <input
              id="ma-token"
              type="password"
              value={accessToken}
              onChange={(event) => setAccessToken(event.target.value)}
              placeholder={connection.connected ? "connected · enter only to reconnect" : "paste your long-lived access token"}
              autoComplete="new-password"
              required
            />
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
            address and port are prefilled · token stays in memory and clears from this form after connection
          </p>
          {connection.connected && (
            <p className="settings-note">
              mood mixes search this provider and play through the selected device
            </p>
          )}
        </form>
      ) : (
        <p className="mock-provider-note">
          The mock source uses the local catalogue and simulated playback.
        </p>
      )}
    </section>
  );
}
