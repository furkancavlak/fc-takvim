const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

function ortam(t, ilk) {
  const dizin = fs.mkdtempSync(path.join(os.tmpdir(), "takvim-veri-"));
  const dosya = path.join(dizin, "takvim.json");
  if (ilk != null) fs.writeFileSync(dosya, ilk, "utf8");
  process.env.TAKVIM_DOSYA = dosya;
  delete require.cache[require.resolve("../veri")];
  const V = require("../veri");
  t.after(() => {
    delete process.env.TAKVIM_DOSYA;
    delete require.cache[require.resolve("../veri")];
    fs.rmSync(dizin, { recursive: true, force: true });
  });
  return { V, dosya };
}

test("ekleme, aşama ve tarih güncellemesi gidişata yazılır", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "U15", baslik: "Deneme", tur: "uzun", gun: "2026-12-07", saat: "17:00" }, "codex");
  const g = V.guncelle(k.id, { asama: "kurgu", gun: "2026-12-08", saat: "18:30" }, "claude");
  assert.equal(g.asama, "kurgu");
  assert.match(g.gunluk.at(-2).metin, /Aşama: Fikir → Kurgu/);
  assert.match(g.gunluk.at(-1).metin, /Tarih: 07\.12 17:00 → 08\.12 18:30/);
  assert.equal(V.bul(V.oku(), k.id).id, k.id);
  assert.equal(V.bul(V.oku(), "u15").id, k.id);
});

test("not, eksik ve bağlantı işlemleri çalışır", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "K3", baslik: "Kısa", gun: "2026-12-09" }, "codex");
  V.notEkle(k.id, "Kurgu başladı", "codex");
  V.eksikEkle(k.id, "Kapak hazırla", "codex");
  V.eksikEkle(k.id, "Altyazı düzelt", "codex");
  V.eksikIsaretle(k.id, 1, true, "codex");
  assert.equal(V.bul(V.oku(), k.id).eksikler[0].bitti, true);
  V.eksikIsaretle(k.id, "altyazı", true, "codex");
  V.eksikSil(k.id, "kapak", "codex");
  assert.deepEqual(V.bul(V.oku(), k.id).eksikler, [{ metin: "Altyazı düzelt", bitti: true, sahip: "ajan", son: "", kim: "codex", bittiZaman: V.bul(V.oku(), k.id).eksikler[0].bittiZaman }]);
  V.bagEkle(k.id, "Klasör", "C:\\video", "codex");
  assert.equal(V.bul(V.oku(), k.id).baglar.length, 1);
  V.bagSil(k.id, 0, "codex");
  assert.equal(V.bul(V.oku(), k.id).baglar.length, 0);
  assert.ok(V.bul(V.oku(), k.id).gunluk.some((g) => g.metin === "Kurgu başladı"));
});

test("silme yumuşaktır ve silinen kayıt bulunmaz", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "X1", baslik: "Silinecek", gun: "2026-12-10" }, "codex");
  V.sil("X1", "codex");
  const ham = V.oku().kayitlar.find((x) => x.id === k.id);
  assert.equal(typeof ham.silindi, "number");
  assert.equal(V.bul(V.oku(), k.id), null);
  assert.equal(V.bul(V.oku(), "X1"), null);
});

test("geçersiz tür, aşama, gün, saat ve boş alanlar reddedilir", (t) => {
  const { V } = ortam(t);
  assert.throws(() => V.ekle({ baslik: "A", gun: "2026-02-30" }), /Gün/);
  assert.throws(() => V.ekle({ baslik: "A", tur: "film" }), /Tür/);
  assert.throws(() => V.ekle({ baslik: "A", asama: "bitti" }), /Aşama/);
  assert.throws(() => V.ekle({ baslik: "A", saat: "24:10" }), /Saat/);
  const k = V.ekle({ baslik: "A", gun: "2026-12-11" });
  assert.throws(() => V.notEkle(k.id, "  "), /boş/);
  assert.throws(() => V.eksikEkle(k.id, ""), /boş/);
  assert.throws(() => V.eksikEkle(k.id, "İş", { sahip: "kullanici" }), /Sahip/);
  assert.throws(() => V.eksikEkle(k.id, "İş", { son: "2026-02-30" }), /Son tarih/);
  assert.throws(() => V.bagEkle(k.id, "Yok", ""), /boş/);
  assert.throws(() => V.eksikIsaretle(k.id, "", true), /sıra ya da metin/);
  assert.throws(() => V.bagSil(k.id, 3), /bulunamadı/);
});

