# Video motoru bağlantısı

Takvim motoru çalıştırmaz. Her video boru hattı, yalnız başarılı aşamadan sonra Takvim'e tek yönlü bir olay bildirir. Takvim yoksa, yavaşsa veya hata verirse boru hattının sonucu değişmez.

## Olay sözleşmesi

```sh
node takvim.js olay <id|no> --anahtar <benzersiz-anahtar> --kim motor \
  [--asama-en-az <asama>] [--ozet "kısa durum"] [--not "gidişat"] \
  [--is "kullanıcı işi"] [--son YYYY-MM-DD] [--is-bitti "iş"] \
  [--bag-ad "etiket" --bag-hedef "mutlak yol veya adres"] --json
```

Aşamalar: `fikir → yapim → metin → cekim → kurgu → paket → yayinda`. Motor `yayinda` aşamasını yazmaz.

Her başarılı motor adımından sonra çağır. Anahtar video başına kalıcı ve benzersiz olmalı: `ses-onay-v1`, `plan-2026-12`, `final-render-r3` gibi. Aynı anahtar yeniden gelirse hiçbir şey değişmez. Aşama yalnız ileri gider. Bağlantı etiketi aynıysa hedefi yenilenir. Bütün alanlar tek kilitli yazmada uygulanır.

Video kimliği olarak kayıttaki `no` alanını (`U15` gibi) veya `ekle` komutunun yazdırdığı `id` değerini kullan. Boru hattı bu değeri kendi iş kaydıyla birlikte saklamalıdır.

## Önerilen kilometre taşları

| Anahtar örneği | En az aşama | Kullanıcının gördüğü |
|---|---|---|
| `plan-hazir-v1` | `yapim` | Plan hazır; halka yapım aşamasına ilerler. |
| `metin-onay-v1` | `metin` | Metin tamamlandı; gün ve video ilerlemesi yenilenir. |
| `cekim-bitti-v1` | `cekim` | Çekim tamamlandı olarak görünür. |
| `kurgu-hazir-v1` | `kurgu` | Kurgu hazır; gerekiyorsa somut kullanıcı işi belirir. |
| `paket-hazir-v1` | `paket` | Başlık/kapak paketi hazır ve yayına yakın görünür. |

Kendi boru hattının adımlarını bu tabloya bire bir uydurmak zorunda değilsin; yalnız gerçekten başarıyla tamamlanan en yakın aşamayı bildir.

Takvim hatası motoru asla başarısız yapmamalı. Çıkış kodunu, stdout'u ve zaman aşımını yakala; en fazla bir uyarı yaz ve motorun kendi sonucunu döndür.

## Kabuk örneği

```sh
motor-komutu
motor_kodu=$?
if [ "$motor_kodu" -eq 0 ]; then
  node /takvim/takvim.js olay O1 --anahtar final-render-r1 --kim motor \
    --asama-en-az kurgu --ozet "Film hazır, kontrol bekliyor" --json \
    >/dev/null 2>&1 || true
fi
exit "$motor_kodu"
```

## Python örneği

Depodaki [ornek/bildir.py](../ornek/bildir.py) yalnız standart kütüphaneyi kullanır.

```python
from ornek.bildir import bildir

motor_kodu = render()
if motor_kodu == 0:
    bildir("/takvim/takvim.js", "O1", "final-render-r1", [
        "--asama-en-az", "kurgu",
        "--ozet", "Film hazır, kontrol bekliyor",
    ])
raise SystemExit(motor_kodu)
```

## Node örneği

```js
const { spawnSync } = require("node:child_process");

const motorKodu = render();
if (motorKodu === 0) {
  try {
    spawnSync("node", ["/takvim/takvim.js", "olay", "O1",
      "--anahtar", "final-render-r1", "--kim", "motor",
      "--asama-en-az", "kurgu", "--json"],
      { timeout: 5000, stdio: "ignore" });
  } catch { /* Takvim motor sonucunu değiştirmez. */ }
}
process.exit(motorKodu);
```

`--is` yalnız üreticinin somut eylemi videoyu durduruyorsa kullanılmalı; 5-6 kelimelik yaz ve `--son` ekle. Konu çözülünce aynı olayda `--is-bitti` veya ayrı `eksik-sil` çağrısı yap.
