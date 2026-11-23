// Small DSP kit for synthesising sound offline: buffers, seeded noise, filters,
// envelopes, a Schroeder reverb, a soft limiter and a 16-bit WAV writer.
import { writeFileSync } from 'node:fs';

export const SR = 44100;

export class Stereo {
  L: Float32Array; R: Float32Array;
  constructor(public length: number) { this.L = new Float32Array(length); this.R = new Float32Array(length); }
  static seconds(s: number) { return new Stereo(Math.max(1, Math.round(s * SR))); }
  /** Adds a mono signal at sample offset `at` with gain and equal-power pan (-1..1). */
  add(mono: Float32Array, at: number, gain = 1, pan = 0) {
    const a = (pan + 1) * Math.PI / 4, gl = Math.cos(a) * gain, gr = Math.sin(a) * gain;
    for (let i = 0; i < mono.length; i++) { const j = at + i; if (j < 0 || j >= this.length) continue; this.L[j] += mono[i] * gl; this.R[j] += mono[i] * gr; }
  }
  peak() { let m = 0; for (let i = 0; i < this.length; i++) m = Math.max(m, Math.abs(this.L[i]), Math.abs(this.R[i])); return m; }
  scale(k: number) { for (let i = 0; i < this.length; i++) { this.L[i] *= k; this.R[i] *= k; } }
}

/** Seeded random (mulberry32). */
export function rng(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const noise = (n: number, r: () => number) => Float32Array.from({ length: n }, () => r() * 2 - 1);
export const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const dbGain = (db: number) => Math.pow(10, db / 20);

/** State-variable filter (Chamberlin), cutoff and resonance per sample allowed via functions. */
export function svf(x: Float32Array, mode: 'lp' | 'hp' | 'bp', cutoff: number | ((i: number) => number), q = 0.7): Float32Array {
  const y = new Float32Array(x.length);
  let low = 0, band = 0;
  const damp = 1 / Math.max(0.5, q);
  for (let i = 0; i < x.length; i++) {
    const fc = Math.min(SR * 0.45, Math.max(20, typeof cutoff === 'number' ? cutoff : cutoff(i)));
    const f = 2 * Math.sin((Math.PI * fc) / SR);
    // two passes for stability at high cutoffs
    for (let k = 0; k < 2; k++) { low += (f / 2) * band; const high = x[i] - low - damp * band; band += (f / 2) * high; if (k === 1) y[i] = mode === 'lp' ? low : mode === 'bp' ? band : high; }
  }
  return y;
}

/** Attack/decay envelope in seconds (exponential decay), length n. */
export function env(n: number, attack: number, decay: number, curve = 4): Float32Array {
  const e = new Float32Array(n), a = Math.max(1, attack * SR);
  for (let i = 0; i < n; i++) e[i] = i < a ? i / a : Math.exp((-curve * (i - a)) / Math.max(1, decay * SR));
  return e;
}
export const mul = (x: Float32Array, e: Float32Array) => { for (let i = 0; i < x.length; i++) x[i] *= e[i] ?? 0; return x; };

/** Oscillator with a pitch function (Hz per sample) and shape. */
export function osc(n: number, hz: number | ((i: number) => number), shape: 'sine' | 'tri' | 'saw' | 'square' = 'sine', phase0 = 0): Float32Array {
  const y = new Float32Array(n);
  let ph = phase0;
  for (let i = 0; i < n; i++) {
    const f = typeof hz === 'number' ? hz : hz(i);
    ph += f / SR; ph -= Math.floor(ph);
    y[i] = shape === 'sine' ? Math.sin(2 * Math.PI * ph) : shape === 'saw' ? 2 * ph - 1 : shape === 'square' ? (ph < 0.5 ? 1 : -1) : 1 - 4 * Math.abs(ph - 0.5);
  }
  return y;
}

/** Karplus-Strong plucked string: a burst of noise in a delay line, averaged each pass. */
export function pluck(n: number, hz: number, r: () => number, bright = 0.5, decay = 0.996): Float32Array {
  const period = Math.max(2, Math.round(SR / hz));
  const buf = noise(period, r);
  // A darker pluck starts from smoothed noise.
  for (let k = 0; k < Math.round((1 - bright) * 4); k++) for (let i = 1; i < period; i++) buf[i] = (buf[i] + buf[i - 1]) * 0.5;
  const y = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const a = buf[p], b = buf[(p + 1) % period];
    y[i] = a;
    buf[p] = (a + b) * 0.5 * decay;
    p = (p + 1) % period;
  }
  return y;
}

/** Schroeder reverb (4 combs + 2 allpasses) on a stereo buffer, wet mix added in place. */
export function reverb(s: Stereo, wet = 0.2, size = 0.82, damp = 0.35) {
  const combs = [1116, 1188, 1277, 1356], aps = [556, 441];
  for (const [ch, spread] of [[s.L, 0], [s.R, 23]] as const) {
    const out = new Float32Array(ch.length);
    for (const d0 of combs) {
      const d = d0 + spread, buf = new Float32Array(d);
      let idx = 0, lp = 0;
      for (let i = 0; i < ch.length; i++) { const y = buf[idx]; lp = y * (1 - damp) + lp * damp; buf[idx] = ch[i] + lp * size; out[i] += y; idx = (idx + 1) % d; }
    }
    for (const d0 of aps) {
      const d = d0 + spread, buf = new Float32Array(d);
      let idx = 0;
      for (let i = 0; i < out.length; i++) { const b = buf[idx]; const y = -out[i] + b; buf[idx] = out[i] + b * 0.5; out[i] = y; idx = (idx + 1) % d; }
    }
    for (let i = 0; i < ch.length; i++) ch[i] += out[i] * wet * 0.25;
  }
}

/** Soft saturation and peak normalisation to `ceiling` (linear), with short fades so nothing clicks. */
export function finish(s: Stereo, ceiling = 0.89, fadeMs = 4) {
  for (let i = 0; i < s.length; i++) { s.L[i] = Math.tanh(s.L[i] * 1.1); s.R[i] = Math.tanh(s.R[i] * 1.1); }
  const pk = s.peak();
  if (pk > 0) s.scale(ceiling / pk);
  const f = Math.round((fadeMs / 1000) * SR);
  for (let i = 0; i < f && i < s.length; i++) { const k = i / f; s.L[i] *= k; s.R[i] *= k; const j = s.length - 1 - i; s.L[j] *= k; s.R[j] *= k; }
  return s;
}

export function writeWav(file: string, s: Stereo) {
  const n = s.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s.L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s.R[i] * 32767))), 46 + i * 4);
  }
  writeFileSync(file, buf);
}
