export type DesktopSecretName = "musicAssistantAccessToken" | "geminiApiKey";

declare global {
  interface Window {
    sideaDesktop?: {
      getSecret(name: DesktopSecretName): Promise<string | null>;
      setSecret(name: DesktopSecretName, value: string): Promise<void>;
      clearSecret(name: DesktopSecretName): Promise<void>;
      openExternal(url: string): Promise<void>;
      closeWindow(): Promise<void>;
      setMiniPlayer(enabled: boolean): Promise<boolean>;
      onAuthCallback(callback: (url: string) => void): () => void;
    };
  }
}

const localStorageKeys: Record<DesktopSecretName, string> = {
  musicAssistantAccessToken: "lynx.musicAssistantAccessToken",
  geminiApiKey: "lynx.geminiApiKey",
};

export async function getSavedSecret(name: DesktopSecretName): Promise<string | null> {
  if (window.sideaDesktop) return window.sideaDesktop.getSecret(name);
  try {
    return window.localStorage.getItem(localStorageKeys[name]);
  } catch {
    return null;
  }
}

export async function saveSecret(name: DesktopSecretName, value: string): Promise<void> {
  if (window.sideaDesktop) {
    if (value) await window.sideaDesktop.setSecret(name, value);
    else await window.sideaDesktop.clearSecret(name);
    return;
  }
  if (value) window.localStorage.setItem(localStorageKeys[name], value);
  else window.localStorage.removeItem(localStorageKeys[name]);
}
