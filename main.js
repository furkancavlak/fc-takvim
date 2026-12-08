const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, screen, shell, globalShortcut, systemPreferences } = require("electron");
const { execFileSync, spawn } = require("child_process");
const { randomUUID } = require("crypto");
const fs = require("fs");
const path = require("path");
const V = require("./veri");

const KOK = __dirname;
const AYARP = process.env.TAKVIM_AYAR || path.join(KOK, "ayar.json");
const PLATFORM = process.platform;
const MAC = PLATFORM === "darwin";

function pythonKomutu(platform, ayar) {
  const secilen = typeof ayar === "string" ? ayar.trim() : "";
  return secilen || (platform === "win32" ? "py -3" : "python3");
}
function macPencereKonumu(tepsi, pencere, calisma) {
  const x = tepsi.x + tepsi.width / 2 - pencere.width / 2;
  const y = tepsi.y + tepsi.height;
  return {
    x: Math.round(Math.min(Math.max(x, calisma.x), calisma.x + calisma.width - pencere.width)),
    y: Math.round(Math.min(Math.max(y, calisma.y), calisma.y + calisma.height - pencere.height)),
  };
}
function acilisPlani(platform, electronYolu, uygulamaYolu, evDizini) {
  if (platform === "darwin") return {
    tur: "launch-agent",
    dosya: `${String(evDizini).replace(/[\\/]+$/, "")}/Library/LaunchAgents/com.fctakvim.widget.plist`,
    programArguments: [electronYolu, uygulamaYolu],
  };
  if (platform === "win32") return { tur: "login-item", path: electronYolu, args: [uygulamaYolu] };
  return { tur: "yok" };
}
module.exports.pythonKomutu = pythonKomutu;
module.exports.macPencereKonumu = macPencereKonumu;
module.exports.acilisPlani = acilisPlani;

/* Test switches: --kare=<png>, --duman=<json>, --film=<dir>. */
const bayrak = (ad) => {
  const a = process.argv.find((x) => x === `--${ad}` || x.startsWith(`--${ad}=`));
  return a ? (a.includes("=") ? a.slice(a.indexOf("=") + 1) : true) : null;
};
const KARE = bayrak("kare");
const ADIM = bayrak("adim");
const ADIM_KARE = !!bayrak("adim-kare");
const DUMAN = bayrak("duman");
const FILM = bayrak("film");
const TEST = !!(KARE || DUMAN || FILM);
const gizliBaslat = !!bayrak("gizli");
if ((DUMAN || FILM || ADIM) && !process.env.TAKVIM_DOSYA) {
  const testAdi = DUMAN ? "Duman testi" : FILM ? "Film kaydı" : "Kare adımları";
  console.error(`${testAdi} gerçek veriyi korumak için yalnız TAKVIM_DOSYA ayarlıyken çalışır.`);
  process.exit(2);
}
if (FILM && typeof FILM !== "string") {
  console.error("Film kaydı için --film=<klasör> gerekli.");
  process.exit(2);
}

/* Card size and the transparent rim that holds its shadow. Keep in step with --kenar in index.html. */
const KENAR = 26;
const GEN = 392 + KENAR * 2;
const BOY = 760 + KENAR * 2;

let AYAR = {
  x: null, y: null, ustte: false, acilis: true, bildirim: true,
  kisayol: "Control+Alt+Space", ses_model: "large-v3-turbo", python: "",
  yayinSonrasi: V.YAYIN_SONRASI, yeniVideoIsleri: V.YENI_VIDEO_ISLERI,
};
if (!TEST || process.env.TAKVIM_AYAR) {
  try { AYAR = { ...AYAR, ...JSON.parse(fs.readFileSync(AYARP, "utf8")) }; } catch {}
}
delete AYAR.kucuk;
function ayarYaz() {
  if (TEST) return;
  try { fs.writeFileSync(AYARP, JSON.stringify(AYAR, null, 2)); } catch {}
}

let win = null;
let tray = null;
let trayMenusu = null;
let kapaniyor = false;
let gizlemeSayaci = 0;
let gizlemeBekliyor = 0;
let ilkGosterim = true;
let sonOdakKaybi = -Infinity;
let DUMAN_KAYITLAR = [];

function gorunumKarari(gorunur, kapaniyor, odakli, sonOdakKaybindanMs) {
  if (!gorunur || kapaniyor) return "ac";
  if (odakli || sonOdakKaybindanMs < 400) return "kapat";
  return "one-getir";
}
module.exports.gorunumKarari = gorunumKarari;

/* ---------- data ---------- */
function guvenliOku() {
  try { return { veri: V.oku(), hata: null }; }
  catch (e) { return { veri: null, hata: "takvim.json okunamadı: " + e.message }; }
}

const yazan = () => typeof AYAR.ad === "string" && AYAR.ad.trim() ? AYAR.ad.trim() : "ben";
const ISLEMLER = {
  ekle: (a) => V.ekle(a, yazan()),
  guncelle: (id, a, secenek = {}) => V.guncelle(id, a, yazan(), AYAR.yayinSonrasi, secenek),
  not: (id, m) => V.notEkle(id, m, yazan()),
  eksikEkle: (id, m, a = {}) => V.eksikEkle(id, m, { sahip: a.sahip || "ben", son: a.son || "" }, yazan()),
  eksikDuzenle: (id, sira, a) => V.eksikDuzenle(id, sira + 1, a, yazan()),
  eksikIsaretle: (id, sira, bitti) => V.eksikIsaretle(id, sira + 1, bitti, yazan()),
  eksikSil: (id, sira) => V.eksikSil(id, sira + 1, yazan()),
  bagEkle: (id, ad, yol) => V.bagEkle(id, ad, yol, yazan()),
  bagSil: (id, sira) => V.bagSil(id, sira, yazan()),
  sil: (id) => V.sil(id, yazan()),
};
ipcMain.handle("oku", () => guvenliOku());
function veriDegistiGonder() {
  if (win && !win.isDestroyed()) win.webContents.send("veri-degisti");
}
ipcMain.handle("fikir", (_e, metin) => {
  const fikir = V.fikirEkle(metin, yazan());
  veriDegistiGonder();
  return { id: fikir.id };
});

