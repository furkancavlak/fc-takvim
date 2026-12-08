const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const KOK = path.resolve(__dirname, "..");
const CLI = path.join(KOK, "takvim.js");

function ortam(t, ilk) {
  const dizin = fs.mkdtempSync(path.join(os.tmpdir(), "takvim-cli-"));
  const dosya = path.join(dizin, "takvim.json");
  if (ilk != null) fs.writeFileSync(dosya, ilk, "utf8");
  t.after(() => fs.rmSync(dizin, { recursive: true, force: true }));
  return { dosya };
}
function calistir(dosya, ...arg) {
  return spawnSync(process.execPath, [CLI, ...arg], {
    cwd: KOK,
    env: { ...process.env, TAKVIM_DOSYA: dosya },
    encoding: "utf8",
  });
}
function tamam(dosya, ...arg) {
  const r = calistir(dosya, ...arg);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return r.stdout.trim();
}
function oku(dosya) {
  return JSON.parse(fs.readFileSync(dosya, "utf8").replace(/^\ufeff/, ""));
}

test("CLI tüm kayıt yaşam döngüsünü id ve numarayla yönetir", (t) => {
  const { dosya } = ortam(t);
  const eklenen = JSON.parse(tamam(dosya, "ekle", "--baslik", "CLI videosu", "--gun", "2026-12-14", "--no", "U21", "--kim", "codex", "--json"));
  assert.equal(JSON.parse(tamam(dosya, "goster", eklenen.id, "--json")).no, "U21");
  assert.equal(JSON.parse(tamam(dosya, "goster", "u21", "--json")).id, eklenen.id);

  tamam(dosya, "guncelle", "U21", "--asama", "cekim", "--gun", "2026-12-15", "--saat", "19:00", "--kim", "claude", "--json");
  tamam(dosya, "not", eklenen.id, "Çekim", "tamam", "--kim", "dot", "--json");
  tamam(dosya, "eksik", "U21", "Kapak hazırla", "--sahip", "ben", "--son", "2026-12-14", "--json");
  tamam(dosya, "eksik", "U21", "Açıklama yaz", "--json");
  tamam(dosya, "eksik-duzenle", "U21", "1", "--metin", "Kapak seç", "--son", "2026-12-15T12:00", "--json");
  tamam(dosya, "eksik-bitti", "U21", "1", "--json");
  tamam(dosya, "eksik-bitti", "U21", "açıklama", "--json");
  tamam(dosya, "eksik-ac", "U21", "kapak", "--json");
  tamam(dosya, "eksik-sil", "U21", "2", "--json");
  tamam(dosya, "bag", "U21", "Kaynak", "https://example.com/video", "--json");
  tamam(dosya, "bag-sil", "U21", "1", "--json");

  const k = JSON.parse(tamam(dosya, "goster", "U21", "--json"));
  assert.equal(k.asama, "cekim");
  assert.equal(k.gun, "2026-12-15");
  assert.equal(k.eksikler.length, 1);
  assert.equal(k.eksikler[0].metin, "Kapak seç");
  assert.equal(k.eksikler[0].bitti, false);
  assert.equal(k.eksikler[0].sahip, "ben");
  assert.equal(k.eksikler[0].son, "2026-12-15T12:00");
  assert.equal(k.baglar.length, 0);
  assert.ok(k.gunluk.some((g) => g.metin.includes("Aşama:")));
  assert.ok(k.gunluk.some((g) => g.metin.includes("Tarih:")));
  assert.ok(k.gunluk.some((g) => g.metin === "Çekim tamam"));

  assert.match(tamam(dosya, "sil", eklenen.id, "--kim", "codex"), /Silindi/);
  assert.equal(calistir(dosya, "goster", "U21").status, 1);
  assert.equal(typeof oku(dosya).kayitlar[0].silindi, "number");
});

test("CLI bende yalnız kullanıcı işlerini sıralar ve yayın takiplerini ekler", (t) => {
  const { dosya } = ortam(t);
  tamam(dosya, "ekle", "--baslik", "Takip", "--gun", "2026-12-20", "--no", "U40", "--json");
  tamam(dosya, "eksik", "U40", "Bende", "--sahip", "ben", "--son", "2026-12-19", "--json");
  tamam(dosya, "eksik", "U40", "Ajanda", "--json");
  const bende = JSON.parse(tamam(dosya, "bende", "--json"));
  assert.deepEqual(bende.map((x) => x.metin), ["Bende"]);
  const yayin = JSON.parse(tamam(dosya, "guncelle", "U40", "--asama", "yayinda", "--json"));
  assert.equal(yayin.eksikler.filter((x) => x.sahip === "ben").length, 3);
});

