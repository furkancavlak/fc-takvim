const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const KOK = path.resolve(__dirname, "..");

test("açık paket bağımsız Electron kurulumu ve kullanıcı verisi koruması taşır", () => {
  const paket = JSON.parse(fs.readFileSync(path.join(KOK, "package.json"), "utf8"));
  assert.equal(paket.devDependencies.electron, "43.2.0");
  assert.equal(paket.name, "fc-takvim");
  assert.equal(paket.productName, "FC Takvim");
  assert.equal(paket.scripts.start, "node scripts/baslat.js");
  assert.equal(paket.scripts.on, "node scripts/baslat.js --on");
  assert.equal(paket.scripts.test, "node --test");
  assert.ok(paket.scripts.duman);
  const ignore = fs.readFileSync(path.join(KOK, ".gitignore"), "utf8");
  assert.match(ignore, /^takvim\.json$/m);
  assert.match(ignore, /^ayar\.json$/m);
  assert.match(ignore, /^\.venv\/$/m);
  assert.equal(fs.readFileSync(path.join(KOK, "CLAUDE.md"), "utf8").trim(), "@AGENTS.md");
});

test("açık listedeki yollar eksiksiz, özel veriler hariç ve kişisel izsizdir", () => {
  const satirlar = fs.readFileSync(path.join(KOK, "acik-liste.txt"), "utf8").split(/\r?\n/).filter(Boolean);
  assert.ok(!satirlar.includes("takvim.json"));
  assert.ok(!satirlar.includes("ayar.json"));
  assert.ok(!satirlar.some((x) => /^(gorev|arastirma|kullanici-testi|node_modules)(\/|$)/.test(x)));
  const metinUzantilari = new Set([".js", ".py", ".md", ".txt", ".json", ".html", ".ps1", ".svg", ""]);
  const tara = (hedef) => {
    const tam = path.join(KOK, hedef);
    if (hedef === "LICENSE" && !fs.existsSync(tam)) return;
    assert.ok(fs.existsSync(tam), `Açık liste yolu yok: ${hedef}`);
    if (fs.statSync(tam).isDirectory()) {
      for (const ad of fs.readdirSync(tam)) tara(path.join(hedef, ad));
      return;
    }
    // The list names the 2x template icon; its "at" sign looks like an e-mail address to the check below.
    if (hedef === "acik-liste.txt") return;
    if (!metinUzantilari.has(path.extname(tam).toLowerCase())) return;
    const metin = fs.readFileSync(tam, "utf8");
    const yasak = new RegExp(["MAS" + "GAMİNGCASE", "Tri" + "po", "C:" + "\\\\Users", "Liste" + "\\\\node_modules"].join("|"), "i");
    assert.doesNotMatch(metin, yasak, hedef);
    assert.doesNotMatch(metin, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, hedef);
  };
  satirlar.forEach(tara);
});
