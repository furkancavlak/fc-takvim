#!/usr/bin/env node
// Command line door to the calendar, for agents (Claude, Codex, dot, GPT) and scripts.
// Usage: node takvim.js <komut> ... (see `node takvim.js yardim`)
const fs = require("fs");
const path = require("path");
const V = require("./veri");

const YARDIM = `Takvim: video yayın takvimi (veri: ${V.DOSYA})

  node takvim.js liste [--hepsi] [--json]         sıradaki videolar (--hepsi: yayınlananlar da)
  node takvim.js goster <id|no> [--json]          tek videonun tüm durumu
  node takvim.js ekle --baslik "..." --gun 2026-12-07 [--no U15] [--sablon] [--saat 17:00] [--tur uzun] [--asama fikir] [--ozet "..."]
  node takvim.js guncelle <id|no> [--asama yayinda] [--acik-isleri-kapat] [--ozet "..."] [--gun ...] [--saat ...] [--baslik ...] [--no ...] [--tur ...]
  node takvim.js not <id|no> "gidişat notu"
  node takvim.js eksik <id|no> "eksik kalan iş" [--sahip ben|ajan] [--son YYYY-AA-GG[THH:DD]]
  node takvim.js eksik-duzenle <id|no> <sıra|metinden parça> [--metin "..."] [--sahip ben|ajan] [--son ...]
  node takvim.js eksik-bitti <id|no> <sıra|metinden parça>
  node takvim.js eksik-ac <id|no> <sıra|metinden parça>
  node takvim.js eksik-sil <id|no> <sıra|metinden parça>
  node takvim.js bag <id|no> "ad" "dosya yolu ya da adres"
  node takvim.js bag-sil <id|no> <sıra>              bağlantıyı sil (sıra 1'den başlar)
  node takvim.js sil <id|no>
  node takvim.js bende [--aktif] [--json]         kullanıcıyı bekleyen işler (--aktif: yarın sonuna kadar)
  node takvim.js fikir "metin"
  node takvim.js fikirler [--json]                fikir kutusu, en yeniden eskiye
  node takvim.js fikir-al <id>                    metni bas ve fikir kutusundan çıkar
  node takvim.js ornek-yukle                      boş takvime bugünden başlayan örnek planı yükle
  node takvim.js olay <id|no> --anahtar <key> --kim <ad> [--asama-en-az kurgu] [--ozet "..."] [--not "..."] [--is "..."] [--son YYYY-AA-GG[THH:DD]] [--is-bitti "..."] [--bag-ad "..."] [--bag-hedef "..."] [--json]

Her komuta --kim <ad> eklenir (claude, codex, dot, gpt ya da ayarındaki ad). Yazılmazsa TAKVIM_KIM, o da yoksa "ajan".
Uzun ya da Türkçe harfli metin için: --dosya alanlar.json (UTF-8; ekle/guncelle alanlarını taşır).
Aşamalar: ${V.ASAMALAR.join(" → ")}
Türler: ${V.TURLER.join(", ")}`;

function ayarOku() {
  const ayarYolu = process.env.TAKVIM_AYAR || (!process.env.TAKVIM_DOSYA ? path.join(__dirname, "ayar.json") : "");
  if (!ayarYolu) return {};
  try { return JSON.parse(fs.readFileSync(ayarYolu, "utf8").replace(/^\ufeff/, "")); } catch { return {}; }
}

function ayristir(argv) {
  const duz = [];
  const sec = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const esit = a.indexOf("=");
      if (esit > 0) sec[a.slice(2, esit)] = a.slice(esit + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) sec[a.slice(2)] = argv[++i];
      else sec[a.slice(2)] = true;
    } else duz.push(a);
  }
  return { duz, sec };
}