test("eksik alanları, düzenleme ve tik günlüğü çalışır", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "U30", baslik: "Alanlar", gun: "2026-12-20" }, "codex");
  V.eksikEkle(k.id, "Çekim", { sahip: "ben", son: "2026-12-19T12:30" }, "claude");
  V.eksikDuzenle(k.id, 1, { metin: "Çekimi onayla", son: "2026-12-20", sahip: "ajan" }, "codex");
  let e = V.bul(V.oku(), k.id).eksikler[0];
  assert.deepEqual({ metin: e.metin, sahip: e.sahip, son: e.son, kim: e.kim }, { metin: "Çekimi onayla", sahip: "ajan", son: "2026-12-20", kim: "claude" });
  V.eksikIsaretle(k.id, 1, true, "codex");
  let son = V.bul(V.oku(), k.id);
  assert.equal(typeof son.eksikler[0].bittiZaman, "number");
  assert.match(son.gunluk.at(-1).metin, /tamamlandı/);
  V.eksikIsaretle(k.id, 1, false, "codex");
  son = V.bul(V.oku(), k.id);
  assert.equal(son.eksikler[0].bittiZaman, undefined);
  assert.match(son.gunluk.at(-1).metin, /yeniden açıldı/);
});

test("yayına geçiş takip işlerini bir kez ekler", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "U31", baslik: "Yayın", gun: "2026-12-20" }, "codex");
  V.guncelle(k.id, { asama: "yayinda" }, "codex");
  V.guncelle(k.id, { asama: "paket" }, "codex");
  V.guncelle(k.id, { asama: "yayinda" }, "codex");
  const takip = V.bul(V.oku(), k.id).eksikler;
  assert.equal(takip.length, 2);
  assert.deepEqual(takip.map((e) => [e.sahip, e.son]), [["ben", "2026-12-21"], ["ben", "2026-12-27"]]);
});

test("bende işleri aciliyet sırasına dizer", (t) => {
  const { V } = ortam(t);
  const a = V.ekle({ no: "A", baslik: "A", gun: "2026-12-30" }, "test");
  const b = V.ekle({ no: "B", baslik: "B", gun: "2026-12-10", asama: "yayinda" }, "test");
  V.eksikEkle(a.id, "Tarihsiz", { sahip: "ben" }, "test");
  V.eksikEkle(a.id, "Bugün", { sahip: "ben", son: "2026-12-20" }, "test");
  V.eksikEkle(b.id, "Gecikmiş", { sahip: "ben", son: "2026-12-19" }, "test");
  V.eksikEkle(a.id, "Ajan", { sahip: "ajan", son: "2026-12-18" }, "test");
  assert.deepEqual(V.bende(V.oku(), new Date(2026, 11, 20, 9)).map((x) => x.metin), ["Gecikmiş", "Bugün", "Tarihsiz"]);
});

test("bildirimler süresinde ve yalnız bir kez işaretlenir", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "N1", baslik: "Bildirim", gun: "2026-12-20" }, "test");
  V.eksikEkle(k.id, "Saatli", { sahip: "ben", son: "2026-12-20T09:30" }, "test");
  assert.equal(V.bildirimleriAlVeIsaretle(new Date(2026, 11, 20, 9, 29)).length, 0);
  assert.equal(V.bildirimleriAlVeIsaretle(new Date(2026, 11, 20, 10, 0)).length, 2);
  assert.equal(V.bildirimleriAlVeIsaretle(new Date(2026, 11, 20, 11, 0)).length, 0);
});

test("canlı video numarası büyük küçük harf ayırmadan benzersizdir", (t) => {
  const { V } = ortam(t);
  const a = V.ekle({ no: "U50", baslik: "Bir", gun: "2026-12-20" }, "test");
  const b = V.ekle({ no: "U51", baslik: "İki", gun: "2026-12-21" }, "test");
  assert.throws(() => V.ekle({ no: "u50", baslik: "Kopya", gun: "2026-12-22" }, "test"), /zaten kullanılıyor/);
  assert.throws(() => V.guncelle(b.id, { no: "u50" }, "test"), /zaten kullanılıyor/);
  V.sil(a.id, "test");
  assert.doesNotThrow(() => V.guncelle(b.id, { no: "u50" }, "test"));
});

