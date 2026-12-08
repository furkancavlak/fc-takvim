"""Bir video boru hattından Takvim'e hata yaymadan olay bildirir."""

import argparse
import json
import os
import subprocess
import sys


def bildir(takvim_cli, video, anahtar, ekler=(), kim="motor"):
    komut = ["node", takvim_cli, "olay", video, "--anahtar", anahtar, "--kim", kim, *ekler, "--json"]
    try:
        sonuc = subprocess.run(
            komut,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            timeout=5,
            check=False,
        )
        if sonuc.returncode:
            raise RuntimeError(f"çıkış {sonuc.returncode}")
        json.loads(sonuc.stdout)
    except subprocess.TimeoutExpired:
        print("UYARI: takvime yazılamadı (zaman aşımı)", file=sys.stderr)
        return False
    except FileNotFoundError:
        print("UYARI: takvime yazılamadı (komut bulunamadı)", file=sys.stderr)
        return False
    except Exception as hata:
        neden = str(hata).splitlines()[0][:80] or "bilinmeyen hata"
        print(f"UYARI: takvime yazılamadı ({neden})", file=sys.stderr)
        return False
    print(f"takvim: {anahtar}")
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("anahtar")
    parser.add_argument("ekler", nargs=argparse.REMAINDER)
    parser.add_argument("--cli", default=os.environ.get("TAKVIM_CLI", ""))
    args = parser.parse_args()
    if not args.cli:
        print("UYARI: takvime yazılamadı (TAKVIM_CLI ayarlı değil)", file=sys.stderr)
        return 0
    bildir(args.cli, args.video, args.anahtar, args.ekler)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
