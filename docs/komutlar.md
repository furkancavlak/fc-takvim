# Komutlar

Komutlar proje klasöründe `node takvim.js ...` biçiminde çalışır. Yazma komutlarına `--kim <ad>` ekle.

```sh
node takvim.js liste [--hepsi] [--json]
node takvim.js goster <id|no> [--json]
node takvim.js ekle --baslik "..." --gun YYYY-AA-GG [--no O1] [--saat 17:00] [--tur uzun]
node takvim.js guncelle <id|no> [--asama kurgu] [--ozet "..."] [--gun YYYY-AA-GG]
node takvim.js eksik <id|no> "somut iş" --sahip ben --son YYYY-AA-GG
node takvim.js eksik-sil <id|no> <sıra|metin>
node takvim.js eksik-bitti <id|no> <sıra|metin>
node takvim.js bende [--aktif] [--json]
node takvim.js fikir "fikir ya da bağlantı"
node takvim.js fikirler [--json]
node takvim.js fikir-al <id>
node takvim.js ornek-yukle
```

`bende --aktif`, yalnız sahibi `ben` olan, tamamlanmamış ve son tarihi yarının sonunu geçmeyen işleri verir. Kullanıcı işi yalnız üretimi durduran somut eylem olmalı; 5-6 kelimeyi geçmemeli, son tarihi olmalı ve çözülünce aynı turda kaldırılmalıdır.

Makine kilometre taşları tek atomik `olay` çağrısıyla bildirilir:

```sh
node takvim.js olay O1 --anahtar kurgu-1 --kim motor --asama-en-az kurgu --ozet "İlk kurgu hazır" --json
```

Tam yardım:

```sh
node takvim.js yardim
```
