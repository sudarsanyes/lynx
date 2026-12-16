const { app, BrowserWindow, ipcMain, safeStorage, shell } = require("electron");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_SCHEME = "sidea";
const API_PORT = 43127;
const MINI_PLAYER_BOUNDS = { width: 360, height: 460 };
const allowedSecrets = new Set(["musicAssistantAccessToken", "geminiApiKey"]);
let mainWindow;
let apiServer;
let expandedWindowBounds;
let miniPlayerActive = false;
let shutdownPromise;
let shutdownComplete = false;
let authCallbackUrl;
authCallbackUrl = process.argv.find((arg) => arg.startsWith(`${APP_SCHEME}://`));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAsDefaultProtocolClient(APP_SCHEME);
  app.on("second-instance", (_event, commandLine) => {
    const callback = commandLine.find((arg) => arg.startsWith(`${APP_SCHEME}://`));
    if (callback) handleAuthCallback(callback);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleAuthCallback(url);
  });
}

function readSecrets() {
  const file = path.join(app.getPath("userData"), "secrets.json");
  if (!existsSync(file)) return {};
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; }
}

function writeSecrets(secrets) {
  const directory = app.getPath("userData");
  const file = path.join(directory, "secrets.json");
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
}

function assertSecretStorage() {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("Windows secure storage is unavailable, so SIDE A cannot store this secret safely.");
  }
}

ipcMain.handle("sidea:secret:get", (_event, name) => {
  if (!allowedSecrets.has(name)) throw new Error("Unknown secure setting.");
  assertSecretStorage();
  const encrypted = readSecrets()[name];
  return typeof encrypted === "string" ? safeStorage.decryptString(Buffer.from(encrypted, "base64")) : null;
});

ipcMain.handle("sidea:secret:set", (_event, name, value) => {
  if (!allowedSecrets.has(name) || typeof value !== "string") throw new Error("Invalid secure setting.");
  assertSecretStorage();
  const secrets = readSecrets();
  secrets[name] = safeStorage.encryptString(value).toString("base64");
  writeSecrets(secrets);
});

ipcMain.handle("sidea:secret:clear", (_event, name) => {
  if (!allowedSecrets.has(name)) throw new Error("Unknown secure setting.");
  const secrets = readSecrets();
  delete secrets[name];
  writeSecrets(secrets);
});

ipcMain.handle("sidea:open-external", async (_event, url) => {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Only secure web sign-in links can be opened.");
  await shell.openExternal(url);
});
ipcMain.handle("sidea:window:close", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});
ipcMain.handle("sidea:window:set-mini-player", (event, enabled) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return false;
  const shouldEnable = enabled === true;
  if (shouldEnable === miniPlayerActive) return miniPlayerActive;

  if (shouldEnable) {
    expandedWindowBounds = mainWindow.getBounds();
    const bounds = {
      x: Math.round(expandedWindowBounds.x + (expandedWindowBounds.width - MINI_PLAYER_BOUNDS.width) / 2),
      y: Math.round(expandedWindowBounds.y + (expandedWindowBounds.height - MINI_PLAYER_BOUNDS.height) / 2),
      ...MINI_PLAYER_BOUNDS,
    };
    miniPlayerActive = true;
    mainWindow.setResizable(false);
    mainWindow.setMinimumSize(MINI_PLAYER_BOUNDS.width, MINI_PLAYER_BOUNDS.height);
    mainWindow.setAlwaysOnTop(true);
    mainWindow.setBounds(bounds, true);
  } else {
    miniPlayerActive = false;
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(360, 640);
    if (expandedWindowBounds) mainWindow.setBounds(expandedWindowBounds, true);
    expandedWindowBounds = undefined;
  }

  return miniPlayerActive;
});
ipcMain.handle("sidea:auth:pending", () => {
  const pending = authCallbackUrl;
  authCallbackUrl = undefined;
  return pending ?? null;
});

function handleAuthCallback(url) {
  authCallbackUrl = url;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("sidea:auth-callback", url);
}

function loadDesktopConfig() {
  const configPath = path.join(__dirname, "desktop-config.json");
  if (!existsSync(configPath)) return {};
  try { return JSON.parse(readFileSync(configPath, "utf8")); } catch { return {}; }
}

async function startApi() {
  const config = loadDesktopConfig();
  if (config.supabaseUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = config.supabaseUrl;
  if (config.supabasePublishableKey) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = config.supabasePublishableKey;
  process.env.LYNX_DESKTOP_MODE = "1";
  process.env.LYNX_HOST = "127.0.0.1";
  process.env.LYNX_PORT = String(API_PORT);
  process.env.LYNX_WEB_ROOT = path.join(__dirname, "..", "web", "dist");
  const serverPath = path.join(__dirname, "..", "api", "dist", "server.js");
  const api = await import(pathToFileURL(serverPath).href);
  apiServer = api;
  return api.startLynxApi();
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    minimizable: false,
    maximizable: false,
    frame: false,
    backgroundColor: "#000000",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith("https://")) void shell.openExternal(target);
    return { action: "deny" };
  });
  mainWindow.loadURL(url);
  mainWindow.on("closed", () => { mainWindow = null; });
  mainWindow.webContents.once("did-finish-load", () => {
    if (authCallbackUrl) handleAuthCallback(authCallbackUrl);
  });
}

app.whenReady().then(async () => {
  try {
    const address = await startApi();
    createWindow(address);
  } catch (error) {
    console.error("SIDE A could not start its local service:", error);
    const { dialog } = require("electron");
    dialog.showErrorBox("SIDE A could not start", error instanceof Error ? error.message : String(error));
    app.quit();
  }
});

app.on("before-quit", (event) => {
  if (shutdownComplete) return;
  event.preventDefault();
  if (shutdownPromise) return;
  shutdownPromise = (async () => {
    try {
      if (apiServer) await apiServer.stopLynxApi();
    } catch (error) {
      console.error("SIDE A shutdown could not confirm Music Assistant stopped:", error);
    } finally {
      shutdownComplete = true;
      app.quit();
    }
  })();
});

app.on("window-all-closed", () => app.quit());
