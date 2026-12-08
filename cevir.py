import os
import sys

INDIRME = len(sys.argv) == 3 and sys.argv[1] == "--indir"
if not INDIRME:
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"


def cevir(ses_yolu, model_adi, cihaz, hesaplama):
    import av
    from faster_whisper import WhisperModel

    # PyAV's Python 3.14 build does not yet accept the optional keyword that
    # faster-whisper passes. Decoding semantics are unchanged when it is absent.
    asil_av_ac = av.open

    def uyumlu_av_ac(*args, **kwargs):
        kwargs.pop("metadata_errors", None)
        return asil_av_ac(*args, **kwargs)

    av.open = uyumlu_av_ac

    model = WhisperModel(
        model_adi,
        device=cihaz,
        compute_type=hesaplama,
        local_files_only=True,
    )
    parcalar, bilgi = model.transcribe(
        ses_yolu,
        language="tr",
        vad_filter=True,
        condition_on_previous_text=False,
    )
    vad_suresi = getattr(bilgi, "duration_after_vad", None)
    if vad_suresi is not None and vad_suresi <= 0:
        return ""
    return " ".join(parca.text.strip() for parca in parcalar if parca.text.strip()).strip()


def main():
    if INDIRME:
        from faster_whisper import WhisperModel

        WhisperModel(sys.argv[2], device="cpu", compute_type="int8", local_files_only=False)
        print(sys.argv[2])
        return
    if len(sys.argv) != 3:
        raise SystemExit(2)
    ses_yolu, model_adi = sys.argv[1:]
    if sys.platform == "darwin":
        metin = cevir(ses_yolu, model_adi, "cpu", "int8")
    else:
        try:
            metin = cevir(ses_yolu, model_adi, "cuda", "float16")
        except Exception:
            metin = cevir(ses_yolu, model_adi, "cpu", "int8")
    if not metin:
        raise SystemExit(3)
    sys.stdout.reconfigure(encoding="utf-8")
    print(metin)


if __name__ == "__main__":
    main()
