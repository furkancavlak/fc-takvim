const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const kok = path.resolve(__dirname, "..");
const main = fs.readFileSync(path.join(kok, "main.js"), "utf8");
const preload = fs.readFileSync(path.join(kok, "preload.js"), "utf8");
const cevir = fs.readFileSync(path.join(kok, "cevir.py"), "utf8");
const sayfa = fs.readFileSync(path.join(kok, "index.html"), "utf8");

function safFonksiyon(ad) {
  const eslesme = main.match(new RegExp(`function ${ad}\\([^]*?\\n\\}`));
  assert.ok(eslesme, `${ad} main.js içinde bulunamadı`);
  return Function(`${eslesme[0]}; return ${ad};`)();
}

test("pencere sabit 760 piksel kart yüksekliğindedir ve küçük görünüm yoktur", () => {
  assert.match(main, /const BOY = 760 \+ KENAR \* 2/);
  assert.match(main, /minWidth: GEN, maxWidth: GEN, minHeight: BOY, maxHeight: BOY/);
  assert.doesNotMatch(main, /kucukAyarla|komut === "kucuk"|komut === "buyut"/);
});

test("kart menüsü preload ve ana süreç arasında bağlıdır", () => {
  assert.match(preload, /menu: \(\) => ipcRenderer\.send\("menu"\)/);
  assert.match(main, /ipcMain\.on\("menu"/);
  for (const etiket of ["Hep üstte dursun", "Windows açılınca başlat", "Bildirimler", "Gizle", "Çıkış"]) assert.match(main, new RegExp(etiket));
});

test("bildirim denetimi bütün test anahtarlarında kapalıdır", () => {
  assert.match(main, /const TEST = !!\(KARE \|\| DUMAN \|\| FILM\)/);
  assert.match(main, /if \(TEST \|\| AYAR\.bildirim === false/);
});

test("sayfa yeni videoya şablon eklemez ve açık işli yayını soru olarak döndürür", () => {
  assert.match(main, /ekle: \(a\) => V\.ekle\(a, yazan\(\)\)/);
  assert.doesNotMatch(main, /V\.ekle\(a, yazan\(\), AYAR\.yeniVideoIsleri\)/);
  assert.match(main, /guncelle: \(id, a, secenek = \{\}\)/);
  assert.match(main, /return \{ tamam: false, soru: "acik-isler", sayi: kayit\.sayi \}/);
});

test("olay işi anlık tepsi bildirimine bağlı ve testlerde kapalıdır", () => {
  assert.match(main, /function anindaBildirimleriDenetle\(\) \{\s*if \(TEST/);
  assert.match(main, /V\.anindaBildirimleriAlVeIsaretle\(\)/);
  assert.match(main, /anindaBildirimleriDenetle\(\);\s*bildirimleriDenetle\(\);/);
});

test("görünürlük kararı pencereyi tek eylemde açar, öne getirir ya da kapatır", () => {
  const karar = safFonksiyon("gorunumKarari");
  assert.equal(karar(false, false, false, Infinity), "ac");
  assert.equal(karar(true, true, true, 0), "ac");
  assert.equal(karar(true, false, true, Infinity), "kapat");
  assert.equal(karar(true, false, false, 0), "kapat");
  assert.equal(karar(true, false, false, 399), "kapat");
  assert.equal(karar(true, false, false, 400), "one-getir");
  assert.equal(karar(true, false, false, Infinity), "one-getir");
});

test("tepsi son blur süresini kullanır; kısayol ve ikinci başlangıç ortak karar akışındadır", () => {
  assert.match(main, /module\.exports\.gorunumKarari = gorunumKarari/);
  assert.match(main, /tray\.on\("click", \(\) => gosterGizle\(true\)\)/);
  assert.match(main, /kisayol: "Control\+Alt\+Space"/);
  assert.match(main, /globalShortcut\.register\(kisayol, \(\) => \{ yakalaGoster\(true\); \}\)/);
  // A second start never hides the window: it goes through the same decision but with yalnizAc = true.
  assert.match(main, /app\.on\("second-instance", \(\) => \{ if \(win\) gosterGizle\(false, true\); \}\)/);
  assert.match(main, /karar === "one-getir" \|\| yalnizAc/);
  assert.match(main, /win\.show\(\);\s*win\.moveTop\(\);\s*win\.focus\(\)/);
});

test("kare adımları tıklama, bekleme, yazı, tuş ve ara görüntü sözleşmesini uygular", () => {
  assert.match(main, /const ADIM = bayrak\("adim"\)/);
  assert.match(main, /\(DUMAN \|\| FILM \|\| ADIM\) && !process\.env\.TAKVIM_DOSYA/);
  assert.match(main, /ADIM\.split\(";"\)/);
  assert.match(main, /await dumanTik\(adim\)/);
  assert.match(main, /webContents\.insertText\(adim\.slice\(4\)\)/);
  assert.match(main, /sendInputEvent\(\{ type: "keyDown", keyCode: tus \}\)/);
  assert.match(main, /String\(i \+ 1\)\.padStart\(2, "0"\)/);
  assert.match(main, /await bekle\(450\)/);
  assert.match(main, /adim === "yakala"/);
  assert.match(main, /send\("yakala", \{ ses: false \}\)/);
});

test("fikir, ses çevirisi, yakalama köprüsü ve medya izni bağlıdır", () => {
  assert.match(preload, /fikir: \(metin\) => ipcRenderer\.invoke\("fikir", metin\)/);
  assert.match(preload, /fikirSes: \(arrayBuffer, mime\) => ipcRenderer\.invoke\("fikir-ses", arrayBuffer, mime\)/);
  assert.match(preload, /onYakala: \(cb\) => ipcRenderer\.on\("yakala"/);
  assert.match(main, /ipcMain\.handle\("fikir"/);
  assert.match(main, /ipcMain\.handle\("fikir-ses"/);
  assert.match(main, /app\.getPath\("userData"\), "ses"/);
  assert.match(main, /TAKVIM_SAHTE_CEVIRI/);
  assert.match(main, /PYTHON_MANAGER_USE_VENV: "0"/);
  assert.match(main, /setTimeout\([^]*120000\)/);
  assert.match(main, /setPermissionRequestHandler/);
  assert.match(main, /izin === "media" && kendiMedyaIstegi/);
  assert.match(main, /komut === "gizle" \|\| komut === "kapat"/);
  assert.match(cevir, /local_files_only=True/);
  assert.match(cevir, /language="tr"/);
  assert.match(cevir, /vad_filter=True/);
  assert.match(cevir, /condition_on_previous_text=False/);
  assert.match(cevir, /duration_after_vad/);
  assert.match(cevir, /"cuda", "float16"/);
  assert.match(cevir, /"cpu", "int8"/);
});

test("duman salt okunur tur 11 sayfasını ve fikir yakalamayı sürer", () => {
  assert.match(main, /Bugün yalnız aktif işleri salt okunur gösteriyor/);
  assert.match(main, /#bugun \.is/);
  assert.match(main, /Aşama ikonları veriyi değiştirmiyor/);
  assert.match(main, /dumanTik\("#yakala-ac"\)/);
  assert.match(main, /dumanGir\("#yakala-metin", "Duman yazılı fikri"\)/);
  assert.match(main, /win\.webContents\.send\("yakala", \{ ses: false \}\)/);
  assert.match(main, /TAKVIM_SAHTE_CEVIRI/);
});

test("macOS platform kararları Windows üzerinde saf girdilerle çalışır", () => {
  const python = safFonksiyon("pythonKomutu");
  const konum = safFonksiyon("macPencereKonumu");
  assert.equal(python("win32", ""), "py -3");
  assert.equal(python("darwin", ""), "python3");
  assert.equal(python("darwin", "/opt/python özel"), "/opt/python özel");
  assert.deepEqual(konum(
    { x: 900, y: 0, width: 20, height: 24 },
    { width: 444, height: 812 },
    { x: 0, y: 24, width: 1000, height: 900 },
  ), { x: 556, y: 24 });
  assert.deepEqual(konum(
    { x: 2, y: 0, width: 18, height: 24 },
    { width: 444, height: 812 },
    { x: 0, y: 24, width: 1000, height: 900 },
  ), { x: 0, y: 24 });
  const bolum = main.match(/function pythonKomutu[^]*?module\.exports\.pythonKomutu/)[0].replace(/module\.exports\.pythonKomutu$/, "");
  const plan = Function(`${bolum}; return acilisPlani;`)();
  assert.deepEqual(plan("win32", "electron.exe", "C:/takvim", "C:/ev"), {
    tur: "login-item", path: "electron.exe", args: ["C:/takvim"],
  });
  assert.deepEqual(plan("darwin", "/Applications/Electron", "/Users/a/takvim", "/Users/a/"), {
    tur: "launch-agent",
    dosya: "/Users/a/Library/LaunchAgents/com.fctakvim.widget.plist",
    programArguments: ["/Applications/Electron", "/Users/a/takvim"],
  });
});

test("macOS menü çubuğu, saydam sahne, bildirim ve mikrofon dalları bağlıdır", () => {
  assert.match(main, /ikonTemplate\.png/);
  assert.match(main, /setTemplateImage\(true\)/);
  assert.match(main, /app\.dock\?\.hide\(\)/);
  assert.match(main, /transparent: true/);
  assert.doesNotMatch(main, /vibrancy:/);
  assert.match(main, /setVisibleOnAllWorkspaces\(true, \{ visibleOnFullScreen: true \}\)/);
  assert.match(main, /tray\.popUpContextMenu\(trayMenusu\)/);
  assert.match(main, /setAppUserModelId\("FC\.Takvim"\)/);
  assert.match(main, /name: "FC\.Takvim"/);
  assert.match(sayfa, /html\.mac #duvar \{ background: rgba\(28,28,30,\.94\); filter: none; \}/);
  assert.match(sayfa, /html\.mac \.ton \{ background: transparent; \}/);
  assert.match(main, /askForMediaAccess\("microphone"\)/);
  assert.match(main, /new Notification\(\{ title: b\.baslik, body: b\.metin \}\)\.show\(\)/);
  assert.match(main, /com\.fctakvim\.widget\.plist/);
  assert.match(cevir, /sys\.platform == "darwin"/);
});
