const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sideaDesktop", {
  getSecret: (name) => ipcRenderer.invoke("sidea:secret:get", name),
  setSecret: (name, value) => ipcRenderer.invoke("sidea:secret:set", name, value),
  clearSecret: (name) => ipcRenderer.invoke("sidea:secret:clear", name),
  openExternal: (url) => ipcRenderer.invoke("sidea:open-external", url),
  closeWindow: () => ipcRenderer.invoke("sidea:window:close"),
  setMiniPlayer: (enabled) => ipcRenderer.invoke("sidea:window:set-mini-player", enabled),
  onAuthCallback: (callback) => {
    const listener = (_event, url) => callback(url);
    ipcRenderer.on("sidea:auth-callback", listener);
    void ipcRenderer.invoke("sidea:auth:pending").then((url) => {
      if (url) callback(url);
    });
    return () => ipcRenderer.removeListener("sidea:auth-callback", listener);
  },
});
