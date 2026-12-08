const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  oku: () => ipcRenderer.invoke("oku"),
  fikir: (metin) => ipcRenderer.invoke("fikir", metin),
  fikirSes: (arrayBuffer, mime) => ipcRenderer.invoke("fikir-ses", arrayBuffer, mime),
  islem: (ad, ...arg) => ipcRenderer.invoke("islem", ad, ...arg),
  ac: (yol) => ipcRenderer.invoke("ac", yol),
  pencere: (komut) => ipcRenderer.send("pencere", komut),
  fare: (kartta) => ipcRenderer.send("fare", kartta),
  menu: () => ipcRenderer.send("menu"),
  onGorunum: (cb) => ipcRenderer.on("gorunum", (_e, g) => cb(g)),
  onDegisim: (cb) => ipcRenderer.on("veri-degisti", () => cb()),
  onCam: (cb) => ipcRenderer.on("cam", (_e, c) => cb(c)),
  onDurum: (cb) => ipcRenderer.on("durum", (_e, d) => cb(d)),
  onYakala: (cb) => ipcRenderer.on("yakala", (_e, ayar) => cb(ayar)),
});
