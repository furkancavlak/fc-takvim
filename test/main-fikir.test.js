const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");

const KOK = path.resolve(__dirname, "..");
const MAIN = fs.readFileSync(path.join(KOK, "main.js"), "utf8");

function sahteAnaSurec(t, sahteMetin) {
  const dizin = fs.mkdtempSync(path.join(os.tmpdir(), "takvim-main-fikir-"));
  const dosya = path.join(dizin, "takvim.json");
  const kullanici = path.join(dizin, "user-data");
  const oncekiDosya = process.env.TAKVIM_DOSYA;
  process.env.TAKVIM_DOSYA = dosya;
  delete require.cache[require.resolve("../veri")];
  const V = require("../veri");
  const ipc = new Map();
  const electron = {
    app: {
      getPath: (ad) => ad === "userData" ? kullanici : dizin,
      setAppUserModelId() {}, requestSingleInstanceLock: () => false,
      quit() {}, on() {},
    },
    ipcMain: { handle: (ad, fn) => ipc.set(ad, fn), on() {} },
    BrowserWindow: function () {}, Tray: function () {}, Menu: {}, nativeImage: {},
    screen: {}, shell: {}, globalShortcut: {},
  };
  const sahteProcess = {
    argv: [process.execPath, path.join(KOK, "main.js")],
    env: { ...process.env, TAKVIM_DOSYA: dosya, TAKVIM_AYAR: path.join(dizin, "ayar.json"), TAKVIM_SAHTE_CEVIRI: sahteMetin },
    execPath: process.execPath,
  };
  const modul = { exports: {} };
  const baglam = {
    require: (ad) => ad === "electron" ? electron : ad === "./veri" ? V : require(ad),
    module: modul, exports: modul.exports, __dirname: KOK, __filename: path.join(KOK, "main.js"),
    process: sahteProcess, console, Buffer, ArrayBuffer, SharedArrayBuffer,
    setImmediate, setTimeout, clearTimeout,
  };
  vm.runInNewContext(MAIN, baglam, { filename: "main.js" });
  t.after(() => {
    if (oncekiDosya == null) delete process.env.TAKVIM_DOSYA;
    else process.env.TAKVIM_DOSYA = oncekiDosya;
    delete require.cache[require.resolve("../veri")];
    fs.rmSync(dizin, { recursive: true, force: true });
  });
  return { V, ipc, kullanici };
}

test("sahte çeviri fikri hazırlar ve uygulamanın kaydını siler", async (t) => {
  const { V, ipc, kullanici } = sahteAnaSurec(t, "Sesli deneme fikri");
  const sonuc = await ipc.get("fikir-ses")(null, Uint8Array.from([1, 2, 3]).buffer, "audio/webm");
  await new Promise(setImmediate);
  const fikir = V.oku().fikirler.find((f) => f.id === sonuc.id);
  assert.equal(fikir.durum, "hazir");
  assert.equal(fikir.metin, "Sesli deneme fikri");
  assert.equal(fikir.ses, undefined);
  assert.equal(fs.existsSync(path.join(kullanici, "ses", `${sonuc.id}.webm`)), false);
});

test("boş sahte çeviri hata olur ve kayıt inceleme için kalır", async (t) => {
  const { V, ipc, kullanici } = sahteAnaSurec(t, "");
  const sonuc = await ipc.get("fikir-ses")(null, Uint8Array.from([4, 5, 6]).buffer, "audio/webm");
  await new Promise(setImmediate);
  const fikir = V.oku().fikirler.find((f) => f.id === sonuc.id);
  assert.equal(fikir.durum, "hata");
  assert.ok(fikir.ses);
  assert.equal(fs.existsSync(path.join(kullanici, "ses", `${sonuc.id}.webm`)), true);
});