function komutParcala(komut) {
  return String(komut || "").match(/(?:[^\s"]+|"[^"]*")+/g)?.map((x) => x.replace(/^"|"$/g, "")) || [];
}
function ceviriBitti(id, ses, metin) {
  try {
    const yazi = String(metin || "").trim();
    if (!yazi) {
      V.fikirDurum(id, "hata");
    } else {
      fs.unlinkSync(ses);
      V.fikirDurum(id, "hazir", yazi);
    }
  } catch {
    try { V.fikirDurum(id, "hata"); } catch {}
  }
  veriDegistiGonder();
}
function ceviriyiBaslat(id, ses) {
  if (Object.prototype.hasOwnProperty.call(process.env, "TAKVIM_SAHTE_CEVIRI")) {
    setImmediate(() => ceviriBitti(id, ses, process.env.TAKVIM_SAHTE_CEVIRI));
    return;
  }
  const parcalar = komutParcala(pythonKomutu(PLATFORM, AYAR.python));
  if (!parcalar.length) { ceviriBitti(id, ses, ""); return; }
  const model = typeof AYAR.ses_model === "string" && AYAR.ses_model.trim() ? AYAR.ses_model.trim() : "large-v3-turbo";
  const cocuk = spawn(parcalar[0], [...parcalar.slice(1), path.join(KOK, "cevir.py"), ses, model], {
    windowsHide: true,
    env: {
      ...process.env,
      PYTHON_MANAGER_USE_VENV: "0", PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1",
      HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1",
    },
  });
  const cikti = [];
  let tamamlandi = false;
  const bitir = (metin = "") => {
    if (tamamlandi) return;
    tamamlandi = true;
    clearTimeout(zamanAsimi);
    ceviriBitti(id, ses, metin);
  };
  cocuk.stdout.on("data", (parca) => cikti.push(parca));
  cocuk.on("error", () => bitir());
  cocuk.on("close", (kod) => bitir(kod === 0 ? Buffer.concat(cikti).toString("utf8") : ""));
  const zamanAsimi = setTimeout(() => { try { cocuk.kill(); } catch {} bitir(); }, 120000);
}
ipcMain.handle("fikir-ses", (_e, arrayBuffer, mime) => {
  if (!/^audio\//i.test(String(mime || ""))) throw new Error("Geçersiz ses türü");
  const tampon = arrayBuffer instanceof ArrayBuffer
    ? Buffer.from(arrayBuffer)
    : ArrayBuffer.isView(arrayBuffer) ? Buffer.from(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength) : null;
  if (!tampon?.length) throw new Error("Ses kaydı boş");
  const id = `fikir-${randomUUID()}`;
  const sesDizini = path.join(app.getPath("userData"), "ses");
  const ses = path.join(sesDizini, `${id}.webm`);
  fs.mkdirSync(sesDizini, { recursive: true });
  fs.writeFileSync(ses, tampon, { flag: "wx" });
  try { V.fikirSesEkle(id, ses, yazan()); }
  catch (e) { try { fs.unlinkSync(ses); } catch {} throw e; }
  ceviriyiBaslat(id, ses);
  return { id };
});
ipcMain.handle("islem", (_e, ad, ...arg) => {
  try {
    if (!ISLEMLER[ad]) throw new Error("Bilinmeyen işlem: " + ad);
    const kayit = ISLEMLER[ad](...arg);
    if (kayit?.soru === "acik-isler") return { tamam: false, soru: "acik-isler", sayi: kayit.sayi };
    tepsiYazisiniGuncelle();
    return { tamam: true, kayit, ...guvenliOku() };
  } catch (e) {
    return { tamam: false, hata: e.message };
  }
});

/* Open a link from a record: web address in the browser, file or folder in Explorer. */
ipcMain.handle("ac", async (_e, yol) => {
  if (/^https?:\/\//i.test(yol)) { await shell.openExternal(yol); return ""; }
  const tam = path.isAbsolute(yol) ? yol : path.join(KOK, "..", yol);
  if (!fs.existsSync(tam)) return "Bulunamadı: " + tam;
  return shell.openPath(tam);
});

/* ---------- frosted glass: the desktop picture, blurred, placed exactly behind the card ---------- */
let DUVAR = null;
function duvarOku() {
  if (MAC) return null;
  try {
    const yol = path.join(process.env.APPDATA, "Microsoft", "Windows", "Themes", "TranscodedWallpaper");
    const resim = nativeImage.createFromBuffer(fs.readFileSync(yol));
    if (resim.isEmpty()) return null;
    const boyut = resim.getSize();
    let stil = "10";
    try {
      const cikti = execFileSync("reg", ["query", "HKCU\\Control Panel\\Desktop", "/v", "WallpaperStyle"], { windowsHide: true, encoding: "latin1", timeout: 3000 });
      stil = (cikti.match(/WallpaperStyle\s+REG_SZ\s+(\d+)/i) || [])[1] || "10";
    } catch {}
    const onizleme = resim.resize({ width: 480, quality: "good" });
    return { url: "data:image/jpeg;base64," + onizleme.toJPEG(74).toString("base64"), gen: boyut.width, boy: boyut.height, stil };
  } catch {
    return null;
  }
}
function camGonder() {
  if (!win || win.isDestroyed()) return;
  if (MAC) { win.webContents.send("cam", { mac: true }); return; }
  if (!DUVAR) return;
  const b = win.getBounds();
  const d = screen.getDisplayMatching(b);
  const olcek = d.scaleFactor || 1;
  const dg = d.bounds.width, db = d.bounds.height;
  let g, y;
  if (DUVAR.stil === "0") { g = DUVAR.gen / olcek; y = DUVAR.boy / olcek; }          // centred, real size
  else if (DUVAR.stil === "2") { g = dg; y = db; }                                    // stretched
  else {                                                                              // fit (6) or fill (10, 22)
    const o = DUVAR.stil === "6" ? Math.min(dg / DUVAR.gen, db / DUVAR.boy) : Math.max(dg / DUVAR.gen, db / DUVAR.boy);
    g = DUVAR.gen * o; y = DUVAR.boy * o;
  }
  win.webContents.send("cam", {
    url: DUVAR.url, g, y,
    x: d.bounds.x + (dg - g) / 2 - b.x,
    yy: d.bounds.y + (db - y) / 2 - b.y,
  });
}

/* ---------- window ---------- */
function ekranIcinde(x, y) {
  if (![x, y].every(Number.isFinite)) return false;
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    const sol = Math.max(x + KENAR, a.x);
    const sag = Math.min(x + GEN - KENAR, a.x + a.width);
    const ust = Math.max(y + KENAR, a.y);
    const alt = Math.min(y + BOY - KENAR, a.y + a.height);
    return sag - sol >= 80 && alt - ust >= 60;
  });
}
function ilkKonum() {
  if (MAC && tray && !tray.isDestroyed()) {
    const t = tray.getBounds();
    const a = screen.getDisplayMatching(t).workArea;
    return macPencereKonumu(t, { width: GEN, height: BOY }, a);
  }
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - GEN + KENAR - 20, y: a.y - KENAR + 20 };
}
function ekranaSigdir(x, y) {
  if (MAC) return ilkKonum();
  if (!ekranIcinde(x, y)) ({ x, y } = ilkKonum());
  const d = screen.getDisplayMatching({ x, y, width: GEN, height: BOY });
  const a = d.workArea;
  const minX = a.x - KENAR;
  const maxX = Math.max(minX, a.x + a.width - GEN + KENAR);
  const minY = a.y - KENAR;
  const maxY = Math.max(minY, a.y + a.height - BOY + KENAR);
  return { x: Math.round(Math.min(Math.max(x, minX), maxX)), y: Math.round(Math.min(Math.max(y, minY), maxY)) };
}

function pencereKur() {
  const konum = ekranaSigdir(AYAR.x, AYAR.y);
  if (konum.x !== AYAR.x || konum.y !== AYAR.y) {
    AYAR.x = konum.x; AYAR.y = konum.y;
    ayarYaz();
  }
  win = new BrowserWindow({
    ...konum, width: GEN, height: BOY,
    minWidth: GEN, maxWidth: GEN, minHeight: BOY, maxHeight: BOY,
    frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, skipTaskbar: true, show: false,
    alwaysOnTop: AYAR.ustte,
    title: "Takvim",
    icon: path.join(KOK, "ikon.png"),
    webPreferences: { preload: path.join(KOK, "preload.js"), backgroundThrottling: false },
  });
  if (MAC) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.webContents.setBackgroundThrottling(false);
  const kendiMedyaIstegi = (webContents, adres) => webContents === win.webContents && String(adres || "").startsWith("file://");
  win.webContents.session.setPermissionRequestHandler((webContents, izin, geriDon, ayrinti) => {
    const kendi = izin === "media" && kendiMedyaIstegi(webContents, ayrinti?.requestingUrl || ayrinti?.securityOrigin);
    if (!kendi || !MAC) { geriDon(kendi); return; }
    systemPreferences.askForMediaAccess("microphone").then(geriDon).catch(() => geriDon(false));
  });
  win.webContents.session.setPermissionCheckHandler((webContents, izin, kaynak, ayrinti) =>
    izin === "media" && kendiMedyaIstegi(webContents, ayrinti?.requestingUrl || kaynak));
  const sorgu = {};
  if (bayrak("ac")) sorgu.ac = String(bayrak("ac"));
  win.loadFile("index.html", { query: sorgu });

  win.webContents.on("did-finish-load", async () => {
    camGonder();
    durumGonder();
    if (!gizliBaslat && !FILM) await goster();
    if (KARE) {
      setTimeout(async () => {
        const adimlar = typeof ADIM === "string" ? ADIM.split(";").map((x) => x.trim()).filter(Boolean) : [];
        const kareKoku = KARE.toLowerCase().endsWith(".png") ? KARE.slice(0, -4) : KARE;
        for (let i = 0; i < adimlar.length; i++) {
          const adim = adimlar[i];
          try {
            if (adim === "yakala") {
              win.webContents.send("yakala", { ses: false });
            } else if (adim.startsWith("bekle:")) {
              const ms = Number(adim.slice(6));
              if (!Number.isFinite(ms) || ms < 0) throw new Error("geçersiz bekleme süresi");
              await bekle(ms);
            } else if (adim.startsWith("yaz:")) {
              win.webContents.insertText(adim.slice(4));
            } else if (adim.startsWith("tus:")) {
              const tus = adim.slice(4);
              if (!["Enter", "Escape", "ArrowRight"].includes(tus)) throw new Error("geçersiz tuş");
              win.webContents.sendInputEvent({ type: "keyDown", keyCode: tus });
              win.webContents.sendInputEvent({ type: "keyUp", keyCode: tus });
            } else {
              await dumanTik(adim);
            }
          } catch (e) {
            console.error(`Kare adımı başarısız: ${adim} (${e.message})`);
          }
          if (ADIM_KARE) {
            const ara = await win.webContents.capturePage();
            fs.writeFileSync(`${kareKoku}-${String(i + 1).padStart(2, "0")}.png`, ara.toPNG());
          }
          await bekle(450);
        }
        const resim = await win.webContents.capturePage();
        fs.writeFileSync(KARE, resim.toPNG());
        kapaniyor = true;
        app.exit(0);
      }, 1800);
    }
    if (DUMAN) dumanCalistir();
    if (FILM) filmCalistir();
  });

  win.on("move", camGonder);
  win.on("show", fareyiEtkinlestir);
  win.on("blur", () => { sonOdakKaybi = Date.now(); });
  win.on("moved", () => {
    if (MAC) return;
    const b = win.getBounds();
    AYAR.x = b.x; AYAR.y = b.y;
    ayarYaz();
    camGonder();
  });
  win.on("close", (e) => {
    if (!kapaniyor) { e.preventDefault(); gizle(); } // close = keep living in the tray
  });
}

function durumGonder() {
  if (win && !win.isDestroyed()) win.webContents.send("durum", { ustte: AYAR.ustte });
}
function fareyiEtkinlestir() {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(false);
}
function gorunumKokeni() {
  if (!tray || tray.isDestroyed() || !win || win.isDestroyed()) return null;
  try {
    const t = tray.getBounds();
    const w = win.getBounds();
    if (!t.width || !t.height) return null;
    return { x: t.x + t.width / 2 - w.x, y: t.y + t.height / 2 - w.y };
  } catch { return null; }
}
function gorunumGonder(durum) {
  if (win && !win.isDestroyed()) win.webContents.send("gorunum", { durum, koken: gorunumKokeni() });
}
async function ilkCizimiHazirla() {
  try {
    await win.webContents.executeJavaScript(`new Promise((resolve) => {
      let onceki = 0;
      let duzenliBaslangic = 0;
      let bitti = false;
      const son = setTimeout(() => { bitti = true; resolve(false); }, 1200);
      const olc = (simdi) => {
        if (bitti) return;
        if (onceki && simdi - onceki < 50) {
          if (!duzenliBaslangic) duzenliBaslangic = onceki;
          if (simdi - duzenliBaslangic >= 100) {
            clearTimeout(son);
            bitti = true;
            resolve(true);
            return;
          }
        } else duzenliBaslangic = simdi;
        onceki = simdi;
        requestAnimationFrame(olc);
      };
      requestAnimationFrame(olc);
    })`);
  } catch {}
}
async function goster(hazir) {
  if (!win || win.isDestroyed()) return;
  if (MAC) { const k = ilkKonum(); win.setPosition(k.x, k.y); }
  const acilacak = !win.isVisible() || !!gizlemeBekliyor;
  const sayac = ++gizlemeSayaci;
  gizlemeBekliyor = 0;
  fareyiEtkinlestir();
  if (!win.isVisible() && ilkGosterim) {
    ilkGosterim = false;
    try { win.setOpacity(0); } catch {}
    win.showInactive();
    await ilkCizimiHazirla();
    if (!win || win.isDestroyed()) return;
    win.hide();
    await bekle(600);
    if (!win || win.isDestroyed()) return;
    try { win.setOpacity(1); } catch {}
    if (sayac !== gizlemeSayaci) return;
  }
  if (hazir) hazir();
  if (!win.isVisible()) win.show();
  win.focus();
  if (acilacak) gorunumGonder("ac");
}
function hemenGizle(sayac) {
  if (!win || win.isDestroyed() || sayac !== gizlemeBekliyor) return;
  gizlemeBekliyor = 0;
  win.hide();
}
function gizle() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const sayac = ++gizlemeSayaci;
  gizlemeBekliyor = sayac;
  gorunumGonder("kapat");
  setTimeout(() => hemenGizle(sayac), 500);
}
// yalnizAc: a second start of the app must never hide the window, only show it or bring it to the front.
function gosterGizle(tepsiTiklamasi = false, yalnizAc = false) {
  if (!win || win.isDestroyed()) return;
  const blurSuresi = tepsiTiklamasi ? Date.now() - sonOdakKaybi : Infinity;
  const karar = gorunumKarari(win.isVisible(), !!gizlemeBekliyor, win.isFocused(), blurSuresi);
  if (karar === "ac") goster();
  else if (karar === "one-getir" || yalnizAc) {
    win.show();
    win.moveTop();
    win.focus();
  } else gizle();
}
async function yakalaGoster(ses = true) {
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible() || gizlemeBekliyor) await goster();
  else {
    win.show();
    win.moveTop();
    win.focus();
  }
  if (win && !win.isDestroyed()) win.webContents.send("yakala", { ses: !!ses });
}
function yakalaKisayolunuKur() {
  const kisayol = typeof AYAR.kisayol === "string" ? AYAR.kisayol.trim() : "Control+Alt+Space";
  if (!kisayol) return;
  try {
    if (!globalShortcut.register(kisayol, () => { yakalaGoster(true); })) console.error(`Kısayol kaydedilemedi: ${kisayol}`);
  } catch {
    console.error(`Kısayol kaydedilemedi: ${kisayol}`);
  }
}
function ekranaGeriGetir() {
  if (!win || win.isDestroyed()) return;
  if (MAC) { const k = ilkKonum(); win.setPosition(k.x, k.y); camGonder(); return; }
  const b = win.getBounds();
  const konum = ekranaSigdir(b.x, b.y);
  if (konum.x === b.x && konum.y === b.y) { camGonder(); return; }
  fareyiEtkinlestir();
  win.setPosition(konum.x, konum.y);
  AYAR.x = konum.x; AYAR.y = konum.y;
  ayarYaz();
  camGonder();
}
function ustteAyarla(ustte) {
  AYAR.ustte = !!ustte;
  win.setAlwaysOnTop(AYAR.ustte);
  ayarYaz();
  durumGonder();
  tepsiMenu();
}
function bildirimAyarla(acik) {
  AYAR.bildirim = !!acik;
  ayarYaz();
  tepsiMenu();
  if (AYAR.bildirim) bildirimleriDenetle();
}
function acilisAyarla() {
  if (TEST) return;
  const plan = acilisPlani(PLATFORM, process.execPath, path.resolve(KOK), app.getPath("home"));
  if (plan.tur === "login-item") {
    app.setLoginItemSettings({ openAtLogin: AYAR.acilis, path: plan.path, args: plan.args, name: "FC.Takvim" });
    return;
  }
  if (plan.tur !== "launch-agent") return;
  if (!AYAR.acilis) { try { fs.unlinkSync(plan.dosya); } catch (e) { if (e.code !== "ENOENT") throw e; } return; }
  const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const argumanlar = plan.programArguments.map((a) => `    <string>${xml(a)}</string>`).join("\n");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n  <key>Label</key><string>com.fctakvim.widget</string>\n  <key>ProgramArguments</key><array>\n${argumanlar}\n  </array>\n  <key>RunAtLoad</key><true/>\n</dict></plist>\n`;
  fs.mkdirSync(path.dirname(plan.dosya), { recursive: true });
  fs.writeFileSync(plan.dosya, plist, "utf8");
}
const acilisEtiketi = () => MAC ? "Mac açılınca başlat" : "Windows açılınca başlat";

ipcMain.on("pencere", (_e, komut) => {
  if (komut === "gizle" || komut === "kapat") gizle();
  else if (komut === "kapandi") hemenGizle(gizlemeSayaci);
  else if (komut === "ustte") ustteAyarla(!AYAR.ustte);
});

/* The transparent rim around the card lets clicks fall through to whatever is behind it. */
ipcMain.on("fare", (_e, kartta) => {
  if (!win || win.isDestroyed()) return;
  if (kartta) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
});
function kartMenusu() {
  return Menu.buildFromTemplate([
    { label: "Hep üstte dursun", type: "checkbox", checked: AYAR.ustte, click: (m) => ustteAyarla(m.checked) },
    { label: acilisEtiketi(), type: "checkbox", checked: AYAR.acilis, click: (m) => { AYAR.acilis = m.checked; ayarYaz(); acilisAyarla(); } },
    { label: "Bildirimler", type: "checkbox", checked: AYAR.bildirim !== false, click: (m) => bildirimAyarla(m.checked) },
    { type: "separator" },
    { label: "Gizle", click: gizle },
    { label: "Çıkış", click: () => { kapaniyor = true; app.quit(); } },
  ]);
}
ipcMain.on("menu", () => {
  if (win && !win.isDestroyed()) kartMenusu().popup({ window: win });
});

/* ---------- tray ---------- */
function tarihEtiketi(gun) {
  const [y, m, d] = String(gun).split("-").map(Number);
  if (![y, m, d].every(Number.isFinite)) return gun || "";
  const tarih = new Date(y, m - 1, d);
  const hafta = new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(tarih).replace(/\.$/, "");
  const gunAy = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" }).format(tarih).replace(/\.$/, "");
  return `${hafta.charAt(0).toLocaleUpperCase("tr-TR") + hafta.slice(1)} ${gunAy}`;
}
function siradakiVideo() {
  try {
    return V.oku().kayitlar
      .filter((k) => !k.silindi && k.asama !== "yayinda" && k.gun)
      .sort((a, b) => `${a.gun} ${a.saat || ""}`.localeCompare(`${b.gun} ${b.saat || ""}`))[0] || null;
  } catch { return null; }
}
function tepsiYazisiniGuncelle() {
  if (!tray || tray.isDestroyed()) return;
  const k = siradakiVideo();
  tray.setToolTip(k ? `Takvim · Sıradaki: ${k.no || k.baslik}, ${tarihEtiketi(k.gun)}${k.saat ? ` ${k.saat}` : ""}` : "Takvim");
}
function tepsiKur() {
  const kaynak = nativeImage.createFromPath(path.join(KOK, MAC ? "ikonTemplate.png" : "ikon.png"));
  if (MAC) kaynak.setTemplateImage(true);
  const resim = MAC ? kaynak : kaynak.resize({ width: 16, height: 16, quality: "best" });
  tray = new Tray(resim);
  tray.on("click", () => gosterGizle(true));
  if (MAC) tray.on("right-click", () => trayMenusu && tray.popUpContextMenu(trayMenusu));
  tepsiYazisiniGuncelle();
  tepsiMenu();
}
function bildirimGoster(b) {
  if (MAC) new Notification({ title: b.baslik, body: b.metin }).show();
  else tray.displayBalloon({ iconType: "info", title: b.baslik, content: b.metin });
}
function bildirimleriDenetle() {
  if (TEST || AYAR.bildirim === false || !tray || tray.isDestroyed()) return;
  try {
    for (const b of V.bildirimleriAlVeIsaretle(new Date())) {
      bildirimGoster(b);
    }
  } catch {}
}
function anindaBildirimleriDenetle() {
  if (TEST || !tray || tray.isDestroyed()) return;
  try {
    const bildirimler = V.anindaBildirimleriAlVeIsaretle();
    if (AYAR.bildirim === false) return;
    for (const b of bildirimler) bildirimGoster(b);
  } catch {}
}
function tepsiMenu() {
  if (!tray) return;
  trayMenusu = Menu.buildFromTemplate([
    { label: "Göster / gizle", click: gosterGizle },
    { type: "separator" },
    { label: "Hep üstte dursun", type: "checkbox", checked: AYAR.ustte, click: (m) => ustteAyarla(m.checked) },
    { label: acilisEtiketi(), type: "checkbox", checked: AYAR.acilis, click: (m) => { AYAR.acilis = m.checked; ayarYaz(); acilisAyarla(); } },
    { label: "Bildirimler", type: "checkbox", checked: AYAR.bildirim !== false, click: (m) => bildirimAyarla(m.checked) },
    { label: "Köşeye geri getir", click: () => { const k = ilkKonum(); win.setPosition(k.x, k.y); AYAR.x = k.x; AYAR.y = k.y; ayarYaz(); camGonder(); goster(); } },
    { type: "separator" },
    { label: "Çıkış", click: () => { kapaniyor = true; app.quit(); } },
  ]);
  if (!MAC) tray.setContextMenu(trayMenusu);
}

/* ---------- smoke test: real page events against an isolated data file ---------- */
const bekle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const yerelGun = (ek) => {
  const d = new Date();
  d.setDate(d.getDate() + ek);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function dumanTohumla() {
  const imza = Date.now().toString(36).slice(-5);
  const bugun = V.ekle({ no: `D${imza}A`, baslik: "Bugünün duman videosu", gun: yerelGun(0), saat: "17:00", tur: "uzun", asama: "yapim" }, "duman");
  const yarin = V.ekle({ no: `D${imza}B`, baslik: "Yarının duman videosu", gun: yerelGun(1), saat: "11:00", tur: "x", asama: "metin" }, "duman");
  for (let i = 1; i <= 6; i++) V.eksikEkle(bugun.id, `Bekleyen iş ${i}`, { sahip: "ben", son: i === 1 ? yerelGun(0) : "" }, "duman");
  V.eksikEkle(yarin.id, "Yarın onayla", { sahip: "ben" }, "duman");
  V.eksikEkle(yarin.id, "Ajan işi", { sahip: "ajan" }, "duman");
  DUMAN_KAYITLAR = [bugun, yarin];
}
async function dumanJS(kod) {
  return win.webContents.executeJavaScript(`(() => { ${kod} })()`);
}
async function dumanKosul(fn, aciklama, sure = 3500) {
  const son = Date.now() + sure;
  let hata;
  while (Date.now() < son) {
    try { if (await fn()) return; } catch (e) { hata = e; }
    await bekle(50);
  }
  throw hata || new Error(aciklama);
}
const dumanTik = (secici) => dumanJS(`const el = document.querySelector(${JSON.stringify(secici)}); if (!el) throw new Error("Öğe yok: " + ${JSON.stringify(secici)}); el.click(); return true;`);
const dumanGir = (secici, deger) => dumanJS(`const el = document.querySelector(${JSON.stringify(secici)}); if (!el) throw new Error("Alan yok: " + ${JSON.stringify(secici)}); if ("value" in el) el.value = ${JSON.stringify(deger)}; else el.textContent = ${JSON.stringify(deger)}; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); el.blur(); return true;`);
const dumanTus = (key) => dumanJS(`document.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(key)}, bubbles: true })); return true;`);
const dumanKayit = (id) => V.oku().kayitlar.find((k) => k.id === id);
const dumanCanli = (id) => { const k = dumanKayit(id); return k && !k.silindi; };

async function dumanCalistirEski() {
  const rapor = { baslangic: new Date().toISOString(), veri: V.DOSYA, adimlar: [] };
  let yeniId = null;
  const [bir, iki] = DUMAN_KAYITLAR;
  const adim = async (ad, fn) => {
    try {
      await fn();
      // Every step rereads the actual file, including UI-only steps.
      const disk = V.oku();
      if (!Array.isArray(disk.kayitlar)) throw new Error("Diskte kayıt listesi yok");
      rapor.adimlar.push({ ad, tamam: true });
    } catch (e) {
      rapor.adimlar.push({ ad, tamam: false, hata: e.message });
    }
  };

  await adim("Tohum kartlar listede", async () => {
    await dumanKosul(() => dumanJS(`return ${JSON.stringify([bir.id, iki.id])}.every((id) => document.querySelector('.kart[data-id="' + CSS.escape(id) + '"]'));`), "Tohum kartlar görünmedi");
    if (!dumanCanli(bir.id) || !dumanCanli(iki.id)) throw new Error("Tohum kayıtlar diskte yok");
  });
  await adim("Karta tıklayınca ayrıntı açılıyor", async () => {
    await dumanTik(`.kart[data-id="${bir.id}"]`);
    await dumanKosul(() => dumanJS(`return document.querySelector("#sahne.acik")?.querySelector("#detay")?.dataset.id === ${JSON.stringify(bir.id)};`), "Ayrıntı açılmadı");
    if (!dumanCanli(bir.id)) throw new Error("Kayıt diskte yok");
  });
  await adim("Aşama değişiyor", async () => {
    await dumanTik('[data-asama="kurgu"]');
    await dumanKosul(() => dumanKayit(bir.id)?.asama === "kurgu", "Aşama diske yazılmadı");
  });
  await adim("Tür değişiyor", async () => {
    await dumanTik('[data-tur="short"]');
    await dumanKosul(() => dumanKayit(bir.id)?.tur === "short", "Tür diske yazılmadı");
  });
  await adim("Eksik ekleniyor", async () => {
    await dumanGir('[data-yeni="eksik"]', "Duman eksik işi");
    await dumanKosul(() => dumanKayit(bir.id)?.eksikler.some((x) => x.metin === "Duman eksik işi"), "Eksik diske yazılmadı");
  });
  await adim("Eksik işaretleniyor", async () => {
    const i = dumanKayit(bir.id).eksikler.findIndex((x) => x.metin === "Duman eksik işi");
    await dumanTik(`[data-eksik="${i}"]`);
    await dumanKosul(() => dumanKayit(bir.id)?.eksikler.find((x) => x.metin === "Duman eksik işi")?.bitti, "Eksik işaretlenmedi");
  });
  await adim("Eksik siliniyor", async () => {
    const i = dumanKayit(bir.id).eksikler.findIndex((x) => x.metin === "Duman eksik işi");
    await dumanTik(`[data-eksik-sil="${i}"]`);
    await dumanKosul(() => !dumanKayit(bir.id)?.eksikler.some((x) => x.metin === "Duman eksik işi"), "Eksik silinmedi");
  });
  await adim("Not ekleniyor", async () => {
    await dumanGir('[data-yeni="not"]', "Duman notu");
    await dumanKosul(() => dumanKayit(bir.id)?.gunluk.some((x) => x.metin === "Duman notu"), "Not diske yazılmadı");
  });
  await adim("Bağlantı ekleniyor", async () => {
    await dumanGir('[data-yeni="bag"]', "https://example.com/duman");
    await dumanKosul(() => dumanKayit(bir.id)?.baglar.some((x) => x.yol === "https://example.com/duman"), "Bağlantı diske yazılmadı");
  });
  await adim("Takvime dönülüyor", async () => {
    await dumanTik('[data-eylem="geri"]');
    await dumanKosul(() => dumanJS('return !document.querySelector("#sahne.acik");'), "Takvime dönülmedi");
    if (!dumanCanli(bir.id)) throw new Error("Kayıt diskte yok");
  });
  await adim("Gün hapı videoyu açıyor", async () => {
    await dumanTik(`.hap[data-id="${bir.id}"]`);
    await dumanKosul(() => dumanJS(`return document.querySelector("#sahne.acik")?.querySelector("#detay")?.dataset.id === ${JSON.stringify(bir.id)};`), "Gün hapı videoyu açmadı");
    if (!dumanCanli(bir.id)) throw new Error("Kayıt diskte yok");
  });
  await adim("Artı düğmesi yeni video ekliyor", async () => {
    await dumanTik('[data-eylem="geri"]');
    const once = new Set(V.oku().kayitlar.map((k) => k.id));
    await dumanTik('[data-eylem="yeni"]');
    await dumanKosul(() => {
      const k = V.oku().kayitlar.find((x) => !once.has(x.id) && !x.silindi && x.baslik === "Yeni video");
      if (k) yeniId = k.id;
      return !!k;
    }, "Yeni video diske eklenmedi");
  });
  await adim("Yeni video onayla siliniyor", async () => {
    if (!yeniId) throw new Error("Silinecek yeni video yok");
    await dumanTik('[data-eylem="sil-sor"]');
    await dumanKosul(() => dumanJS('return !!document.querySelector(\'[data-eylem="sil-evet"]\');'), "Silme onayı açılmadı");
    await dumanTik('[data-eylem="sil-evet"]');
    await dumanKosul(() => !!dumanKayit(yeniId)?.silindi, "Yeni video yumuşak silinmedi");
  });
  rapor.bitis = new Date().toISOString();
  rapor.tamam = rapor.adimlar.every((x) => x.tamam);
  fs.mkdirSync(path.dirname(path.resolve(DUMAN)), { recursive: true });
  fs.writeFileSync(DUMAN, JSON.stringify(rapor, null, 2) + "\n", "utf8");
  kapaniyor = true;
  app.exit(rapor.tamam ? 0 : 1);
}

async function dumanCalistir() {
  const rapor = { baslangic: new Date().toISOString(), veri: V.DOSYA, adimlar: [] };
  const [bugun, diger] = DUMAN_KAYITLAR;
  let yaziliFikirId = null;
  let sesliFikirId = null;
  const adim = async (ad, fn) => {
    try {
      await fn();
      const disk = V.oku();
      if (!Array.isArray(disk.kayitlar) || !Array.isArray(disk.fikirler)) throw new Error("Diskte veri listeleri yok");
      rapor.adimlar.push({ ad, tamam: true });
    } catch (e) { rapor.adimlar.push({ ad, tamam: false, hata: e.message }); }
  };

  await adim("Bugün yalnız aktif işleri salt okunur gösteriyor", async () => {
    await dumanKosul(() => dumanJS(`const rows=[...document.querySelectorAll("#bugun .is")]; return rows.length===1 && rows[0].textContent.includes("Bekleyen iş 1") && !document.querySelector("#bugun input, #bugun .is-tik");`), "Aktif iş görünümü sözleşmeye uymadı");
    if (dumanKayit(bugun.id)?.eksikler[0]?.bitti) throw new Error("Tohum aktif işi kapalı");
  });
  await adim("Gün sekmesi salt okunur video görünümünü açıyor", async () => {
    await dumanTik(`.gun-sekme[data-g="${diger.gun}"]`);
    await dumanKosul(() => dumanJS(`return document.querySelector("#video")?.dataset.id === ${JSON.stringify(diger.id)};`), "#video açılmadı");
  });
  await adim("Aşama ikonları veriyi değiştirmiyor", async () => {
    const once = fs.readFileSync(V.DOSYA, "utf8");
    await dumanTik('#video [data-asama="kurgu"]');
    await bekle(100);
    if (dumanKayit(diger.id)?.asama !== "metin") throw new Error("Aşama ikonu videoyu değiştirdi");
    if (fs.readFileSync(V.DOSYA, "utf8") !== once) throw new Error("Aşama ikonu veri dosyasını yazdı");
  });
  await adim("Artı yakalama görünümünü açıyor", async () => {
    await dumanTik("#yakala-ac");
    await dumanKosul(() => dumanJS('return document.activeElement?.id === "yakala-metin" && !!document.querySelector("#yakala");'), "Yakalama alanı açılmadı");
  });
  await adim("Enter yazılı fikri kaydediyor", async () => {
    const once = new Set(V.oku().fikirler.map((f) => f.id));
    await dumanGir("#yakala-metin", "Duman yazılı fikri");
    await dumanKosul(() => {
      const fikir = V.oku().fikirler.find((f) => !once.has(f.id) && f.metin === "Duman yazılı fikri" && f.durum === "hazir");
      if (fikir) yaziliFikirId = fikir.id;
      return !!fikir;
    }, "Yazılı fikir diske inmedi");
    await dumanKosul(() => dumanJS('return !!document.querySelector("#bugun");'), "Kaydetme sonrası bugüne dönülmedi");
  });
  await adim("Kaydedilen fikir yakalama listesine geliyor", async () => {
    await dumanTik("#yakala-ac");
    await dumanKosul(() => dumanJS('return [...document.querySelectorAll(".fikir")].some((el) => el.textContent.includes("Duman yazılı fikri"));'), "Fikir satırı görünmedi");
    if (!yaziliFikirId) throw new Error("Yazılı fikir id yok");
  });
  await adim("Escape yakalamayı kaydetmeden iptal ediyor", async () => {
    await dumanJS('const el=document.querySelector("#yakala-metin"); el.value="Kaydedilmemeli"; el.dispatchEvent(new Event("input",{bubbles:true})); return true;');
    await dumanTus("Escape");
    await dumanKosul(() => dumanJS('return !!document.querySelector("#bugun") && !document.querySelector("#yakala");'), "Escape yakalamayı kapatmadı");
    if (V.oku().fikirler.some((f) => f.metin === "Kaydedilmemeli")) throw new Error("İptal edilen fikir kaydedildi");
  });
  await adim("yakala adımı ses olmadan yakalama görünümünü açıyor", async () => {
    win.webContents.send("yakala", { ses: false });
    await dumanKosul(() => dumanJS('return document.activeElement?.id === "yakala-metin" && !!document.querySelector("#yakala");'), "yakala adımı görünümü açmadı");
  });
  await adim("Sahte çeviri fikir metnini dolduruyor", async () => {
    const sahte = process.env.TAKVIM_SAHTE_CEVIRI;
    if (!sahte) throw new Error("Duman ses adımı için TAKVIM_SAHTE_CEVIRI gerekli");
    sesliFikirId = await dumanJS('return api.fikirSes(Uint8Array.from([1,2,3]).buffer,"audio/webm").then((x)=>x.id);');
    await dumanKosul(() => V.oku().fikirler.some((f) => f.id === sesliFikirId && f.durum === "hazir" && f.metin === sahte), "Sahte çeviri fikri tamamlanmadı");
    await dumanKosul(() => dumanJS(`return [...document.querySelectorAll(".fikir")].some((el) => el.textContent.includes(${JSON.stringify(sahte)}));`), "Çevrilen fikir sayfaya gelmedi");
  });

  rapor.bitis = new Date().toISOString();
  rapor.tamam = rapor.adimlar.every((x) => x.tamam);
  fs.mkdirSync(path.dirname(path.resolve(DUMAN)), { recursive: true });
  fs.writeFileSync(DUMAN, JSON.stringify(rapor, null, 2) + "\n", "utf8");
  kapaniyor = true;
  app.exit(rapor.tamam ? 0 : 1);
}

/* ---------- motion film: isolated data only ---------- */
async function acilisOlcumunuKur() {
  await win.webContents.executeJavaScript(`(() => {
    window.__takvimAcilisOlcum = [];
    api.onGorunum((g) => {
      if (g.durum !== "ac") return;
      const baslangic = performance.now();
      const kareler = [];
      const olc = (simdi) => {
        const cam = getComputedStyle(document.querySelector("#cam"));
        const icerik = getComputedStyle(document.querySelector(".ic"));
        kareler.push({
          zamanMs: Math.max(0, Math.round((simdi - baslangic) * 1000) / 1000),
          camOpacity: Number(cam.opacity),
          camTransform: cam.transform,
          icerikOpacity: Number(icerik.opacity)
        });
        if (simdi - baslangic < 900) requestAnimationFrame(olc);
        else window.__takvimAcilisOlcum.push({ baslangic, kareler });
      };
      requestAnimationFrame(olc);
    });
  })()`);
}
function acilisOlcumOzeti(olcum, sira) {
  const kareler = olcum.kareler || [];
  const say = (ms) => kareler.filter((k) => k.zamanMs <= ms).length;
  const ulasma = (alan) => {
    const bas = Math.max(0, kareler.findIndex((k) => k[alan] < 0.999));
    return kareler.slice(bas).find((k) => k[alan] >= 0.999)?.zamanMs ?? null;
  };
  return {
    acilis: sira + 1,
    ilk100ms: say(100), ilk200ms: say(200), ilk300ms: say(300), ilk450ms: say(450),
    kartOpacity1Ms: ulasma("camOpacity"), icerikOpacity1Ms: ulasma("icerikOpacity")
  };
}

async function filmCalistir() {
  const dizin = path.resolve(FILM);
  const baslangic = Date.now();
  const rapor = { baslangic: new Date(baslangic).toISOString(), veri: V.DOSYA, kareler: [], adimlar: [] };
  let hamDosyaSirasi = 0;
  fs.mkdirSync(dizin, { recursive: true });
  const zaman = () => Date.now() - baslangic;
  const adim = (ad) => rapor.adimlar.push({ ad, zamanMs: zaman() });
  let sonKareZamani = -Infinity;
  let kareAboneligi = false;
  let kareKaydiHazir = false;
  const kareKaydiniBaslat = () => {
    if (kareAboneligi) return;
    kareAboneligi = true;
    win.webContents.beginFrameSubscription(false, (resim) => {
      if (!kareKaydiHazir) return;
      const kareZamani = zaman();
      if (kareZamani - sonKareZamani < 30) return;
      sonKareZamani = kareZamani;
      const dosya = `ham-${String(++hamDosyaSirasi).padStart(4, "0")}.png`;
      fs.writeFileSync(path.join(dizin, dosya), resim.toPNG());
      rapor.kareler.push({ dosya, zamanMs: kareZamani });
    });
  };
  try {
    await acilisOlcumunuKur();
    adim("Aç");
    await goster(kareKaydiniBaslat);
    await win.webContents.executeJavaScript("new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    kareKaydiHazir = true;
    adim("Açılışı bekle (700 ms)");
    await bekle(700);

    const filmVideo = V.oku().kayitlar.find((k) => !k.silindi && k.gun && k.gun !== yerelGun(0));
    if (!filmVideo) throw new Error("Film için bugün dışında tarihli video yok");
    adim("Gün sekmesine tıkla");
    await dumanTik(`.gun-sekme[data-g="${filmVideo.gun}"]`);
    adim("Günü bekle (500 ms)");
    await bekle(500);

    adim("Ayrıntıyı aç");
    await dumanTik('#video [data-eylem="ayrinti"]');
    adim("Ayrıntıyı bekle (600 ms)");
    await bekle(600);

    adim("Ayrıntıyı kapat");
    await dumanTus("Escape");
    adim("Video görünümünü bekle (400 ms)");
    await bekle(400);

    adim("Bugüne dön");
    await dumanTus("Escape");
    adim("Bugünü bekle (500 ms)");
    await bekle(500);

    adim("Kapat");
    gizle();
    adim("Kapanışı bekle (500 ms)");
    await bekle(500);

    adim("Yeniden aç");
    await goster();
    adim("Yeniden açılışı bekle (1000 ms)");
    await bekle(1000);
    rapor.tamam = true;
  } catch (e) {
    rapor.tamam = false;
    rapor.hata = e.message;
  } finally {
    if (kareAboneligi) win.webContents.endFrameSubscription();
    const olcumler = await win.webContents.executeJavaScript("window.__takvimAcilisOlcum || []").catch(() => []);
    rapor.acilisOlcum = olcumler.map((olcum, i) => ({ ...olcum, ozet: acilisOlcumOzeti(olcum, i) }));
    rapor.kareler.sort((a, b) => a.zamanMs - b.zamanMs);
    rapor.kareler.forEach((kare, i) => {
      const sirali = `kare-${String(i + 1).padStart(4, "0")}.png`;
      fs.copyFileSync(path.join(dizin, kare.dosya), path.join(dizin, sirali));
      fs.unlinkSync(path.join(dizin, kare.dosya));
      kare.dosya = sirali;
    });
    rapor.bitis = new Date().toISOString();
    rapor.kareSayisi = rapor.kareler.length;
    fs.writeFileSync(path.join(dizin, "film.json"), JSON.stringify(rapor, null, 2) + "\n", "utf8");
    console.log(`Film: ${rapor.kareSayisi} kare, ${rapor.tamam ? "tamam" : "başarısız"}`);
    kapaniyor = true;
    app.exit(rapor.tamam ? 0 : 1);
  }
}

/* ---------- start ---------- */
app.setAppUserModelId("FC.Takvim");

const kilit = TEST ? true : app.requestSingleInstanceLock();
if (!kilit) {
  app.quit();
} else {
  app.on("second-instance", () => { if (win) gosterGizle(false, true); });

  app.whenReady().then(() => {
    if (MAC) app.dock?.hide();
    if (DUMAN) {
      try { dumanTohumla(); }
      catch (e) {
        fs.mkdirSync(path.dirname(path.resolve(DUMAN)), { recursive: true });
        fs.writeFileSync(DUMAN, JSON.stringify({ tamam: false, hata: e.message }, null, 2) + "\n", "utf8");
        app.exit(1);
        return;
      }
    }
    DUVAR = duvarOku();
    if (!TEST) { tepsiKur(); anindaBildirimleriDenetle(); bildirimleriDenetle(); }
    pencereKur();
    acilisAyarla();

    if (!TEST) {
      yakalaKisayolunuKur();
      setInterval(bildirimleriDenetle, 30 * 1000);
    }
    screen.on("display-metrics-changed", ekranaGeriGetir);
    screen.on("display-removed", ekranaGeriGetir);
    screen.on("display-added", ekranaGeriGetir);

    // Another writer (Claude, Codex, a script) changed the file: the page redraws itself.
    fs.watchFile(V.DOSYA, { interval: 1200 }, () => {
      if (win && !win.isDestroyed()) win.webContents.send("veri-degisti");
      tepsiYazisiniGuncelle();
      anindaBildirimleriDenetle();
      bildirimleriDenetle();
    });
    // The desktop picture may change while the app lives.
    if (!MAC) setInterval(() => { const d = duvarOku(); if (d) { DUVAR = d; camGonder(); } }, 10 * 60 * 1000);
  });
}

app.on("window-all-closed", (e) => e.preventDefault());
