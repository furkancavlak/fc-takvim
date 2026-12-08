// Shared data layer for the calendar. Used by the desktop app (main.js) and by the
// command line tool (takvim.js), so every writer goes through the same rules.
const fs = require("fs");
const path = require("path");

const DOSYA = process.env.TAKVIM_DOSYA || path.join(__dirname, "takvim.json");
const KILIT = DOSYA + ".kilit";
const BEKLEME_ALANI = new Int32Array(new SharedArrayBuffer(4));

const ASAMALAR = ["fikir", "yapim", "metin", "cekim", "kurgu", "paket", "yayinda"];
const ASAMA_AD = {
  fikir: "Fikir", yapim: "Yapım", metin: "Metin", cekim: "Çekim",
  kurgu: "Kurgu", paket: "Paket", yayinda: "Yayında",
};
const TURLER = ["uzun", "short", "x", "diger"];
const SAHIPLER = ["ben", "ajan"];
const YAYIN_SONRASI = [
  { metin: "24. saat rakamlarına bak", gunSonra: 1 },
  { metin: "7. gün tutma eğrisine bak", gunSonra: 7, turler: ["uzun"] },
];
const YENI_VIDEO_ISLERI = ["Çekim", "Kapak ve başlığı seç", "Yükle"];

function oku() {
  let ham;
  try {
    ham = fs.readFileSync(DOSYA, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return { surum: 1, kayitlar: [], fikirler: [] };
    throw e;
  }
  if (ham.charCodeAt(0) === 0xfeff) ham = ham.slice(1); // a BOM from another writer must not break the app
  const v = JSON.parse(ham); // a broken file throws on purpose: never overwrite it with an empty list
  const fikirler = Array.isArray(v.fikirler) ? v.fikirler.map(fikirDuzelt) : [];
  fikirler.sort((a, b) => b.zaman.localeCompare(a.zaman));
  return { surum: 1, kayitlar: Array.isArray(v.kayitlar) ? v.kayitlar.map(duzelt) : [], fikirler };
}

function kisaBekle(ms) {
  Atomics.wait(BEKLEME_ALANI, 0, 0, ms);
}

/* Writers from different processes take the same short-lived lock. */
function kilitle(fn) {
  const son = Date.now() + 5000;
  let fd;
  while (fd == null) {
    try {
      fd = fs.openSync(KILIT, "wx");
      fs.writeFileSync(fd, `${process.pid}\n${Date.now()}\n`, "utf8");
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try {
        if (Date.now() - fs.statSync(KILIT).mtimeMs > 30000) fs.unlinkSync(KILIT);
      } catch (bakimHatasi) {
        if (bakimHatasi.code !== "ENOENT") throw bakimHatasi;
      }
      if (Date.now() >= son) throw new Error("Takvim başka bir işlem tarafından yazılıyor; lütfen yeniden deneyin");
      kisaBekle(20);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(KILIT); } catch {}
  }
}

function yazKilitsiz(v) {
  const metin = JSON.stringify({ surum: 1, kayitlar: v.kayitlar, fikirler: v.fikirler || [] }, null, 2) + "\n";
  const gecici = `${DOSYA}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.yaziliyor`;
  fs.writeFileSync(gecici, metin, { encoding: "utf8", flag: "wx" });
  try {
    for (let i = 0; i < 25; i++) {
      try { fs.renameSync(gecici, DOSYA); return; } catch (e) {
        if (!['EACCES', 'EBUSY', 'EPERM'].includes(e.code) || i === 24) throw e;
        kisaBekle(20);
      }
    }
  } finally {
    try { fs.unlinkSync(gecici); } catch {}
  }
}

function yaz(v) {
  return kilitle(() => yazKilitsiz(v));
}

/* Read, change, write in one step. Every writer uses this so nobody saves a stale copy. */
function degistir(fn) {
  return kilitle(() => {
    const v = oku();
    const sonuc = fn(v);
    yazKilitsiz(v);
    return sonuc;
  });
}

function duzelt(k) {
  return {
    id: String(k.id),
    no: k.no || "",
    baslik: k.baslik || "",
    tur: TURLER.includes(k.tur) ? k.tur : "uzun",
    gun: k.gun || "",
    saat: k.saat || "",
    asama: ASAMALAR.includes(k.asama) ? k.asama : "fikir",
    ozet: k.ozet || "",
    eksikler: Array.isArray(k.eksikler) ? k.eksikler.map(eksikDuzelt) : [],
    gunluk: Array.isArray(k.gunluk) ? k.gunluk : [],
    baglar: Array.isArray(k.baglar) ? k.baglar : [],
    olaylar: Array.isArray(k.olaylar) ? k.olaylar.map((o) => ({ anahtar: String(o.anahtar || ""), zaman: o.zaman, kim: String(o.kim || "") })).filter((o) => o.anahtar) : [],
    video: k.video || "",
    olusturma: k.olusturma || Date.now(),
    guncelleme: k.guncelleme || k.olusturma || Date.now(),
    guncelleyen: k.guncelleyen || "",
    ...(k.yayinSonrasiEklendi ? { yayinSonrasiEklendi: k.yayinSonrasiEklendi } : {}),
    ...(k.yayinBildirildi ? { yayinBildirildi: true } : {}),
    ...(k.silindi ? { silindi: k.silindi } : {}),
  };
}

function sonGecerli(son) {
  if (son === "") return true;
  const m = String(son || "").match(/^(\d{4}-\d{2}-\d{2})(?:T([0-2]\d:[0-5]\d))?$/);
  if (!m || !gunGecerli(m[1])) return false;
  return !m[2] || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(m[2]);
}
function eksikDuzelt(e) {
  const x = e && typeof e === "object" ? e : { metin: e };
  return {
    metin: String(x.metin || ""),
    bitti: !!x.bitti,
    sahip: SAHIPLER.includes(x.sahip) ? x.sahip : "ajan",
    son: sonGecerli(x.son || "") ? String(x.son || "") : "",
    kim: String(x.kim || ""),
    ...(x.bittiZaman ? { bittiZaman: x.bittiZaman } : {}),
    ...(x.bildirildi ? { bildirildi: true } : {}),
    ...(x.oto === "yayinSonrasi" ? { oto: "yayinSonrasi" } : {}),
    ...(x.aninda ? { aninda: true } : {}),
    ...(x.anindaBildirildi ? { anindaBildirildi: true } : {}),
  };
}

const FIKIR_DURUMLARI = ["hazir", "cevriliyor", "hata"];
function fikirDuzelt(f) {
  if (!f || typeof f !== "object") throw new Error("Geçersiz fikir kaydı");
  const x = {
    id: String(f.id || "").trim(),
    metin: String(f.metin || ""),
    durum: String(f.durum || ""),
    zaman: String(f.zaman || ""),
    kim: String(f.kim || "").trim(),
    ...(f.ses != null ? { ses: String(f.ses) } : {}),
  };
  if (!x.id || !/^[a-zA-Z0-9-]+$/.test(x.id)) throw new Error("Fikir kimliği geçersiz");
  if (!FIKIR_DURUMLARI.includes(x.durum)) throw new Error("Fikir durumu geçersiz");
  if (x.durum === "hazir" && !x.metin.trim()) throw new Error("Hazır fikir metni boş olamaz");
  if (!x.kim) throw new Error("Fikir yazanı boş olamaz");
  if (!Number.isFinite(Date.parse(x.zaman))) throw new Error("Fikir zamanı geçersiz");
  if (x.ses != null && !path.isAbsolute(x.ses)) throw new Error("Fikir ses yolu mutlak olmalı");
  return x;
}

function fikirId() {
  return `fikir-${Date.now().toString(36)}-${process.pid.toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function fikirEkle(metin, kim) {
  const yazi = String(metin || "").trim();
  if (!yazi) throw new Error("Fikir metni boş olamaz");
  return degistir((v) => {
    const fikir = fikirDuzelt({ id: fikirId(), metin: yazi, durum: "hazir", zaman: new Date().toISOString(), kim: kim || "ajan" });
    v.fikirler.unshift(fikir);
    return fikir;
  });
}
function fikirSesEkle(id, ses, kim) {
  const fikir = fikirDuzelt({ id, metin: "", durum: "cevriliyor", zaman: new Date().toISOString(), kim: kim || "ajan", ses });
  return degistir((v) => {
    if (v.fikirler.some((x) => x.id === fikir.id)) throw new Error(`Fikir zaten var: ${fikir.id}`);
    v.fikirler.unshift(fikir);
    return fikir;
  });
}
function fikirDurum(id, durum, metin = "") {
  if (!FIKIR_DURUMLARI.includes(durum) || durum === "cevriliyor") throw new Error("Fikir sonucu hazır ya da hata olmalı");
  const yazi = String(metin || "").trim();
  if (durum === "hazir" && !yazi) throw new Error("Hazır fikir metni boş olamaz");
  return degistir((v) => {
    const fikir = v.fikirler.find((x) => x.id === String(id));
    if (!fikir) throw new Error(`Fikir yok: ${id}`);
    fikir.durum = durum;
    fikir.metin = yazi;
    if (durum === "hazir") delete fikir.ses;
    return fikir;
  });
}
function fikirAl(id) {
  return degistir((v) => {
    const i = v.fikirler.findIndex((x) => x.id === String(id));
    if (i < 0) throw new Error(`Fikir yok: ${id}`);
    return v.fikirler.splice(i, 1)[0];
  });
}

function bul(v, anahtar) {
  const a = String(anahtar || "").trim().toLowerCase();
  const canli = v.kayitlar.filter((k) => !k.silindi);
  return canli.find((k) => k.id.toLowerCase() === a) || canli.find((k) => k.no && k.no.toLowerCase() === a) || null;
}
function sart(v, anahtar) {
  const k = bul(v, anahtar);
  if (!k) throw new Error(`Kayıt yok: ${anahtar}`);
  return k;
}

function gunGecerli(g) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g)) return false;
  const [y, m, d] = g.split("-").map(Number);
  const tarih = new Date(y, m - 1, d);
  return tarih.getFullYear() === y && tarih.getMonth() === m - 1 && tarih.getDate() === d;
}
const gunKisa = (g) => (gunGecerli(g) ? `${g.slice(8, 10)}.${g.slice(5, 7)}` : g || "tarihsiz");

function damga(k, kim) {
  k.guncelleme = Date.now();
  k.guncelleyen = kim || "ajan";
}
function gunlugeYaz(k, kim, metin) {
  k.gunluk.push({ t: Date.now(), kim: kim || "ajan", metin });
}

function asciiKisa(metin) {
  return String(metin || "").toLocaleLowerCase("tr-TR")
    .replace(/[çÇ]/g, "c").replace(/[ğĞ]/g, "g").replace(/[ıİ]/g, "i")
    .replace(/[öÖ]/g, "o").replace(/[şŞ]/g, "s").replace(/[üÜ]/g, "u")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function yeniId(v, no, baslik) {
  const noTaban = asciiKisa(no).replace(/-/g, "");
  if (noTaban && !v.kayitlar.some((k) => k.id === noTaban)) return noTaban;
  const taban = (asciiKisa(baslik).slice(0, 24).replace(/-+$/g, "") || "video");
  let id = taban;
  for (let sira = 2; v.kayitlar.some((k) => k.id === id); sira++) {
    const ek = `-${sira}`;
    id = taban.slice(0, 24 - ek.length).replace(/-+$/g, "") + ek;
  }
  return id;
}

function noKontrol(v, no, haricId = "") {
  const aranan = String(no || "").trim().toLocaleLowerCase("tr-TR");
  if (!aranan) return;
  if (v.kayitlar.some((k) => !k.silindi && k.id !== haricId && String(k.no || "").trim().toLocaleLowerCase("tr-TR") === aranan)) {
    throw new Error(`Video numarası zaten kullanılıyor: ${no}`);
  }
}

/* Fields a writer may set directly. Stage and date changes also leave a line in the log. */
const SERBEST = ["no", "baslik", "tur", "gun", "saat", "asama", "ozet", "video"];

function alanKontrol(alanlar) {
  if (alanlar.tur != null && !TURLER.includes(alanlar.tur)) throw new Error(`Tür şunlardan biri olmalı: ${TURLER.join(", ")}`);
  if (alanlar.asama != null && !ASAMALAR.includes(alanlar.asama)) throw new Error(`Aşama şunlardan biri olmalı: ${ASAMALAR.join(", ")}`);
  if (alanlar.gun != null && alanlar.gun !== "" && !gunGecerli(alanlar.gun)) throw new Error("Gün YYYY-AA-GG biçiminde olmalı (ör. 2026-12-07)");
  if (alanlar.saat != null && alanlar.saat !== "" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(alanlar.saat)) throw new Error("Saat SS:DD biçiminde olmalı (ör. 17:00)");
}

function ekle(alanlar, kim, yeniVideoIsleri = []) {
  alanKontrol(alanlar);
  return degistir((v) => {
    noKontrol(v, alanlar.no);
    const k = duzelt({ id: yeniId(v, alanlar.no, alanlar.baslik), ...alanlar, olusturma: Date.now() });
    if (Array.isArray(alanlar.eksikler)) k.eksikler = alanlar.eksikler.map((e) => {
      const x = eksikDuzelt(e);
      if (!x.kim) x.kim = kim || "ajan";
      return x;
    });
    for (const metin of Array.isArray(yeniVideoIsleri) ? yeniVideoIsleri : []) {
      if (String(metin || "").trim()) k.eksikler.push(eksikDuzelt({ metin: String(metin).trim(), sahip: "ben", kim: kim || "ajan" }));
    }
    damga(k, kim);
    gunlugeYaz(k, kim, "Takvime eklendi.");
    v.kayitlar.push(k);
    return k;
  });
}

function gunEkle(gun, sayi) {
  if (!gunGecerli(gun)) return "";
  const [y, m, d] = gun.split("-").map(Number);
  const tarih = new Date(y, m - 1, d);
  tarih.setDate(tarih.getDate() + Number(sayi || 0));
  return `${tarih.getFullYear()}-${String(tarih.getMonth() + 1).padStart(2, "0")}-${String(tarih.getDate()).padStart(2, "0")}`;
}

function acikHazirlikIsleri(k) {
  return k.eksikler.filter((e) => !e.bitti && e.oto !== "yayinSonrasi");
}

function guncelle(anahtar, alanlar, kim, yayinSonrasi = YAYIN_SONRASI, secenek = {}) {
  alanKontrol(alanlar);
  return degistir((v) => {
    const k = sart(v, anahtar);
    if (alanlar.no != null) noKontrol(v, alanlar.no, k.id);
    const onceki = { asama: k.asama, gun: k.gun, saat: k.saat };
    const yayinaGeciyor = onceki.asama !== "yayinda" && alanlar.asama === "yayinda";
    const aciklar = yayinaGeciyor ? acikHazirlikIsleri(k) : [];
    if (aciklar.length && !["kapat", "birak"].includes(secenek.acikIsler)) {
      return { tamam: false, soru: "acik-isler", sayi: aciklar.length, isler: aciklar.map((e) => e.metin) };
    }
    if (aciklar.length && secenek.acikIsler === "kapat") {
      const zaman = Date.now();
      aciklar.forEach((e) => { e.bitti = true; e.bittiZaman = zaman; });
      gunlugeYaz(k, kim, `${aciklar.length} açık iş kapatıldı`);
    }
    for (const a of SERBEST) if (alanlar[a] != null) k[a] = alanlar[a];
    if (k.asama !== onceki.asama) gunlugeYaz(k, kim, `Aşama: ${ASAMA_AD[onceki.asama]} → ${ASAMA_AD[k.asama]}`);
    if (k.gun !== onceki.gun || k.saat !== onceki.saat) {
      gunlugeYaz(k, kim, `Tarih: ${gunKisa(onceki.gun)} ${onceki.saat} → ${gunKisa(k.gun)} ${k.saat}`.replace(/\s+/g, " "));
    }
    if (onceki.asama === "yayinda" && k.asama !== "yayinda") {
      k.eksikler = k.eksikler.filter((e) => e.bitti || e.oto !== "yayinSonrasi");
      delete k.yayinSonrasiEklendi;
    }
    if (onceki.asama !== "yayinda" && k.asama === "yayinda" && !k.yayinSonrasiEklendi) {
      const takipler = Array.isArray(yayinSonrasi) ? yayinSonrasi : YAYIN_SONRASI;
      for (const takip of takipler) {
        if (!String(takip?.metin || "").trim()) continue;
        if (Array.isArray(takip.turler) && !takip.turler.includes(k.tur)) continue;
        k.eksikler.push(eksikDuzelt({
          metin: String(takip.metin).trim(), sahip: "ben", kim: kim || "ajan",
          son: gunEkle(k.gun, takip.gunSonra), bitti: false, oto: "yayinSonrasi",
        }));
      }
      k.yayinSonrasiEklendi = Date.now();
    }
    damga(k, kim);
    return k;
  });
}

function notEkle(anahtar, metin, kim) {
  if (!String(metin || "").trim()) throw new Error("Not boş olamaz");
  return degistir((v) => {
    const k = sart(v, anahtar);
    gunlugeYaz(k, kim, String(metin).trim());
    damga(k, kim);
    return k;
  });
}

function eksikAyarKontrol(ayar = {}) {
  if (ayar.sahip != null && !SAHIPLER.includes(ayar.sahip)) throw new Error("Sahip ben ya da ajan olmalı");
  if (ayar.son != null && !sonGecerli(ayar.son)) throw new Error("Son tarih YYYY-AA-GG ya da YYYY-AA-GGTHH:DD biçiminde olmalı");
}
function eksikEkle(anahtar, metin, ayar = {}, kim) {
  if (typeof ayar === "string") { kim = ayar; ayar = {}; }
  if (!String(metin || "").trim()) throw new Error("Eksik metni boş olamaz");
  eksikAyarKontrol(ayar);
  return degistir((v) => {
    const k = sart(v, anahtar);
    k.eksikler.push(eksikDuzelt({
      metin: String(metin).trim(), bitti: false,
      sahip: ayar.sahip || "ajan", son: ayar.son || "", kim: kim || "ajan",
    }));
    damga(k, kim);
    return k;
  });
}

/* `hangi` is a 1-based row number or a piece of the text. */
function eksikBul(k, hangi) {
  const n = Number(hangi);
  if (Number.isInteger(n) && n >= 1 && n <= k.eksikler.length) return n - 1;
  const a = String(hangi || "").trim().toLowerCase();
  if (!a) throw new Error("Eksik için sıra ya da metin gerekli");
  const i = k.eksikler.findIndex((e) => e.metin.toLowerCase().includes(a));
  if (i < 0) throw new Error(`Eksik bulunamadı: ${hangi}`);
  return i;
}
function eksikIsaretle(anahtar, hangi, bitti, kim) {
  return degistir((v) => {
    const k = sart(v, anahtar);
    const e = k.eksikler[eksikBul(k, hangi)];
    e.bitti = !!bitti;
    if (e.bitti) e.bittiZaman = Date.now();
    else delete e.bittiZaman;
    gunlugeYaz(k, kim, `“${e.metin}” ${e.bitti ? "tamamlandı" : "yeniden açıldı"}.`);
    damga(k, kim);
    return k;
  });
}
function eksikDuzenle(anahtar, hangi, ayar, kim) {
  ayar = ayar || {};
  eksikAyarKontrol(ayar);
  if (ayar.metin != null && !String(ayar.metin).trim()) throw new Error("Eksik metni boş olamaz");
  return degistir((v) => {
    const k = sart(v, anahtar);
    const e = k.eksikler[eksikBul(k, hangi)];
    if (ayar.metin != null) e.metin = String(ayar.metin).trim();
    if (ayar.sahip != null) e.sahip = ayar.sahip;
    if (ayar.son != null) {
      e.son = String(ayar.son);
      delete e.bildirildi;
    }
    damga(k, kim);
    return k;
  });
}
function eksikSil(anahtar, hangi, kim) {
  return degistir((v) => {
    const k = sart(v, anahtar);
    k.eksikler.splice(eksikBul(k, hangi), 1);
    damga(k, kim);
    return k;
  });
}

function bagEkle(anahtar, ad, yol, kim) {
  if (!String(yol || "").trim()) throw new Error("Bağlantı yolu boş olamaz");
  return degistir((v) => {
    const k = sart(v, anahtar);
    k.baglar.push({ ad: String(ad || yol).trim(), yol: String(yol).trim() });
    damga(k, kim);
    return k;
  });
}
function bagSil(anahtar, sira, kim) {
  return degistir((v) => {
    const k = sart(v, anahtar);
    const i = Number(sira);
    if (!Number.isInteger(i) || i < 0 || i >= k.baglar.length) throw new Error(`Bağlantı bulunamadı: ${sira}`);
    k.baglar.splice(i, 1);
    damga(k, kim);
    return k;
  });
}

/* Delete keeps the record in the file with a `silindi` stamp, so a wrong delete can be undone by hand. */
function sil(anahtar, kim) {
  return degistir((v) => {
    const k = sart(v, anahtar);
    k.silindi = Date.now();
    damga(k, kim);
    return k;
  });
}

const yerelGun = (tarih = new Date()) => `${tarih.getFullYear()}-${String(tarih.getMonth() + 1).padStart(2, "0")}-${String(tarih.getDate()).padStart(2, "0")}`;
function bende(veri = oku(), simdi = new Date()) {
  const bugun = yerelGun(simdi);
  const satirlar = [];
  for (const k of veri.kayitlar.filter((x) => !x.silindi)) {
    k.eksikler.forEach((e, sira) => {
      if (!e.bitti && e.sahip === "ben") satirlar.push({
        id: k.id, no: k.no, baslik: k.baslik, gun: k.gun, sira, ...e,
      });
    });
  }
  const tur = (x) => !x.son ? 3 : x.son.slice(0, 10) < bugun ? 0 : x.son.slice(0, 10) === bugun ? 1 : 2;
  satirlar.sort((a, b) => tur(a) - tur(b)
    || (tur(a) === 3
      ? `${a.gun || "9999-99-99"} ${a.no || a.baslik}`.localeCompare(`${b.gun || "9999-99-99"} ${b.no || b.baslik}`)
      : a.son.localeCompare(b.son))
    || a.sira - b.sira);
  return satirlar;
}

function aktifIs(e, simdi = new Date()) {
  const yarin = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + 1);
  const yarinGun = yerelGun(yarin);
  return !!e && !e.bitti && e.sahip === "ben" && !!e.son && e.son.slice(0, 10) <= yarinGun;
}

function aktifIsler(veri = oku(), simdi = new Date()) {
  return bende(veri, simdi).filter((e) => aktifIs(e, simdi));
}

function sonAn(son) {
  const [gun, saat = "10:00"] = son.split("T");
  const [y, m, d] = gun.split("-").map(Number);
  const [h, n] = saat.split(":").map(Number);
  return new Date(y, m - 1, d, h, n).getTime();
}
function bildirimleriAlVeIsaretle(simdi = new Date()) {
  return kilitle(() => {
    const v = oku();
    const sonuc = [];
    const bugun = yerelGun(simdi);
    const saat10 = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate(), 10).getTime();
    for (const k of v.kayitlar.filter((x) => !x.silindi)) {
      k.eksikler.forEach((e) => {
        if (e.sahip === "ben" && !e.bitti && e.son && !e.bildirildi && simdi.getTime() >= sonAn(e.son)) {
          e.bildirildi = true;
          sonuc.push({ baslik: k.no || k.baslik || "Takvim", metin: e.metin });
        }
      });
      if (k.gun === bugun && !k.yayinBildirildi && simdi.getTime() >= saat10) {
        k.yayinBildirildi = true;
        const acik = k.eksikler.filter((e) => !e.bitti).length;
        sonuc.push({ baslik: k.no || k.baslik || "Yayın günü", metin: `Bugün yayın günü · ${acik} açık iş` });
      }
    }
    if (sonuc.length) yazKilitsiz(v);
    return sonuc;
  });
}

function olay(anahtarVideo, secenek, kim) {
  secenek = secenek || {};
  const anahtar = String(secenek.anahtar || "").trim();
  if (!anahtar) throw new Error("--anahtar gerekli");
  return kilitle(() => {
    const v = oku();
    const k = sart(v, anahtarVideo);
    if (k.olaylar.some((o) => o.anahtar === anahtar)) {
      return { islendi: false, asama: k.asama, eklenenIs: null };
    }

    const hedef = secenek.asamaEnAz;
    if (hedef != null && !ASAMALAR.includes(hedef)) throw new Error(`Aşama şunlardan biri olmalı: ${ASAMALAR.join(", ")}`);
    if (hedef === "yayinda") throw new Error("olay komutu yayinda aşamasına geçemez");
    if (secenek.son != null && !sonGecerli(secenek.son)) throw new Error("Son tarih YYYY-AA-GG ya da YYYY-AA-GGTHH:DD biçiminde olmalı");
    const bagAdVar = secenek.bagAd != null && String(secenek.bagAd).trim();
    const bagHedefVar = secenek.bagHedef != null && String(secenek.bagHedef).trim();
    if (!!bagAdVar !== !!bagHedefVar) throw new Error("--bag-ad ve --bag-hedef birlikte gerekli");

    const eskiAsama = k.asama;
    const ilerledi = hedef != null && ASAMALAR.indexOf(hedef) > ASAMALAR.indexOf(k.asama);
    if (ilerledi) {
      k.asama = hedef;
      if (secenek.ozet != null) k.ozet = String(secenek.ozet);
    }
    if (secenek.not != null && String(secenek.not).trim()) gunlugeYaz(k, kim, String(secenek.not).trim());
    else if (ilerledi) gunlugeYaz(k, kim, `Aşama: ${ASAMA_AD[eskiAsama]} → ${ASAMA_AD[k.asama]}`);

    let eklenenIs = null;
    if (secenek.is != null && String(secenek.is).trim()) {
      const metin = String(secenek.is).trim();
      const ayni = k.eksikler.some((e) => !e.bitti && e.metin.trim().toLocaleLowerCase("tr-TR") === metin.toLocaleLowerCase("tr-TR"));
      if (!ayni) {
        const bugun = yerelGun(new Date());
        let son = secenek.son != null ? String(secenek.son) : gunEkle(bugun, 1);
        if (secenek.son == null && gunGecerli(k.gun) && k.gun < son) son = k.gun;
        if (secenek.son == null && son < bugun) son = bugun;
        k.eksikler.push(eksikDuzelt({ metin, sahip: "ben", son, kim: kim || "ajan", aninda: true }));
        eklenenIs = metin;
      }
    }

    if (secenek.isBitti != null && String(secenek.isBitti).trim()) {
      const aranan = String(secenek.isBitti).trim().toLocaleLowerCase("tr-TR");
      const e = k.eksikler.find((x) => !x.bitti && x.metin.trim().toLocaleLowerCase("tr-TR") === aranan);
      if (e) {
        e.bitti = true;
        e.bittiZaman = Date.now();
        gunlugeYaz(k, kim, `“${e.metin}” tamamlandı.`);
      }
    }

    if (bagAdVar && bagHedefVar) {
      const ad = String(secenek.bagAd).trim();
      const yol = String(secenek.bagHedef).trim();
      const mevcut = k.baglar.find((b) => String(b.ad || "").trim().toLowerCase() === ad.toLowerCase());
      if (mevcut) { mevcut.ad = ad; mevcut.yol = yol; }
      else k.baglar.push({ ad, yol });
    }

    k.olaylar.push({ anahtar, zaman: Date.now(), kim: kim || "ajan" });
    damga(k, kim);
    yazKilitsiz(v);
    return { islendi: true, asama: k.asama, eklenenIs };
  });
}

function anindaBildirimleriAlVeIsaretle() {
  return kilitle(() => {
    const v = oku();
    const sonuc = [];
    for (const k of v.kayitlar.filter((x) => !x.silindi)) {
      for (const e of k.eksikler) {
        if (e.aninda && !e.anindaBildirildi && !e.bitti) {
          e.anindaBildirildi = true;
          sonuc.push({ baslik: k.no || String(k.baslik || "Takvim").slice(0, 32), metin: e.metin });
        }
      }
    }
    if (sonuc.length) yazKilitsiz(v);
    return sonuc;
  });
}

module.exports = {
  DOSYA, ASAMALAR, ASAMA_AD, TURLER, SAHIPLER, FIKIR_DURUMLARI, YAYIN_SONRASI, YENI_VIDEO_ISLERI,
  oku, yaz, degistir, bul,
  ekle, guncelle, notEkle, eksikEkle, eksikDuzenle, eksikIsaretle, eksikSil, bagEkle, bagSil, sil,
  bende, aktifIs, aktifIsler, fikirEkle, fikirSesEkle, fikirDurum, fikirAl,
  bildirimleriAlVeIsaretle, anindaBildirimleriAlVeIsaretle, acikHazirlikIsleri, olay,
};
