const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { electronOrtami } = require("./baslat");

const kok = path.resolve(__dirname, "..");
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "takvim-duman-"));
const rapor = path.join(gecici, "duman.json");
const ortam = electronOrtami({
  ...process.env,
  TAKVIM_DOSYA: path.join(gecici, "takvim.json"),
  TAKVIM_AYAR: path.join(gecici, "ayar.json"),
  TAKVIM_SAHTE_CEVIRI: "Duman sesli fikri",
});

try {
  const electron = require("electron");
  const sonuc = spawnSync(electron, [kok, `--duman=${rapor}`, `--user-data-dir=${path.join(gecici, "profil")}`], {
    cwd: kok, env: ortam, encoding: "utf8", timeout: 30000,
  });
  if (sonuc.error) throw sonuc.error;
  if (!fs.existsSync(rapor)) throw new Error(sonuc.stderr || "Duman raporu oluşmadı");
  const veri = JSON.parse(fs.readFileSync(rapor, "utf8"));
  console.log(JSON.stringify(veri, null, 2));
  process.exitCode = veri.tamam ? 0 : 1;
} finally {
  fs.rmSync(gecici, { recursive: true, force: true });
}
