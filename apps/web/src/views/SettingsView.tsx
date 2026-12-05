import "../styles/settings.css";
import { useState } from "react";
import type { ProviderId } from "@lynx/contracts";

type Provider = Extract<ProviderId, "music-assistant" | "mock">;

export function SettingsView() {
  const [provider, setProvider] =
    useState<Provider>("music-assistant");

  return (
    <section className="view-panel settings-view" aria-label="Settings">
      <div className="provider-heading">
        <label className="visually-hidden" htmlFor="provider">
          Music provider
        </label>
        <select
          id="provider"
          className="provider-heading-select"
          value={provider}
          onChange={(event) =>
            setProvider(event.target.value as Provider)
          }
        >
          <option value="music-assistant">music assistant</option>
          <option value="mock">mock provider</option>
        </select>
        <span className="provider-chevron" aria-hidden="true" />
      </div>

      {provider === "music-assistant" ? (
        <form className="settings-form">
          <div className="field-group">
            <label className="field-label" htmlFor="ma-url">
              server url
            </label>
            <input
              id="ma-url"
              type="url"
              placeholder="http://homeassistant.local:8095"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ma-token">
              api token
            </label>
            <input
              id="ma-token"
              type="password"
              placeholder="••••••••••••••••"
              autoComplete="off"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="ma-player">
              playback device
            </label>
            <select id="ma-player" defaultValue="living-room">
              <option value="living-room">
                living room (bose soundbar)
              </option>
              <option value="office">office</option>
            </select>
          </div>
          <p className="settings-note">
            preview only · no connection is made and credentials are not stored
          </p>
        </form>
      ) : (
        <p className="mock-provider-note">
          The mock provider uses a local catalogue and simulated playback.
        </p>
      )}
    </section>
  );
}