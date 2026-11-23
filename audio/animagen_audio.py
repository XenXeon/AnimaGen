"""AnimaGen audio helper: TTS, word alignment, visemes. Prints JSON to stdout.

  python animagen_audio.py tts --text-file script.txt --out vo.wav [--voice af_heart] [--speed 1.0]
  python animagen_audio.py align --wav vo.wav [--script-file script.txt] [--model small]
  python animagen_audio.py visemes --wav vo.wav [--script-file script.txt]

Models are looked up in ANIMAGEN_MODELS, ./models, or ../spikes/audio/models.
Runs fully offline on CPU (Kokoro ONNX, faster-whisper int8, Rhubarb).
"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def find(*candidates):
    for c in candidates:
        if c and Path(c).exists():
            return Path(c)
    return None


def models_dir():
    return find(os.environ.get("ANIMAGEN_MODELS"), HERE / "models", ROOT / "spikes" / "audio" / "models")


def out(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def fail(msg, code="E_AUDIO"):
    out({"ok": False, "error": {"code": code, "message": msg}})
    sys.exit(1)


# ---------------------------------------------------------------- TTS ------
def cmd_tts(a):
    import soundfile as sf
    from kokoro_onnx import Kokoro

    md = models_dir()
    if not md:
        fail("Kokoro model files not found (kokoro-v1.0.onnx, voices-v1.0.bin). Set ANIMAGEN_MODELS.", "E_NO_MODEL")
    text = Path(a.text_file).read_text(encoding="utf-8").strip()
    t0 = time.perf_counter()
    k = Kokoro(str(md / "kokoro-v1.0.onnx"), str(md / "voices-v1.0.bin"))
    samples, sr = k.create(text, voice=a.voice, speed=a.speed, lang=a.lang)
    sf.write(a.out, samples, sr, subtype="PCM_16")
    dur = len(samples) / sr
    out({"ok": True, "wav": str(Path(a.out).resolve()), "duration": round(dur, 3), "sampleRate": sr,
         "synthSec": round(time.perf_counter() - t0, 2), "voice": a.voice})


# -------------------------------------------------------------- align ------
NUM_WORDS = {
    "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven",
    "8": "eight", "9": "nine", "10": "ten", "11": "eleven", "12": "twelve", "13": "thirteen", "14": "fourteen",
    "15": "fifteen", "16": "sixteen", "17": "seventeen", "18": "eighteen", "19": "nineteen", "20": "twenty",
    "30": "thirty", "40": "forty", "50": "fifty", "60": "sixty", "70": "seventy", "80": "eighty", "90": "ninety",
}


def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower().replace("’", "'"))


def expand_number(tok):
    """'37' -> ['thirty', 'seven'] (0-99, enough to match typical narration)."""
    if tok in NUM_WORDS:
        return [NUM_WORDS[tok]]
    if tok.isdigit() and len(tok) == 2:
        tens, ones = tok[0] + "0", tok[1]
        return [NUM_WORDS.get(tens, tok)] + ([NUM_WORDS[ones]] if ones != "0" else [])
    return [tok]


def align_script(script_words, asr):
    """Map every script word to a time span using the ASR words.

    Matched words take the ASR timing; unmatched runs are interpolated between
    their matched neighbours, weighted by character count.
    """
    # Expand ASR numbers into words so "37" can match "thirty seven".
    asr_tokens, asr_map = [], []
    for i, w in enumerate(asr):
        parts = expand_number(norm(w["w"]))
        for j, p in enumerate(parts):
            span = (w["end"] - w["start"]) / len(parts)
            asr_tokens.append(p)
            asr_map.append((w["start"] + j * span, w["start"] + (j + 1) * span, w["p"]))
    sw = [norm(w) for w in script_words]
    times = [None] * len(sw)
    sm = difflib.SequenceMatcher(a=sw, b=asr_tokens, autojunk=False)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            s, e, p = asr_map[blk.b + k]
            times[blk.a + k] = (s, e, p)
    # Interpolate gaps.
    n = len(sw)
    i = 0
    total_end = asr[-1]["end"] if asr else 0.0
    while i < n:
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        left = times[i - 1][1] if i > 0 else (times[j][0] if j < n else 0.0)
        right = times[j][0] if j < n else max(left, total_end)
        chars = [max(1, len(sw[k])) for k in range(i, j)]
        total = sum(chars)
        t = left
        for k, c in zip(range(i, j), chars):
            d = (right - left) * c / total if total else 0
            times[k] = (t, t + d, 0.0)
            t += d
        i = j
    return [{"w": script_words[k], "start": round(times[k][0], 3), "end": round(times[k][1], 3),
             "p": round(times[k][2], 2), "matched": times[k][2] > 0} for k in range(n)]


def cmd_align(a):
    from faster_whisper import WhisperModel

    t0 = time.perf_counter()
    model = WhisperModel(a.model, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
    segments, info = model.transcribe(a.wav, word_timestamps=True, language=a.lang[:2] if a.lang else None, beam_size=5)
    asr = []
    for seg in segments:
        for w in seg.words:
            asr.append({"w": w.word.strip(), "start": float(w.start), "end": float(w.end), "p": float(w.probability)})
    result = {"ok": True, "asrSec": round(time.perf_counter() - t0, 2), "duration": round(info.duration, 3),
              "transcript": " ".join(w["w"] for w in asr)}
    if a.script_file:
        script = Path(a.script_file).read_text(encoding="utf-8")
        script_words = script.split()
        words = align_script(script_words, asr)
        result["words"] = words
        result["matchedRatio"] = round(sum(1 for w in words if w["matched"]) / max(1, len(words)), 3)
        result["source"] = "script"
    else:
        result["words"] = [{"w": w["w"], "start": round(w["start"], 3), "end": round(w["end"], 3), "p": round(w["p"], 2), "matched": True} for w in asr]
        result["source"] = "asr"
    out(result)


# ------------------------------------------------------------ visemes ------
def cmd_visemes(a):
    rh = find(os.environ.get("RHUBARB"), HERE / "rhubarb" / "rhubarb.exe",
              *sorted((HERE / "rhubarb").glob("*/rhubarb.exe")),
              *sorted((ROOT / "spikes" / "audio" / "rhubarb").glob("*/rhubarb.exe")))
    if not rh:
        fail("rhubarb.exe not found (set RHUBARB)", "E_NO_RHUBARB")
    args = [str(rh), "-f", "json", "--machineReadable", a.wav]
    if a.script_file:
        args[1:1] = ["--dialogFile", a.script_file]
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        fail(p.stderr[-400:])
    cues = json.loads(p.stdout)["mouthCues"]
    out({"ok": True, "cues": cues})


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("tts")
    t.add_argument("--text-file", required=True)
    t.add_argument("--out", required=True)
    t.add_argument("--voice", default="af_heart")
    t.add_argument("--speed", type=float, default=1.0)
    t.add_argument("--lang", default="en-us")
    al = sub.add_parser("align")
    al.add_argument("--wav", required=True)
    al.add_argument("--script-file")
    al.add_argument("--model", default="small")
    al.add_argument("--lang", default="en")
    v = sub.add_parser("visemes")
    v.add_argument("--wav", required=True)
    v.add_argument("--script-file")
    a = ap.parse_args()
    try:
        {"tts": cmd_tts, "align": cmd_align, "visemes": cmd_visemes}[a.cmd](a)
    except SystemExit:
        raise
    except Exception as e:  # report as JSON for the CLI
        fail(f"{type(e).__name__}: {e}")


if __name__ == "__main__":
    main()