test("numarasız video başlığından okunur ve benzersiz kimlik alır", (t) => {
  const { V } = ortam(t);
  const a = V.ekle({ baslik: "ŞİMDİ Çekim: Özel Ürün!", gun: "2026-12-20" }, "test");
  const b = V.ekle({ baslik: "ŞİMDİ Çekim: Özel Ürün!", gun: "2026-12-21" }, "test");
  assert.equal(a.id, "simdi-cekim-ozel-urun");
  assert.equal(b.id, "simdi-cekim-ozel-urun-2");
  assert.ok(b.id.length <= 24);
});

test("otomatik takipler türe göre eklenir, yayından çıkınca açık olanlar yenilenir", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "S1", baslik: "Short", tur: "short", gun: "2026-12-20" }, "test");
  V.guncelle(k.id, { asama: "yayinda" }, "test", V.YAYIN_SONRASI, { acikIsler: "birak" });
  let x = V.bul(V.oku(), k.id);
  assert.deepEqual(x.eksikler.map((e) => e.metin), ["24. saat rakamlarına bak"]);
  assert.equal(x.eksikler[0].oto, "yayinSonrasi");
  V.guncelle(k.id, { asama: "paket" }, "test");
  assert.equal(V.bul(V.oku(), k.id).eksikler.length, 0);
  V.guncelle(k.id, { tur: "uzun", asama: "yayinda" }, "test", V.YAYIN_SONRASI, { acikIsler: "birak" });
  assert.equal(V.bul(V.oku(), k.id).eksikler.filter((e) => e.oto === "yayinSonrasi").length, 2);
});

test("açık hazırlık işleri uygulama yayınını durdurur veya topluca kapatır", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "U52", baslik: "Hazırlık", gun: "2026-12-20" }, "test");
  V.eksikEkle(k.id, "Çekim", { sahip: "ben" }, "test");
  V.eksikEkle(k.id, "Kurgu", { sahip: "ajan" }, "test");
  const soru = V.guncelle(k.id, { asama: "yayinda" }, "test");
  assert.deepEqual({ tamam: soru.tamam, soru: soru.soru, sayi: soru.sayi }, { tamam: false, soru: "acik-isler", sayi: 2 });
  assert.equal(V.bul(V.oku(), k.id).asama, "fikir");
  V.guncelle(k.id, { asama: "yayinda" }, "test", V.YAYIN_SONRASI, { acikIsler: "kapat" });
  const sonuc = V.bul(V.oku(), k.id);
  assert.equal(sonuc.asama, "yayinda");
  assert.ok(sonuc.eksikler.filter((e) => e.oto !== "yayinSonrasi").every((e) => e.bitti && e.bittiZaman));
  assert.equal(sonuc.gunluk.filter((g) => g.metin === "2 açık iş kapatıldı").length, 1);
});

test("yeni video şablonu kullanıcı işleri olarak eklenir", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ baslik: "Şablon", gun: "2026-12-20" }, "codex", V.YENI_VIDEO_ISLERI);
  assert.deepEqual(k.eksikler.map((e) => [e.metin, e.sahip, e.kim]), [
    ["Çekim", "ben", "codex"], ["Kapak ve başlığı seç", "ben", "codex"], ["Yükle", "ben", "codex"],
  ]);
});

test("olay anahtarı video başına bir kez işlenir ve tekrar dosyayı değiştirmez", (t) => {
  const { V, dosya } = ortam(t);
  const k = V.ekle({ no: "O1", baslik: "Olay", gun: "2026-12-20" }, "test");
  const ilk = V.olay(k.id, { anahtar: "plan-gecti", not: "Plan geçti" }, "motor");
  assert.equal(ilk.islendi, true);
  const once = fs.readFileSync(dosya, "utf8");
  const tekrar = V.olay(k.id, { anahtar: "plan-gecti", not: "Yazılmamalı" }, "motor");
  assert.deepEqual(tekrar, { islendi: false, asama: "fikir", eklenenIs: null });
  assert.equal(fs.readFileSync(dosya, "utf8"), once);
  assert.deepEqual(V.bul(V.oku(), k.id).olaylar.map((o) => [o.anahtar, o.kim]), [["plan-gecti", "motor"]]);
});

