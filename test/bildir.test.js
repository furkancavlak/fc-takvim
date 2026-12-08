const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const KOK = path.resolve(__dirname, "..");
const BILDIR = path.join(KOK, "ornek", "bildir.py");
function pythonBul() {
  const adaylar = process.platform === "win32" ? [["py", "-3"], ["python"]] : [["python3"], ["python"]];
  return adaylar.find(([komut, ...arg]) => {
    const sonuc = spawnSync(komut, [...arg, "--version"], { encoding: "utf8" });
    return !sonuc.error && sonuc.status === 0;
  }) || null;
}

test("örnek bildirici doğru olay çağrısını kurar ve takvim hatasını yutar", (t) => {
  const PYTHON = pythonBul();
  if (!PYTHON) { t.skip("Python kurulu değil"); return; }
  const dizin = fs.mkdtempSync(path.join(os.tmpdir(), "takvim-bildir-"));
  t.after(() => fs.rmSync(dizin, { recursive: true, force: true }));
  const kayit = path.join(dizin, "args.json");
  const basarili = path.join(dizin, "basarili.js");
  const hatali = path.join(dizin, "hatali.js");
  fs.writeFileSync(basarili, `require("fs").writeFileSync(process.env.KAYIT,JSON.stringify(process.argv.slice(2))); console.log(JSON.stringify({islendi:true,asama:"kurgu",eklenenIs:null}));`, "utf8");
  fs.writeFileSync(hatali, `process.exit(7);`, "utf8");
  const ortak = [...PYTHON.slice(1), BILDIR, "--cli"];
  const iyi = spawnSync(PYTHON[0], [...ortak, basarili, "O1", "plan-v1", "--asama-en-az", "kurgu"], {
    cwd: KOK, env: { ...process.env, KAYIT: kayit }, encoding: "utf8",
  });
  assert.equal(iyi.status, 0, iyi.stderr);
  assert.match(iyi.stdout, /takvim: plan-v1/);
  assert.deepEqual(JSON.parse(fs.readFileSync(kayit, "utf8")), [
    "olay", "O1", "--anahtar", "plan-v1", "--kim", "motor", "--asama-en-az", "kurgu", "--json",
  ]);
  const kotu = spawnSync(PYTHON[0], [...ortak, hatali, "O1", "plan-v2"], { cwd: KOK, encoding: "utf8" });
  assert.equal(kotu.status, 0);
  assert.equal(kotu.stderr.trim(), "UYARI: takvime yazılamadı (çıkış 7)");
});
