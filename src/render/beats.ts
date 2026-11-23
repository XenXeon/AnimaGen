// Music analysis on the CPU, no models: onset strength from spectral flux, tempo from
// the onset curve's autocorrelation, beats by dynamic programming (a steady pulse that
// also lands on onsets), bars, per-beat energy, and the big moments (drops, stops).
import { spawn } from 'node:child_process';
import { findFfmpeg } from './ffmpeg.js';

export interface BeatMap {
  seconds: number; bpm: number; beats: number[]; downbeats: number[];
  /** Loudness (0-1) at each beat. */
  energy: number[];
  /** Sections where the energy level holds: quiet / mid / loud. */
  sections: { start: number; end: number; level: 'quiet' | 'mid' | 'loud' }[];
  /** Drops (energy jumps up), stops (it falls away) and hits (single strong onsets on a beat). */
  moments: { t: number; kind: 'drop' | 'stop' | 'hit' }[];
}

const SR = 22050, N = 1024, HOP = 256;

/** Decodes any audio (or a video's sound) to mono float samples at 22.05 kHz. */
export function decodeMono(file: string, from = 0, seconds?: number): Promise<Float32Array> {
  const { ffmpeg } = findFfmpeg();
  return new Promise((res, rej) => {
    const args = ['-v', 'error', ...(from ? ['-ss', String(from)] : []), '-i', file, ...(seconds ? ['-t', String(seconds)] : []), '-vn', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'];
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d: Buffer) => chunks.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => {
      if (code !== 0) return rej(new Error(`could not read the audio: ${err.trim().split('\n').pop()}`));
      const b = Buffer.concat(chunks);
      res(new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)).slice());
    });
  });
}

/** In-place radix-2 FFT (re, im of length N). */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k];
        const br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi; re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** Onset strength per hop (spectral flux of log magnitudes) and RMS per hop. */
export function onsetEnvelope(x: Float32Array): { onset: Float32Array; rms: Float32Array; hopSec: number } {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const onset = new Float32Array(frames), rms = new Float32Array(frames);
  const win = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  let prev = new Float64Array(N / 2);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    let e = 0;
    for (let i = 0; i < N; i++) { const v = x[o + i]; re[i] = v * win[i]; im[i] = 0; e += v * v; }
    rms[f] = Math.sqrt(e / N);
    fft(re, im);
    const mag = new Float64Array(N / 2);
    let flux = 0;
    for (let k = 1; k < N / 2; k++) { mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k])); const d = mag[k] - prev[k]; if (d > 0) flux += d; }
    onset[f] = flux;
    prev = mag;
  }
  // Remove the slow trend and normalise.
  const out = new Float32Array(frames);
  const w = 16;
  let mx = 1e-9;
  for (let f = 0; f < frames; f++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, f - w); j <= Math.min(frames - 1, f + w); j++) { s += onset[j]; c++; }
    out[f] = Math.max(0, onset[f] - s / c);
    if (out[f] > mx) mx = out[f];
  }
  for (let f = 0; f < frames; f++) out[f] /= mx;
  return { onset: out, rms, hopSec: HOP / SR };
}

/** Tempo (beat period in hops) from the onset curve's autocorrelation, biased to ~120 BPM. */
export function tempo(onset: Float32Array, hopSec: number): { bpm: number; period: number } {
  const minLag = Math.round(60 / 200 / hopSec), maxLag = Math.round(60 / 55 / hopSec);
  let best = 0, bestLag = Math.round(0.5 / hopSec);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = lag; i < onset.length; i++) s += onset[i] * onset[i - lag];
    const bpm = 60 / (lag * hopSec);
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const score = (s / (onset.length - lag)) * prior;
    if (score > best) { best = score; bestLag = lag; }
  }
  // Refine to a fractional period with a parabola around the peak.
  return { bpm: +(60 / (bestLag * hopSec)).toFixed(1), period: bestLag };
}