test("olay bilinmeyen videoda ve geçersiz yayında aşamasında atomik hata verir", (t) => {
  const { V, dosya } = ortam(t);
  const k = V.ekle({ no: "O2", baslik: "Atomik", gun: "2026-12-20" }, "test");
  const once = fs.readFileSync(dosya, "utf8");
  assert.throws(() => V.olay("yok", { anahtar: "x" }, "motor"), /Kayıt yok/);
  assert.equal(fs.readFileSync(dosya, "utf8"), once);
  assert.throws(() => V.olay(k.id, { anahtar: "x", asamaEnAz: "yayinda", is: "Eklenmemeli" }, "motor"), /yayinda/);
  assert.equal(fs.readFileSync(dosya, "utf8"), once);
});

test("olay aşamayı yalnız ileri taşır ve yeni durumu geriye yazmaz", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "O3", baslik: "Aşama", gun: "2026-12-20", asama: "metin", ozet: "Yeni durum" }, "test");
  V.olay(k.id, { anahtar: "eski", asamaEnAz: "yapim", ozet: "Eski durum" }, "motor");
  let sonuc = V.bul(V.oku(), k.id);
  assert.equal(sonuc.asama, "metin");
  assert.equal(sonuc.ozet, "Yeni durum");
  V.olay(k.id, { anahtar: "ileri", asamaEnAz: "kurgu", ozet: "Kurgu hazır" }, "motor");
  sonuc = V.bul(V.oku(), k.id);
  assert.equal(sonuc.asama, "kurgu");
  assert.equal(sonuc.ozet, "Kurgu hazır");
  assert.match(sonuc.gunluk.at(-1).metin, /Aşama: Metin → Kurgu/);
  V.olay(k.id, { anahtar: "notlu", asamaEnAz: "paket", not: "Özel not" }, "motor");
  sonuc = V.bul(V.oku(), k.id);
  assert.equal(sonuc.gunluk.at(-1).metin, "Özel not");
  assert.equal(sonuc.gunluk.some((g) => /Kurgu → Paket/.test(g.metin)), false);
});

test("olay kullanıcı işini tekilleştirir, son tarihini sınırlar ve anında bildirir", (t) => {
  const { V } = ortam(t);
  const d = new Date();
  const bugun = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const k = V.ekle({ no: "O4", baslik: "İş", gun: bugun }, "test");
  const sonuc = V.olay(k.id, { anahtar: "is-1", is: "  Son kurguyu izle  " }, "motor");
  assert.equal(sonuc.eklenenIs, "Son kurguyu izle");
  V.olay(k.id, { anahtar: "is-2", is: "son KURGUYU izle", son: "2027-01-01" }, "motor");
  const kayit = V.bul(V.oku(), k.id);
  assert.equal(kayit.eksikler.length, 1);
  assert.deepEqual({ sahip: kayit.eksikler[0].sahip, son: kayit.eksikler[0].son, aninda: kayit.eksikler[0].aninda }, { sahip: "ben", son: bugun, aninda: true });
  assert.equal(V.anindaBildirimleriAlVeIsaretle().length, 1);
  assert.equal(V.anindaBildirimleriAlVeIsaretle().length, 0);
});

test("olay işi tam metinle bitirir ve bağlantıyı etikete göre değiştirir", (t) => {
  const { V } = ortam(t);
  const k = V.ekle({ no: "O5", baslik: "Tamamla", gun: "2026-12-20" }, "test");
  V.eksikEkle(k.id, "Kesilmiş sesi dinle", { sahip: "ben" }, "motor");
  V.olay(k.id, { anahtar: "ilk", isBitti: " kesilmiş SESİ dinle ", bagAd: "Final video", bagHedef: "C:\\ilk.mp4" }, "motor");
  V.olay(k.id, { anahtar: "ikinci", isBitti: "olmayan", bagAd: "final VIDEO", bagHedef: "C:\\son.mp4" }, "motor");
  const sonuc = V.bul(V.oku(), k.id);
  assert.equal(sonuc.eksikler[0].bitti, true);
  assert.equal(typeof sonuc.eksikler[0].bittiZaman, "number");
  assert.match(sonuc.gunluk.find((g) => /tamamlandı/.test(g.metin)).metin, /Kesilmiş sesi dinle/);
  assert.deepEqual(sonuc.baglar, [{ ad: "final VIDEO", yol: "C:\\son.mp4" }]);
});