test("CLI şablon ekler, açık işleri adlarıyla uyarır ve isterse kapatır", (t) => {
  const { dosya } = ortam(t);
  const eklenen = JSON.parse(tamam(dosya, "ekle", "--baslik", "Şablonlu video", "--gun", "2026-12-22", "--sablon", "--json"));
  assert.deepEqual(eklenen.eksikler.map((e) => e.metin), ["Çekim", "Kapak ve başlığı seç", "Yükle"]);
  const r = calistir(dosya, "guncelle", eklenen.id, "--asama", "yayinda", "--acik-isleri-kapat", "--json");
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stderr, /UYARI: Açık işler: Çekim, Kapak ve başlığı seç, Yükle/);
  const yayin = JSON.parse(r.stdout);
  assert.ok(yayin.eksikler.filter((e) => e.oto !== "yayinSonrasi").every((e) => e.bitti));
});

test("CLI olay komutu sözleşme çıktısını ve yinelenmezliği korur", (t) => {
  const { dosya } = ortam(t);
  const k = JSON.parse(tamam(dosya, "ekle", "--baslik", "Motor videosu", "--gun", "2026-12-22", "--no", "M1", "--json"));
  const ilk = JSON.parse(tamam(dosya, "olay", k.id, "--anahtar", "final-kontrol", "--kim", "motor", "--asama-en-az", "kurgu", "--ozet", "Kontrol hazır", "--is", "Son kurguyu izle", "--son", "2026-12-21T12:00", "--bag-ad", "Final video", "--bag-hedef", "C:\\final.mp4", "--json"));
  assert.deepEqual(ilk, { islendi: true, asama: "kurgu", eklenenIs: "Son kurguyu izle" });
  const tekrar = calistir(dosya, "olay", "M1", "--anahtar", "final-kontrol", "--kim", "motor");
  assert.equal(tekrar.status, 0);
  assert.equal(tekrar.stdout.trim(), "olay zaten işlenmiş");
  const kayit = JSON.parse(tamam(dosya, "goster", "M1", "--json"));
  assert.equal(kayit.olaylar.length, 1);
  assert.equal(kayit.eksikler[0].aninda, true);
  assert.deepEqual(kayit.baglar, [{ ad: "Final video", yol: "C:\\final.mp4" }]);
});

test("CLI olay gerekli anahtar, bilinen video ve yayın sınırını doğrular", (t) => {
  const { dosya } = ortam(t);
  tamam(dosya, "ekle", "--baslik", "Sınır", "--gun", "2026-12-22", "--no", "M2", "--json");
  for (const arg of [
    ["olay", "M2"],
    ["olay", "yok", "--anahtar", "x"],
    ["olay", "M2", "--anahtar", "x", "--asama-en-az", "yayinda"],
    ["olay", "M2", "--anahtar", "x", "--bag-ad", "Eksik"],
  ]) {
    const r = calistir(dosya, ...arg);
    assert.equal(r.status, 1, arg.join(" "));
    assert.match(r.stderr, /^HATA:/);
  }
});

test("CLI doğrulama hatalarında başarısız olur", (t) => {
  const { dosya } = ortam(t);
  for (const arg of [
    ["ekle", "--gun", "2026-12-14"],
    ["ekle", "--baslik", "A"],
    ["ekle", "--baslik", "A", "--gun", "2026-02-30"],
    ["ekle", "--baslik", "A", "--gun", "2026-12-14", "--tur", "film"],
    ["ekle", "--baslik", "A", "--gun", "2026-12-14", "--asama", "bitti"],
    ["ekle", "--baslik", "A", "--gun", "2026-12-14", "--saat", "29:00"],
  ]) {
    const r = calistir(dosya, ...arg);
    assert.equal(r.status, 1, `${arg.join(" ")} beklenmedik biçimde geçti`);
    assert.match(r.stderr, /^HATA:/);
  }
});

