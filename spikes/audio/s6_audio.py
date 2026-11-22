"""S6: audio timing spike.

1. Kokoro (ONNX) TTS speed + whether the model exposes phoneme durations.
2. faster-whisper `small` int8 word timestamps on the generated voice.
3. Rhubarb Lip Sync with --dialogFile on the same audio.

Run with the venv python:  .venv/Scripts/python.exe s6_audio.py
"""
import json
import os
import subprocess
import time
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).parent
OUT = HERE.parent / "results"
OUT.mkdir(exist_ok=True)
(OUT / "audio").mkdir(exist_ok=True)

SCRIPT = (
    "Your body contains about thirty seven trillion cells. "
    "Every single one of them is running a tiny factory, building proteins, "
    "burning sugar, and copying instructions that are billions of years old. "
    "And most of the time, you never notice any of it."
)

res = {"cpu": "Ryzen 7 3750H", "threads": os.cpu_count()}

# --- 1. Kokoro -------------------------------------------------------------
import onnxruntime as ort
from kokoro_onnx import Kokoro

model_path = str(HERE / "models" / "kokoro-v1.0.onnx")
sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
res["kokoro_onnx_inputs"] = [(i.name, i.shape) for i in sess.get_inputs()]
res["kokoro_onnx_outputs"] = [(o.name, o.shape) for o in sess.get_outputs()]
del sess

t0 = time.perf_counter()
kokoro = Kokoro(model_path, str(HERE / "models" / "voices-v1.0.bin"))
res["kokoro_load_s"] = round(time.perf_counter() - t0, 2)

kokoro.create("Warm up.", voice="af_heart", speed=1.0, lang="en-us")
t0 = time.perf_counter()
samples, sr = kokoro.create(SCRIPT, voice="af_heart", speed=1.0, lang="en-us")
synth_s = time.perf_counter() - t0
audio_s = len(samples) / sr
res["kokoro_audio_s"] = round(audio_s, 2)
res["kokoro_synth_s"] = round(synth_s, 2)
res["kokoro_realtime_factor"] = round(audio_s / synth_s, 2)  # >1 means faster than realtime

wav = OUT / "audio" / "s6_voice.wav"
sf.write(wav, samples, sr, subtype="PCM_16")

try:
    res["kokoro_phonemes"] = kokoro.tokenizer.phonemize(SCRIPT, "en-us")
except Exception as e:  # API differs between versions
    res["kokoro_phonemes"] = f"n/a ({e})"

# --- 2. faster-whisper -----------------------------------------------------
from faster_whisper import WhisperModel

t0 = time.perf_counter()
wm = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=8)
res["whisper_load_s"] = round(time.perf_counter() - t0, 2)

t0 = time.perf_counter()
segments, info = wm.transcribe(str(wav), word_timestamps=True, language="en", beam_size=5)
words = []
for seg in segments:
    for w in seg.words:
        words.append({"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3), "p": round(w.probability, 2)})
asr_s = time.perf_counter() - t0
res["whisper_asr_s"] = round(asr_s, 2)
res["whisper_realtime_factor"] = round(audio_s / asr_s, 2)
res["whisper_text"] = " ".join(w["w"] for w in words)
res["whisper_word_count"] = len(words)
res["script_word_count"] = len(SCRIPT.split())
(OUT / "audio" / "s6_words.json").write_text(json.dumps(words, indent=1))

# --- 3. Rhubarb ------------------------------------------------------------
rhubarb = HERE / "rhubarb" / "Rhubarb-Lip-Sync-1.14.0-Windows" / "rhubarb.exe"
dialog = OUT / "audio" / "s6_dialog.txt"
dialog.write_text(SCRIPT)
t0 = time.perf_counter()
proc = subprocess.run(
    [str(rhubarb), "-f", "json", "--dialogFile", str(dialog), "--machineReadable", str(wav)],
    capture_output=True, text=True,
)
rb_s = time.perf_counter() - t0
res["rhubarb_s"] = round(rb_s, 2)
res["rhubarb_realtime_factor"] = round(audio_s / rb_s, 2)
res["rhubarb_exit"] = proc.returncode
try:
    cues = json.loads(proc.stdout)["mouthCues"]
    res["rhubarb_cue_count"] = len(cues)
    res["rhubarb_shapes_used"] = sorted({c["value"] for c in cues})
    res["rhubarb_first_cues"] = cues[:8]
    (OUT / "audio" / "s6_visemes.json").write_text(json.dumps(cues, indent=1))
except Exception as e:
    res["rhubarb_error"] = (proc.stderr or str(e))[-400:]

print(json.dumps(res, indent=2))
(OUT / "s6.json").write_text(json.dumps(res, indent=2))
