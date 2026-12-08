# FC Takvim kurulum ajanı talimatı

FC Takvim, video üretim durumunu masaüstünde gösteren küçük bir Electron uygulamasıdır. Bu belgeyi okuyan taraf kurulum ajanıdır; kullanıcının kod yazmadığını varsay. Her adımı sade dille açıkla. Kuruluma başlarken yalnız iki soru sor: Takvimde hangi görünen ad kullanılsın ve sesli fikirleri yazıya çevirmek istiyor mu?

1. Ortamı kontrol et.

   - `node --version` ile Node.js 20 veya yenisini doğrula.
   - `git --version` ile Git'i doğrula.
   - Eksik varsa kuruluma geçmeden kullanıcıya sade dille bildir.

2. Depoyu klonla. `npm install` yaklaşık 100+ MB indirir; bunu önce söyle ve onay al.

```sh
git clone https://github.com/furkancavlak/fc-takvim.git
cd fc-takvim
npm install
```

3. Temel testleri çalıştır. Hepsi geçmelidir. Duman testi geçici veri kullanır; kullanıcının takvimini değiştirmez.

```sh
npm test
npm run duman
```

4. Klonlanan klasörde, `takvim.js` dosyasının yanında `ayar.json` oluştur. Bu dosya git tarafından yok sayılır. En küçük geçerli içerik şudur:

```json
{
  "ad": "Kullanıcının görünen adı"
}
```

Ajan gerektiğinde yalnız şu ayarları ekleyebilir: `ad`, `kisayol`, `ses_model`, `python`, `acilis`. Tam bir örnek:

```json
{
  "ad": "Deniz",
  "kisayol": "Control+Alt+Space",
  "ses_model": "small",
  "python": "/tam/yol/fc-takvim/.venv/bin/python",
  "acilis": false
}
```

5. Veri dosyası `takvim.json`, aynı klasörde oluşur ve git tarafından yok sayılır. Bu dosya kullanıcının takviminin tek kopyasıdır; kullanıcının kendi yedekleme sistemine dahil etmesini sağla. Uygulama `git pull` ile güncellenir; bu işlem `takvim.json` ve `ayar.json` dosyalarına dokunmaz.

6. Kullanıcı demo isterse ve takvim boşsa örnek planı yükle. İstemezse boş başlat. Dolu takvime örnek yükleme.

```sh
node takvim.js ornek-yukle --kim ajan
```

7. Uygulamayı başlat.

```sh
npm start
```

Bu komut uygulamayı terminalden ayırır ve VS Code/Claude Code terminallerindeki Electron Node kipini temizler. Windows'ta simge sistem tepsisinde, gerekirse taşma oku altında; macOS'ta menü çubuğundadır. Hata ayıklamak için ön planda `npm run on` kullan. Durdurmak için simge menüsündeki **Çıkış** komutunu kullan; süreç adıyla toplu kapatma yapma.

8. İlk gerçek videoyu ekle. Tarih ve başlığı kullanıcıdan al; aşağıdaki değerler yalnız örnektir.

```sh
node takvim.js ekle --baslik "Yeni video fikri" --gun 2026-12-15 --saat 17:00 --no U15 --tur uzun --kim ajan
```

Kullanıcı o günün halkasında videoyu görmelidir.

9. Kullanıcı isterse simge menüsünden işletim sistemi açılışını etkinleştir. Windows'ta Başlat menüsü kısayolu ayrıca `kisayol.ps1` ile oluşturulabilir.

10. Ses yazıya çevirme isteğe bağlıdır. Her indirmeden önce boyutu söyle ve onay al: `faster-whisper` paketi ek bağımlıklar indirir; `large-v3-turbo` modeli yaklaşık 1,6 GB, `small` yaklaşık 0,5 GB'dır. Uygulama kendiliğinden model indirmez.

macOS/Homebrew Python, PEP 668 nedeniyle sistem ortamına `pip install` komutunu reddedebilir. Klasör içinde sanal ortam kullan:

```sh
python3 -m venv .venv
.venv/bin/pip install faster-whisper
.venv/bin/python cevir.py --indir large-v3-turbo
```

Windows'ta aynı yöntem:

```powershell
py -3 -m venv .venv
.venv\Scripts\python.exe -m pip install faster-whisper
.venv\Scripts\python.exe cevir.py --indir large-v3-turbo
```

`ayar.json` içindeki `python` alanına sanal ortam Python yorumlayıcısının mutlak yolunu yaz. Seçilen modeli `ses_model` alanına yaz. Test için kısayola bas, konuş ve Enter'a bas; metin birkaç saniye içinde fikirlerde görünmelidir. Uyarı işareti, ses duyulmadığını veya modelin bulunamadığını gösterir.

11. macOS dalı Windows'ta yazıldı ve henüz gerçek bir Mac'te çalıştırılmadı. Yerel olarak şunları kontrol et:

   - Menü çubuğu simgesi görünüyor mu?
   - Sol tık kartı simgenin altında açıyor mu?
   - Sağ tık menüsü açılıyor mu?
   - `Control+Option+Space` kısayolu çalışıyor mu?
   - Mikrofon izin istemi geliyor mu?
   - Otomatik başlatma anahtarı `~/Library/LaunchAgents/com.fctakvim.widget.plist` dosyasını yazıp kaldırıyor mu?

Yerelde bozulanı düzelt, sonucu kullanıcıya anlat ve gerekirse depoda issue veya pull request açabileceğini söyle.

12. Kullanıcının mevcut bir video boru hattı varsa isteğe bağlı olarak **Kendi video motorunu bağla** adımını yap. [docs/motor-baglantisi.md](docs/motor-baglantisi.md) dosyasını oku. Boru hattında bir aşamanın başarıyla bittiği yeri bul, tek yönlü olay çağrısını ekle ve `TAKVIM_CLI` değerini gerçek `takvim.js` yoluna ayarla. Bir test videosunda sahte olayla kanıtla; sonra test videosunu sil:

```sh
node "$TAKVIM_CLI" sil <test-video-id> --kim ajan
```

13. Kullanıcının global `AGENTS.md` veya `CLAUDE.md` dosyasına, gerçek klasör yolunu koyarak şu bloğu eklemeyi teklif et:

```md
## Video takvimi
- CLI: `node <TAKVIM_KLASORU>/takvim.js`
- Oku: `liste --json`; ayrıntı: `goster <id|no> --json`.
- Aşama/motor olayı: `olay <id|no> --anahtar <benzersiz> --kim ajan ...`.
- Kullanıcı işi: `eksik <id|no> "5-6 kelimelik somut eylem" --sahip ben --son YYYY-AA-GG --kim ajan`.
- Çözülünce aynı turda: `eksik-sil <id|no> "metin" --kim ajan`.
- Kullanıcı işi yalnız videoyu durduran somut eylemdir; son tarih zorunludur.
- Fikirleri `fikirler --json` ile oku; havuza taşıdığını `fikir-al <id>` ile al.
```

14. Son doğrulamayı yap ve kullanıcıya raporla.

```sh
npm test
npm run duman
node takvim.js liste --json
npm start
```

Simgeyi, kartı, fikir alanını, ilk video halkasını, otomatik başlatma tercihini ve ses seçildiyse ses çevrimini kullanıcıyla doğrula.

15. Yapma:

   - `takvim.json` veya `ayar.json` dosyasını commit etme.
   - Boyutunu söylemeden paket veya model indirme.
   - Kullanıcı verisini silme ya da örnek veriyle ezme.
   - Süreçleri adlarına göre topluca kapatma; yalnız kendi başlattığın süreci PID ile kapat.
