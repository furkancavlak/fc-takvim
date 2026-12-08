const test = require("node:test");
const assert = require("node:assert/strict");

const { electronOrtami, simgeYeri } = require("../scripts/baslat");

test("başlatıcı Electron Node kipini yeni ortamdan kaldırır", () => {
  const kaynak = { ELECTRON_RUN_AS_NODE: "1", TAKVIM_DOSYA: "ornek.json", PATH: "bin" };
  const temiz = electronOrtami(kaynak);
  assert.deepEqual(temiz, { TAKVIM_DOSYA: "ornek.json", PATH: "bin" });
  assert.equal(kaynak.ELECTRON_RUN_AS_NODE, "1");
  assert.notEqual(temiz, kaynak);
});

test("duman da ortak temiz ortam işlevini kullanır", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const kaynak = fs.readFileSync(path.join(__dirname, "..", "scripts", "duman.js"), "utf8");
  assert.match(kaynak, /electronOrtami\(\{/);
});

test("başlatıcı simgenin platformdaki yerini söyler", () => {
  assert.equal(simgeYeri("win32"), "sistem tepsisi");
  assert.equal(simgeYeri("darwin"), "menü çubuğu");
  assert.equal(simgeYeri("linux"), "bildirim alanı");
});