/** Beat times (hops) by dynamic programming: reward onsets, punish tempo drift. */
export function trackBeats(onset: Float32Array, period: number, tightness = 100): number[] {
  const n = onset.length;
  const score = new Float64Array(n), back = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) {
    let best = 0, arg = -1;
    for (let p = t - Math.round(2 * period); p <= t - Math.round(period / 2); p++) {
      if (p < 0) continue;
      const c = score[p] - tightness * Math.pow(Math.log((t - p) / period), 2);
      if (c > best || arg < 0) { best = c; arg = p; }
    }
    score[t] = onset[t] + (arg >= 0 ? Math.max(0, best) : 0);
    back[t] = arg >= 0 && best > 0 ? arg : -1;
  }
  // End on the best-scoring beat in the last period, then walk back.
  let t = n - 1, top = -Infinity;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i] > top) { top = score[i]; t = i; }
  const beats: number[] = [];
  while (t >= 0) { beats.push(t); t = back[t]; }
  return beats.reverse();
}

export async function analyzeMusic(file: string): Promise<BeatMap> {
  const x = await decodeMono(file);
  return beatMapOf(x);
}

export function beatMapOf(x: Float32Array): BeatMap {
  const { onset, rms, hopSec } = onsetEnvelope(x);
  const seconds = x.length / SR;
  if (onset.length < 32) return { seconds, bpm: 0, beats: [], downbeats: [], energy: [], sections: [], moments: [] };
  const { bpm, period } = tempo(onset, hopSec);
  const hops = trackBeats(onset, period);
  const beats = hops.map((h) => +(h * hopSec).toFixed(3));
  // Energy per beat (RMS around it), normalised.
  const eRaw = hops.map((h, i) => { const a = h, b = hops[i + 1] ?? Math.min(rms.length, h + period); let s = 0; for (let j = a; j < b; j++) s += rms[j]; return s / Math.max(1, b - a); });
  const eMax = Math.max(1e-9, ...eRaw);
  const energy = eRaw.map((v) => +(v / eMax).toFixed(3));
  // Downbeats: the bar phase (of 4) whose beats carry the most onset strength.
  let phase = 0, bestP = -1;
  for (let ph = 0; ph < 4; ph++) { let s = 0; for (let i = ph; i < hops.length; i += 4) s += onset[hops[i]] + energy[i] * 0.5; if (s > bestP) { bestP = s; phase = ph; } }
  const downbeats = beats.filter((_, i) => i % 4 === phase);
  // Sections: smooth energy over two bars, then split where its level changes.
  const level = (v: number): 'quiet' | 'mid' | 'loud' => (v < 0.4 ? 'quiet' : v < 0.7 ? 'mid' : 'loud');
  const smooth = energy.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 4); j <= Math.min(energy.length - 1, i + 3); j++) { s += energy[j]; c++; } return s / c; });
  const sections: BeatMap['sections'] = [];
  for (let i = 0; i < beats.length; i++) {
    const lv = level(smooth[i]);
    const last = sections[sections.length - 1];
    if (last && last.level === lv) last.end = beats[i + 1] ?? seconds;
    else sections.push({ start: i ? beats[i] : 0, end: beats[i + 1] ?? seconds, level: lv });
  }
  // Merge sections shorter than two bars into their neighbour.
  for (let i = sections.length - 2; i >= 0; i--) if (sections[i + 1].end - sections[i + 1].start < (8 * 60) / Math.max(1, bpm)) { sections[i].end = sections[i + 1].end; sections.splice(i + 1, 1); }
  const moments: BeatMap['moments'] = [];
  for (let i = 8; i < beats.length; i++) {
    const before = (energy.slice(i - 8, i).reduce((a, b) => a + b, 0)) / 8;
    const after = (energy.slice(i, i + 4).reduce((a, b) => a + b, 0)) / Math.max(1, Math.min(4, energy.length - i));
    const near = moments[moments.length - 1];
    if (near && beats[i] - near.t < 4) continue;
    if (energy[i] > before * 1.5 && after > before * 1.5 && after > 0.6) moments.push({ t: beats[i], kind: 'drop' });
    else if (energy[i] < before * 0.5 && after < before * 0.45 && before > 0.4) moments.push({ t: beats[i], kind: 'stop' });
    else if (onset[hops[i]] > 0.85 && energy[i] > 0.5) moments.push({ t: beats[i], kind: 'hit' });
  }
  // The tracked beats give a finer tempo than the whole-hop autocorrelation lag.
  const span = beats.length > 8 ? beats[beats.length - 1] - beats[0] : 0;
  const fine = span ? +((60 * (beats.length - 1)) / span).toFixed(1) : bpm;
  return { seconds: +seconds.toFixed(3), bpm: fine, beats, downbeats, energy, sections, moments };
}
