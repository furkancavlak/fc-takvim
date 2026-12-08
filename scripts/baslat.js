const path = require("node:path");
const { spawn } = require("node:child_process");

function electronOrtami(ortam) {
  const temiz = { ...ortam };
  delete temiz.ELECTRON_RUN_AS_NODE;
  return temiz;
}

function simgeYeri(platform) {
  if (platform === "darwin") return "menü çubuğu";
  if (platform === "win32") return "sistem tepsisi";
  return "bildirim alanı";
}

function baslat({ on = false } = {}) {
  const electron = require("electron");
  const uygulama = path.resolve(__dirname, "..");
  const cocuk = spawn(electron, [uygulama], {
    cwd: uygulama,
    env: electronOrtami(process.env),
    detached: !on,
    stdio: on ? "inherit" : "ignore",
  });
  cocuk.once("error", (hata) => {
    console.error(`Takvim açılamadı: ${hata.message}`);
    process.exitCode = 1;
  });
  if (on) {
    cocuk.once("exit", (kod, sinyal) => {
      process.exitCode = Number.isInteger(kod) ? kod : (sinyal ? 1 : 0);
    });
    return cocuk;
  }
  cocuk.unref();
  console.log(`Takvim açıldı. Simge: ${simgeYeri(process.platform)}`);
  return cocuk;
}

module.exports = { electronOrtami, simgeYeri, baslat };

if (require.main === module) baslat({ on: process.argv.includes("--on") });