test("BOM bulunan dosya okunur ve sonraki yazı BOM içermez", (t) => {
  const baslangic = "\ufeff" + JSON.stringify({ surum: 1, kayitlar: [{ id: "bom", no: "B1", baslik: "BOM", gun: "2026-12-12" }] });
  const { V, dosya } = ortam(t, baslangic);
  assert.equal(V.oku().kayitlar[0].baslik, "BOM");
  V.notEkle("bom", "Okundu", "codex");
  assert.notEqual(fs.readFileSync(dosya)[0], 0xef);
});

test("bozuk dosya hata verir ve hiçbir yazma işlemi onu ezmez", (t) => {
  const bozuk = '{"surum":1,"kayitlar":[';
  const { V, dosya } = ortam(t, bozuk);
  assert.throws(() => V.oku(), SyntaxError);
  assert.throws(() => V.ekle({ baslik: "Kurtarma", gun: "2026-12-13" }), SyntaxError);
  assert.equal(fs.readFileSync(dosya, "utf8"), bozuk);
});

test("fikirler doğrulanır, en yeniden okunur ve atomik alınır", (t) => {
  const { V, dosya } = ortam(t);
  assert.deepEqual(V.oku().fikirler, []);
  const bir = V.fikirEkle("  İlk fikir  ", "codex");
  const iki = V.fikirEkle("İkinci fikir", "claude");
  assert.equal(bir.metin, "İlk fikir");
  assert.deepEqual(V.oku().fikirler.map((f) => f.id), [iki.id, bir.id]);
  assert.equal(V.fikirAl(bir.id).metin, "İlk fikir");
  assert.deepEqual(V.oku().fikirler.map((f) => f.id), [iki.id]);
  assert.throws(() => V.fikirEkle("   ", "codex"), /boş olamaz/);
  const once = fs.readFileSync(dosya, "utf8");
  assert.throws(() => V.fikirAl("olmayan"), /Fikir yok/);
  assert.equal(fs.readFileSync(dosya, "utf8"), once);
  fs.writeFileSync(dosya, JSON.stringify({ surum: 1, kayitlar: [], fikirler: [{ id: "bozuk", metin: "", durum: "hazir", zaman: "x", kim: "" }] }), "utf8");
  assert.throws(() => V.oku(), /Hazır fikir metni boş olamaz/);
});

test("sesli fikir çevriliyor, hazır ve hata durumlarını korur", (t) => {
  const { V } = ortam(t);
  const ses = path.resolve(os.tmpdir(), "takvim-test-ses.webm");
  V.fikirSesEkle("fikir-ses-1", ses, "ben");
  assert.deepEqual(V.oku().fikirler[0], {
    id: "fikir-ses-1", metin: "", durum: "cevriliyor",
    zaman: V.oku().fikirler[0].zaman, kim: "ben", ses,
  });
  V.fikirDurum("fikir-ses-1", "hazir", "Çevrilen fikir");
  assert.equal(V.oku().fikirler[0].metin, "Çevrilen fikir");
  assert.equal(V.oku().fikirler[0].ses, undefined);
  V.fikirSesEkle("fikir-ses-2", ses, "ben");
  V.fikirDurum("fikir-ses-2", "hata");
  assert.equal(V.oku().fikirler[0].durum, "hata");
  assert.equal(V.oku().fikirler[0].ses, ses);
  assert.throws(() => V.fikirSesEkle("fikir-ses-3", "goreli.webm", "ben"), /mutlak/);
});

test("aktif iş yalnız yarın sonuna kadar tarihli kullanıcı işidir", (t) => {
  const { V } = ortam(t);
  const simdi = new Date(2026, 11, 4, 12, 0);
  const taban = { metin: "İş", bitti: false, sahip: "ben" };
  assert.equal(V.aktifIs({ ...taban, son: "2026-12-03" }, simdi), true);
  assert.equal(V.aktifIs({ ...taban, son: "2026-12-05T23:59" }, simdi), true);
  assert.equal(V.aktifIs({ ...taban, son: "2026-12-06" }, simdi), false);
  assert.equal(V.aktifIs({ ...taban, son: "" }, simdi), false);
  assert.equal(V.aktifIs({ ...taban, sahip: "ajan", son: "2026-12-04" }, simdi), false);
  assert.equal(V.aktifIs({ ...taban, bitti: true, son: "2026-12-04" }, simdi), false);
});