test("CLI BOM dosyasını okur; bozuk dosyayı ezmez", (t) => {
  const bom = "\ufeff" + JSON.stringify({ surum: 1, kayitlar: [{ id: "b1", no: "B1", baslik: "BOM", tur: "uzun", gun: "2026-12-16", saat: "", asama: "fikir", ozet: "", eksikler: [], gunluk: [], baglar: [] }] });
  const { dosya } = ortam(t, bom);
  assert.equal(JSON.parse(tamam(dosya, "goster", "B1", "--json")).baslik, "BOM");

  const bozuk = '{"surum":1,"kayitlar":[';
  fs.writeFileSync(dosya, bozuk, "utf8");
  const r = calistir(dosya, "ekle", "--baslik", "Ezme", "--gun", "2026-12-17");
  assert.equal(r.status, 1);
  assert.equal(fs.readFileSync(dosya, "utf8"), bozuk);
});

test("eşzamanlı CLI yazarları kayıt kaybetmez", async (t) => {
  const { dosya } = ortam(t);
  const calisanlar = Array.from({ length: 8 }, (_, i) => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [CLI, "ekle", "--baslik", `Video ${i}`, "--gun", "2026-12-18", "--no", `E${i}`, "--json"], {
      cwd: KOK,
      env: { ...process.env, TAKVIM_DOSYA: dosya },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let hata = "";
    p.stderr.on("data", (b) => { hata += b; });
    p.on("error", reject);
    p.on("close", (kod) => kod === 0 ? resolve() : reject(new Error(hata || `Çıkış kodu ${kod}`)));
  }));
  await Promise.all(calisanlar);
  const l = oku(dosya).kayitlar;
  assert.equal(l.length, 8);
  assert.deepEqual(new Set(l.map((k) => k.no)), new Set(Array.from({ length: 8 }, (_, i) => `E${i}`)));
});

test("CLI fikir kutusunu en yeniden listeler ve fikir-al atomik çıkarır", (t) => {
  const { dosya } = ortam(t);
  tamam(dosya, "fikir", "İlk", "fikir", "--kim", "codex");
  tamam(dosya, "fikir", "İkinci fikir", "--kim", "claude");
  const fikirler = JSON.parse(tamam(dosya, "fikirler", "--json"));
  assert.deepEqual(fikirler.map((f) => f.metin), ["İkinci fikir", "İlk fikir"]);
  assert.equal(tamam(dosya, "fikir-al", fikirler[1].id), "İlk fikir");
  assert.deepEqual(JSON.parse(tamam(dosya, "fikirler", "--json")).map((f) => f.metin), ["İkinci fikir"]);
  const once = fs.readFileSync(dosya, "utf8");
  assert.equal(calistir(dosya, "fikir-al", "olmayan").status, 1);
  assert.equal(fs.readFileSync(dosya, "utf8"), once);
});

test("CLI bende --aktif yalnız yarın sonuna kadarki gerçek kullanıcı işlerini verir", (t) => {
  const { dosya } = ortam(t);
  const gun = (ek) => {
    const d = new Date();
    d.setDate(d.getDate() + ek);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  tamam(dosya, "ekle", "--baslik", "Aktif işler", "--gun", gun(5), "--no", "A1", "--json");
  tamam(dosya, "eksik", "A1", "Gecikmiş", "--sahip", "ben", "--son", gun(-1), "--json");
  tamam(dosya, "eksik", "A1", "Yarın", "--sahip", "ben", "--son", `${gun(1)}T23:59`, "--json");
  tamam(dosya, "eksik", "A1", "Sonra", "--sahip", "ben", "--son", gun(2), "--json");
  tamam(dosya, "eksik", "A1", "Tarihsiz", "--sahip", "ben", "--json");
  tamam(dosya, "eksik", "A1", "Ajan", "--sahip", "ajan", "--son", gun(0), "--json");
  const aktif = JSON.parse(tamam(dosya, "bende", "--aktif", "--json"));
  assert.deepEqual(aktif.map((e) => e.metin), ["Gecikmiş", "Yarın"]);
});

test("ornek-yukle boş takvime bugünden başlayan dört kurmaca video ekler", (t) => {
  const { dosya } = ortam(t);
  assert.match(tamam(dosya, "ornek-yukle", "--kim", "ajan"), /4 örnek video/);
  const veri = oku(dosya);
  assert.equal(veri.kayitlar.length, 4);
  assert.equal(veri.kayitlar[0].gun, new Date().toLocaleDateString("sv-SE"));
  assert.deepEqual(veri.kayitlar.map((k) => k.no), ["O1", "O2", "O3", "O4"]);
  assert.equal(calistir(dosya, "ornek-yukle").status, 1);
  assert.equal(oku(dosya).kayitlar.length, 4);
});