const bugun = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const gunOfset = (ofset) => {
  const d = new Date();
  d.setDate(d.getDate() + Number(ofset || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function satir(k) {
  const acik = k.eksikler.filter((e) => !e.bitti).length;
  return `${(k.gun || "tarihsiz").padEnd(10)} ${(k.saat || "").padEnd(5)}  ${(k.no || k.id).padEnd(5)} ${V.ASAMA_AD[k.asama].padEnd(8)} ${k.baslik}${acik ? `  (${acik} eksik)` : ""}`;
}

function ayrinti(k) {
  const s = [];
  s.push(`${k.no || k.id}: ${k.baslik}`);
  s.push(`  id: ${k.id} | tür: ${k.tur} | yayın: ${k.gun || "tarihsiz"} ${k.saat}`.trimEnd());
  s.push(`  aşama: ${V.ASAMA_AD[k.asama]} (${V.ASAMALAR.indexOf(k.asama) + 1}/${V.ASAMALAR.length})`);
  if (k.ozet) s.push(`  anlık durum: ${k.ozet}`);
  if (k.video) s.push(`  video: https://youtu.be/${k.video}`);
  if (k.eksikler.length) {
    s.push("  eksikler:");
    k.eksikler.forEach((e, i) => s.push(`    ${i + 1}. [${e.bitti ? "x" : " "}] ${e.metin}`));
  }
  if (k.baglar.length) {
    s.push("  bağlantılar:");
    k.baglar.forEach((b) => s.push(`    - ${b.ad}: ${b.yol}`));
  }
  if (k.gunluk.length) {
    s.push("  gidişat (son 8):");
    k.gunluk.slice(-8).forEach((g) => s.push(`    ${new Date(g.t).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })} ${g.kim}: ${g.metin}`));
  }
  s.push(`  son güncelleme: ${new Date(k.guncelleme).toLocaleString("tr-TR")} (${k.guncelleyen || "?"})`);
  return s.join("\n");
}

function alanlar(sec) {
  let a = {};
  if (sec.dosya) a = JSON.parse(fs.readFileSync(sec.dosya, "utf8").replace(/^﻿/, ""));
  for (const ad of ["no", "baslik", "tur", "gun", "saat", "asama", "ozet", "video"]) {
    if (typeof sec[ad] === "string") a[ad] = sec[ad];
  }
  return a;
}

function calis() {
  const { duz, sec } = ayristir(process.argv.slice(2));
  const komut = duz[0];
  const kim = (typeof sec.kim === "string" && sec.kim) || process.env.TAKVIM_KIM || "ajan";
  const bas = (k) => console.log(sec.json ? JSON.stringify(k, null, 2) : ayrinti(k));

  switch (komut) {
    case "liste": {
      const b = bugun();
      let l = V.oku().kayitlar.filter((k) => !k.silindi);
      if (!sec.hepsi) l = l.filter((k) => k.asama !== "yayinda" || k.gun >= b);
      l.sort((x, y) => (x.gun + x.saat).localeCompare(y.gun + y.saat));
      if (sec.json) console.log(JSON.stringify(l, null, 2));
      else console.log(l.length ? l.map(satir).join("\n") : "Takvim boş.");
      break;
    }
    case "goster": {
      const k = V.bul(V.oku(), duz[1]);
      if (!k) throw new Error(`Kayıt yok: ${duz[1]}`);
      bas(k);
      break;
    }
    case "ekle": {
      const a = alanlar(sec);
      if (!a.baslik) throw new Error("--baslik gerekli");
      if (!a.gun) throw new Error("--gun gerekli (YYYY-AA-GG)");
      bas(V.ekle(a, kim, sec.sablon ? (ayarOku().yeniVideoIsleri || V.YENI_VIDEO_ISLERI) : []));
      break;
    }
    case "guncelle": {
      const a = alanlar(sec);
      const onceki = V.bul(V.oku(), duz[1]);
      if (!onceki) throw new Error(`Kayıt yok: ${duz[1]}`);
      const aciklar = a.asama === "yayinda" && onceki.asama !== "yayinda" ? V.acikHazirlikIsleri(onceki) : [];
      if (aciklar.length) console.warn(`UYARI: Açık işler: ${aciklar.map((e) => e.metin).join(", ")}`);
      bas(V.guncelle(duz[1], a, kim, ayarOku().yayinSonrasi, {
        acikIsler: sec["acik-isleri-kapat"] ? "kapat" : "birak",
      }));
      break;
    }
    case "not": bas(V.notEkle(duz[1], duz.slice(2).join(" "), kim)); break;
    case "eksik": bas(V.eksikEkle(duz[1], duz.slice(2).join(" "), { sahip: sec.sahip || "ajan", son: sec.son || "" }, kim)); break;
    case "eksik-duzenle": {
      const a = {};
      for (const ad of ["metin", "sahip", "son"]) if (typeof sec[ad] === "string") a[ad] = sec[ad];
      bas(V.eksikDuzenle(duz[1], duz.slice(2).join(" "), a, kim));
      break;
    }
    case "eksik-bitti": bas(V.eksikIsaretle(duz[1], duz.slice(2).join(" "), true, kim)); break;
    case "eksik-ac": bas(V.eksikIsaretle(duz[1], duz.slice(2).join(" "), false, kim)); break;
    case "eksik-sil": bas(V.eksikSil(duz[1], duz.slice(2).join(" "), kim)); break;
    case "bag": bas(V.bagEkle(duz[1], duz[2], duz.slice(3).join(" "), kim)); break;
    case "bag-sil": {
      const sira = Number(duz[2]);
      if (!Number.isInteger(sira) || sira < 1) throw new Error("Bağlantı sırası 1 veya daha büyük olmalı");
      bas(V.bagSil(duz[1], sira - 1, kim));
      break;
    }
    case "sil": V.sil(duz[1], kim); console.log(`Silindi: ${duz[1]}`); break;
    case "bende": {
      const l = sec.aktif ? V.aktifIsler() : V.bende();
      if (sec.json) console.log(JSON.stringify(l, null, 2));
      else console.log(l.length ? l.map((x) => `${x.son || "tarihsiz"}  ${(x.no || x.baslik).padEnd(8)} ${x.metin}`).join("\n") : "Senden beklenen iş yok.");
      break;
    }
    case "fikir": {
      const fikir = V.fikirEkle(duz.slice(1).join(" "), kim);
      console.log(sec.json ? JSON.stringify(fikir, null, 2) : `Fikir kaydedildi: ${fikir.id}`);
      break;
    }
    case "fikirler": {
      const fikirler = V.oku().fikirler;
      if (sec.json) console.log(JSON.stringify(fikirler, null, 2));
      else console.log(fikirler.length
        ? fikirler.map((f) => `${f.id}  ${f.durum.padEnd(10)} ${f.metin || "(ses çevriliyor)"}`).join("\n")
        : "Fikir kutusu boş.");
      break;
    }
    case "fikir-al": {
      if (!duz[1]) throw new Error("Fikir id gerekli");
      console.log(V.fikirAl(duz[1]).metin);
      break;
    }
    case "ornek-yukle": {
      const mevcut = V.oku();
      if (mevcut.kayitlar.length || mevcut.fikirler.length) throw new Error("Örnek yalnız boş takvime yüklenir");
      const sablon = JSON.parse(fs.readFileSync(path.join(__dirname, "ornek", "takvim.ornek.json"), "utf8"));
      const eklenen = sablon.kayitlar.map((ham) => {
        const { gunOfset: yayinOfset, eksikler = [], ...alanlar } = ham;
        return V.ekle({
          ...alanlar,
          gun: gunOfset(yayinOfset),
          eksikler: eksikler.map(({ sonOfset, ...e }) => ({ ...e, ...(sonOfset == null ? {} : { son: gunOfset(sonOfset) }) })),
        }, kim);
      });
      console.log(`${eklenen.length} örnek video yüklendi.`);
      break;
    }
    case "olay": {
      if (!(typeof sec.anahtar === "string" && sec.anahtar.trim())) throw new Error("--anahtar gerekli");
      const sonuc = V.olay(duz[1], {
        anahtar: sec.anahtar,
        asamaEnAz: typeof sec["asama-en-az"] === "string" ? sec["asama-en-az"] : undefined,
        ozet: typeof sec.ozet === "string" ? sec.ozet : undefined,
        not: typeof sec.not === "string" ? sec.not : undefined,
        is: typeof sec.is === "string" ? sec.is : undefined,
        son: typeof sec.son === "string" ? sec.son : undefined,
        isBitti: typeof sec["is-bitti"] === "string" ? sec["is-bitti"] : undefined,
        bagAd: typeof sec["bag-ad"] === "string" ? sec["bag-ad"] : undefined,
        bagHedef: typeof sec["bag-hedef"] === "string" ? sec["bag-hedef"] : undefined,
      }, kim);
      if (sec.json) console.log(JSON.stringify(sonuc, null, 2));
      else console.log(sonuc.islendi ? "olay işlendi" : "olay zaten işlenmiş");
      break;
    }
    default: console.log(YARDIM);
  }
}

try {
  calis();
} catch (e) {
  console.error("HATA: " + e.message);
  process.exit(1);
}
