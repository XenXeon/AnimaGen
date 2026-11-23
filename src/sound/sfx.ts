// Sound effects synthesised in code, built the way sound designers layer them: a
// transient (the first few ms), a body that says what it is, weight under ~120 Hz only
// for big hits, and a tail. Each has variants (seeded pitch and level changes) so a
// sound that repeats never sounds copied.
import { SR, Stereo, rng, noise, svf, env, mul, osc, pluck, reverb, finish, midiHz } from './dsp.js';

export type SfxCategory = 'transition' | 'ui' | 'impact' | 'riser' | 'magic' | 'counter' | 'notify' | 'foley';
export interface SfxDef { id: string; name: string; category: SfxCategory; tags: string[]; seconds: number; peakAt: number; render: (v: Variation) => Stereo }
interface Variation { r: () => number; semis: number; seed: number }

const len = (s: number) => Math.round(s * SR);
const ratio = (semis: number) => Math.pow(2, semis / 12);
const out = (s: number) => Stereo.seconds(s);

/** A noise sweep: the body of every whoosh. `shape` is the loudness over time (0..1 -> 0..1). */
function sweep(sec: number, v: Variation, f0: number, f1: number, shape: (u: number) => number, q = 1.6, stereo = 0.6): Stereo {
  const n = len(sec), s = out(sec), k = ratio(v.semis);
  const src = noise(n, v.r);
  const body = svf(src, 'bp', (i) => (f0 + (f1 - f0) * Math.pow(i / n, 1.4)) * k, q);
  const air = svf(noise(n, v.r), 'hp', 3500 * k, 0.7);
  for (let i = 0; i < n; i++) { const g = shape(i / n); body[i] *= g * 2.2; air[i] *= g * 0.25; }
  // Movement across the stereo field.
  for (let i = 0; i < n; i++) { const p = (i / n - 0.5) * stereo; const a = (p + 1) * Math.PI / 4; s.L[i] += (body[i] + air[i]) * Math.cos(a); s.R[i] += (body[i] + air[i]) * Math.sin(a); }
  return s;
}
const bell = (peak: number, sharp = 2) => (u: number) => (u < peak ? Math.pow(u / peak, sharp) : Math.pow(1 - (u - peak) / (1 - peak), 1.6));

function tone(n: number, hz: number | ((i: number) => number), a: number, d: number, shape: 'sine' | 'tri' | 'square' | 'saw' = 'sine', curve = 5) { return mul(osc(n, hz, shape), env(n, a, d, curve)); }

/** Bell/chime: inharmonic partials with their own decays. */
function bellTone(sec: number, hz: number, bright = 1): Float32Array {
  const n = len(sec), y = new Float32Array(n);
  for (const [m, g, d] of [[1, 1, 1], [2.0, 0.5 * bright, 0.6], [2.76, 0.35 * bright, 0.45], [5.4, 0.18 * bright, 0.25], [8.9, 0.08 * bright, 0.12]] as const) {
    const p = tone(n, hz * m, 0.002, sec * d, 'sine', 5);
    for (let i = 0; i < n; i++) y[i] += p[i] * g;
  }
  return y;
}
function click(n: number, r: () => number, hz = 3000, dur = 0.006) { return mul(svf(noise(n, r), 'bp', hz, 2), env(n, 0.0005, dur, 5)); }
function sub(n: number, f0: number, f1: number, d: number) { return tone(n, (i) => f1 + (f0 - f1) * Math.exp(-i / (SR * 0.06)), 0.002, d, 'sine', 4); }

const DEFS: SfxDef[] = [
  // ---- transitions -------------------------------------------------------------------------
  { id: 'whoosh', name: 'Whoosh', category: 'transition', tags: ['transition', 'swish', 'move', 'cut'], seconds: 0.7, peakAt: 0.42, render: (v) => { const s = sweep(0.7, v, 300, 2400, bell(0.6)); reverb(s, 0.15); return s; } },
  { id: 'whoosh-fast', name: 'Fast whoosh', category: 'transition', tags: ['swipe', 'quick', 'fast', 'whip'], seconds: 0.35, peakAt: 0.22, render: (v) => sweep(0.35, v, 600, 4200, bell(0.62, 1.6), 2) },
  { id: 'whoosh-deep', name: 'Deep whoosh', category: 'transition', tags: ['cinematic', 'big', 'slow'], seconds: 1.1, peakAt: 0.7, render: (v) => { const s = sweep(1.1, v, 120, 900, bell(0.64), 1.2); const n = s.length; s.add(mul(osc(n, (i) => 55 + 30 * (i / n), 'sine'), Float32Array.from({ length: n }, (_, i) => bell(0.64)(i / n) * 0.6)), 0); reverb(s, 0.25); return s; } },
  { id: 'swoosh-up', name: 'Swoosh up', category: 'transition', tags: ['rise', 'up', 'appear'], seconds: 0.5, peakAt: 0.4, render: (v) => sweep(0.5, v, 400, 5200, bell(0.8, 2.5), 2.2) },
  { id: 'swoosh-down', name: 'Swoosh down', category: 'transition', tags: ['fall', 'down', 'leave'], seconds: 0.5, peakAt: 0.15, render: (v) => sweep(0.5, v, 4200, 300, bell(0.25, 1.2), 2.2) },
  { id: 'swipe', name: 'Swipe', category: 'transition', tags: ['slide', 'paper', 'card'], seconds: 0.22, peakAt: 0.12, render: (v) => sweep(0.22, v, 1800, 6000, bell(0.5, 1.4), 1, 0.3) },
  { id: 'reverse-swell', name: 'Reverse swell', category: 'riser', tags: ['reverse', 'suck', 'into cut', 'build'], seconds: 1.0, peakAt: 0.98, render: (v) => { const s = sweep(1.0, v, 500, 3500, (u) => Math.pow(u, 3), 1.2, 0.2); reverb(s, 0.3); return s; } },

  // ---- risers ---------------------------------------------------------------------------------
  { id: 'riser', name: 'Riser', category: 'riser', tags: ['build', 'tension', 'intro', 'reveal'], seconds: 2.4, peakAt: 2.35, render: (v) => {
    const sec = 2.4, n = len(sec), s = sweep(sec, v, 250, 6000, (u) => Math.pow(u, 2.2), 1.4, 0.2), k = ratio(v.semis);
    const t = mul(osc(n, (i) => 110 * k * Math.pow(4, i / n), 'saw'), Float32Array.from({ length: n }, (_, i) => Math.pow(i / n, 2.5) * 0.18));
    s.add(svf(t, 'lp', (i) => 400 + 6000 * (i / n)), 0); reverb(s, 0.25); return s; } },
  { id: 'riser-short', name: 'Short riser', category: 'riser', tags: ['build', 'lift', 'pre-hit'], seconds: 0.9, peakAt: 0.88, render: (v) => sweep(0.9, v, 500, 5000, (u) => Math.pow(u, 2), 1.4, 0.2) },
  { id: 'downer', name: 'Downer', category: 'riser', tags: ['fall', 'drop', 'end', 'negative'], seconds: 1.2, peakAt: 0.05, render: (v) => { const n = len(1.2), s = out(1.2), k = ratio(v.semis); s.add(tone(n, (i) => 320 * k * Math.pow(0.25, i / n), 0.01, 1.0, 'tri', 2), 0, 0.6); reverb(s, 0.3); return s; } },

  // ---- impacts -------------------------------------------------------------------------------
  { id: 'impact', name: 'Impact', category: 'impact', tags: ['hit', 'land', 'title', 'reveal', 'boom'], seconds: 1.6, peakAt: 0.01, render: (v) => {
    const n = len(1.6), s = out(1.6), k = ratio(v.semis);
    s.add(click(n, v.r, 2500 * k, 0.008), 0, 0.8);
    s.add(mul(svf(noise(n, v.r), 'lp', 900 * k, 0.9), env(n, 0.001, 0.12, 5)), 0, 0.9);
    s.add(sub(n, 120 * k, 42 * k, 0.6), 0, 1.0);
    reverb(s, 0.35, 0.86); return s; } },
  { id: 'thud', name: 'Soft thud', category: 'impact', tags: ['land', 'drop', 'soft', 'place'], seconds: 0.6, peakAt: 0.01, render: (v) => { const n = len(0.6), s = out(0.6), k = ratio(v.semis); s.add(sub(n, 150 * k, 60 * k, 0.18), 0); s.add(mul(svf(noise(n, v.r), 'lp', 500, 0.8), env(n, 0.001, 0.05)), 0, 0.5); return s; } },
  { id: 'boom', name: 'Cinematic boom', category: 'impact', tags: ['trailer', 'big', 'epic', 'dramatic'], seconds: 3.2, peakAt: 0.01, render: (v) => { const n = len(3.2), s = out(3.2), k = ratio(v.semis); s.add(sub(n, 90 * k, 32 * k, 2.2), 0, 1.1); s.add(mul(svf(noise(n, v.r), 'lp', 700, 0.7), env(n, 0.002, 0.4, 4)), 0, 0.7); s.add(click(n, v.r, 1800, 0.01), 0, 0.5); reverb(s, 0.5, 0.9); return s; } },
  { id: 'punch', name: 'Punch', category: 'impact', tags: ['hit', 'punchy', 'stat', 'number'], seconds: 0.45, peakAt: 0.01, render: (v) => { const n = len(0.45), s = out(0.45), k = ratio(v.semis); s.add(sub(n, 200 * k, 70 * k, 0.12), 0); s.add(mul(svf(noise(n, v.r), 'bp', 1400 * k, 1.2), env(n, 0.001, 0.04)), 0, 0.7); return s; } },
  { id: 'glitch', name: 'Glitch', category: 'impact', tags: ['digital', 'tech', 'error', 'stutter'], seconds: 0.5, peakAt: 0.05, render: (v) => { const n = len(0.5), s = out(0.5); let i = 0; while (i < n) { const seg = Math.round(SR * (0.01 + v.r() * 0.04)); const f = 200 + v.r() * 3000; const p = mul(osc(seg, f, v.r() < 0.5 ? 'square' : 'saw'), env(seg, 0.001, 0.02, 2)); s.add(p, i, 0.35 * (1 - i / n), v.r() * 2 - 1); i += seg + Math.round(SR * v.r() * 0.02); } return s; } },

  // ---- UI --------------------------------------------------------------------------------------
  { id: 'pop', name: 'Pop', category: 'ui', tags: ['appear', 'bubble', 'icon', 'entrance'], seconds: 0.25, peakAt: 0.01, render: (v) => { const n = len(0.25), s = out(0.25), k = ratio(v.semis); s.add(tone(n, (i) => (260 + 520 * Math.exp(-i / (SR * 0.012))) * k, 0.001, 0.06, 'sine', 4), 0, 0.9); s.add(click(n, v.r, 4000, 0.003), 0, 0.3); return s; } },
  { id: 'pop-soft', name: 'Soft pop', category: 'ui', tags: ['appear', 'gentle', 'label'], seconds: 0.25, peakAt: 0.01, render: (v) => { const n = len(0.25), s = out(0.25), k = ratio(v.semis); s.add(tone(n, (i) => (330 + 260 * Math.exp(-i / (SR * 0.02))) * k, 0.002, 0.08, 'sine', 4), 0, 0.8); return s; } },
  { id: 'bubble', name: 'Bubble', category: 'ui', tags: ['water', 'playful', 'blob'], seconds: 0.2, peakAt: 0.02, render: (v) => { const n = len(0.2), s = out(0.2), k = ratio(v.semis); s.add(tone(n, (i) => (400 + 900 * (i / n)) * k, 0.002, 0.05, 'sine', 3), 0, 0.8); return s; } },
  { id: 'click', name: 'Click', category: 'ui', tags: ['button', 'select', 'cursor', 'tap'], seconds: 0.08, peakAt: 0.002, render: (v) => { const n = len(0.08), s = out(0.08), k = ratio(v.semis); s.add(click(n, v.r, 3200 * k, 0.004), 0, 1); s.add(tone(n, 2000 * k, 0.0005, 0.01), 0, 0.3); return s; } },
  { id: 'tick', name: 'Tick', category: 'counter', tags: ['count', 'clock', 'step', 'number'], seconds: 0.05, peakAt: 0.001, render: (v) => { const n = len(0.05), s = out(0.05), k = ratio(v.semis); s.add(tone(n, 4200 * k, 0.0003, 0.008, 'sine'), 0, 0.8); s.add(click(n, v.r, 6000, 0.002), 0, 0.4); return s; } },
  { id: 'tap', name: 'Wood tap', category: 'ui', tags: ['wood', 'block', 'step', 'list'], seconds: 0.15, peakAt: 0.002, render: (v) => { const n = len(0.15), s = out(0.15), k = ratio(v.semis); s.add(mul(svf(noise(n, v.r), 'bp', 1150 * k, 8), env(n, 0.0005, 0.04, 5)), 0, 2.4); return s; } },
  { id: 'toggle', name: 'Toggle', category: 'ui', tags: ['switch', 'on', 'check'], seconds: 0.18, peakAt: 0.002, render: (v) => { const n = len(0.18), s = out(0.18), k = ratio(v.semis); s.add(click(n, v.r, 2600 * k, 0.003), 0); s.add(click(n, v.r, 3400 * k, 0.003), Math.round(SR * 0.06), 0.8); return s; } },
  { id: 'typing', name: 'Typing', category: 'foley', tags: ['keyboard', 'type', 'code', 'text'], seconds: 1.2, peakAt: 0.02, render: (v) => { const n = len(1.2), s = out(1.2); let t = 0; while (t < n - SR * 0.05) { const m = len(0.05); s.add(click(m, v.r, 1800 + v.r() * 1800, 0.006), t, 0.5 + v.r() * 0.4, v.r() * 0.6 - 0.3); t += Math.round(SR * (0.06 + v.r() * 0.09)); } return s; } },

  // ---- notify ----------------------------------------------------------------------------------
  { id: 'ding', name: 'Ding', category: 'notify', tags: ['bell', 'correct', 'fact', 'highlight'], seconds: 1.4, peakAt: 0.003, render: (v) => { const s = out(1.4); s.add(bellTone(1.4, midiHz(88 + v.semis)), 0, 0.5); reverb(s, 0.25); return s; } },
  { id: 'chime-up', name: 'Chime up', category: 'notify', tags: ['success', 'positive', 'end', 'done'], seconds: 1.6, peakAt: 0.003, render: (v) => { const s = out(1.6); [76, 80, 83, 88].forEach((m, i) => s.add(bellTone(1.2, midiHz(m + v.semis), 0.7), Math.round(SR * 0.07 * i), 0.32, (i - 1.5) * 0.3)); reverb(s, 0.3); return s; } },
  { id: 'success', name: 'Success', category: 'notify', tags: ['positive', 'win', 'complete', 'check'], seconds: 0.9, peakAt: 0.003, render: (v) => { const s = out(0.9); [[79, 0], [86, 0.11]].forEach(([m, t]) => s.add(tone(len(0.6), midiHz(m + v.semis), 0.003, 0.35, 'tri'), Math.round(SR * t), 0.45)); reverb(s, 0.2); return s; } },
  { id: 'error', name: 'Error', category: 'notify', tags: ['wrong', 'negative', 'fail', 'warning', 'myth'], seconds: 0.6, peakAt: 0.003, render: (v) => { const s = out(0.6); [[58, 0], [54, 0.14]].forEach(([m, t]) => s.add(svf(tone(len(0.3), midiHz(m + v.semis), 0.003, 0.2, 'square'), 'lp', 1800), Math.round(SR * t), 0.3)); return s; } },
  { id: 'marimba', name: 'Marimba notify', category: 'notify', tags: ['friendly', 'info', 'tip'], seconds: 0.8, peakAt: 0.003, render: (v) => { const s = out(0.8); [[72, 0], [79, 0.1]].forEach(([m, t]) => { const n = len(0.6), hz = midiHz(m + v.semis); const p = tone(n, hz, 0.001, 0.25); const o = tone(n, hz * 4, 0.001, 0.05); for (let i = 0; i < n; i++) p[i] += o[i] * 0.3; s.add(p, Math.round(SR * t), 0.6); }); reverb(s, 0.15); return s; } },
  { id: 'coin', name: 'Coin', category: 'notify', tags: ['money', 'cost', 'price', 'reward'], seconds: 0.5, peakAt: 0.003, render: (v) => { const s = out(0.5); [[83, 0], [88, 0.07]].forEach(([m, t]) => s.add(tone(len(0.35), midiHz(m + v.semis), 0.001, 0.2, 'square'), Math.round(SR * t), 0.18)); return s; } },

  // ---- magic -------------------------------------------------------------------------------------
  { id: 'sparkle', name: 'Sparkle', category: 'magic', tags: ['shine', 'new', 'idea', 'magic', 'star'], seconds: 1.3, peakAt: 0.05, render: (v) => { const s = out(1.3); for (let g = 0; g < 14; g++) { const t = v.r() * 0.8; s.add(bellTone(0.4, midiHz(90 + Math.floor(v.r() * 14) + v.semis), 0.5), Math.round(SR * t), 0.12 * (1 - t), v.r() * 1.6 - 0.8); } reverb(s, 0.4); return s; } },
  { id: 'shimmer', name: 'Shimmer', category: 'magic', tags: ['glow', 'soft', 'dream', 'reveal'], seconds: 2.0, peakAt: 0.9, render: (v) => { const sec = 2, n = len(sec), s = out(sec); for (const m of [84, 88, 91, 96]) { const p = mul(osc(n, midiHz(m + v.semis), 'sine'), Float32Array.from({ length: n }, (_, i) => Math.sin(Math.PI * i / n) * (0.6 + 0.4 * Math.sin(i / SR * 30 + m)))); s.add(p, 0, 0.08, (m - 90) / 10); } reverb(s, 0.5); return s; } },

  // ---- foley -------------------------------------------------------------------------------------
  { id: 'shutter', name: 'Camera shutter', category: 'foley', tags: ['photo', 'snapshot', 'capture'], seconds: 0.25, peakAt: 0.002, render: (v) => { const n = len(0.25), s = out(0.25); s.add(mul(svf(noise(n, v.r), 'bp', 2500, 1.5), env(n, 0.0005, 0.02)), 0); s.add(mul(svf(noise(n, v.r), 'bp', 1800, 1.5), env(n, 0.0005, 0.03)), Math.round(SR * 0.09), 0.8); return s; } },
  { id: 'page', name: 'Page turn', category: 'foley', tags: ['paper', 'book', 'next', 'document'], seconds: 0.5, peakAt: 0.2, render: (v) => sweep(0.5, v, 2500, 5500, bell(0.4, 1.2), 0.8, 0.5) },
  { id: 'heartbeat', name: 'Heartbeat', category: 'foley', tags: ['heart', 'body', 'health', 'pulse', 'tension'], seconds: 1.0, peakAt: 0.01, render: (v) => { const n = len(1.0), s = out(1.0), k = ratio(v.semis); s.add(sub(len(0.3), 80 * k, 45 * k, 0.12), 0, 1); s.add(sub(len(0.3), 70 * k, 40 * k, 0.1), Math.round(SR * 0.22), 0.7); return s; } },
  { id: 'string-pluck', name: 'String pluck', category: 'notify', tags: ['gentle', 'step', 'list', 'organic'], seconds: 1.0, peakAt: 0.003, render: (v) => { const s = out(1.0); s.add(svf(pluck(len(1.0), midiHz(67 + v.semis), v.r, 0.4, 0.995), 'lp', 3000), 0, 0.7); reverb(s, 0.2); return s; } },
];

export const SFX: Record<string, SfxDef> = Object.fromEntries(DEFS.map((d) => [d.id, d]));
export const SFX_LIST = DEFS;

/** Render one take. Variant 0 is the reference; others shift pitch up to ±1.5 semitones. */
export function renderSfx(id: string, variant = 0): Stereo {
  const d = SFX[id];
  if (!d) throw new Error(`unknown sound effect "${id}"`);
  const r = rng(7919 * (variant + 1) + id.length * 104729 + [...id].reduce((a, c) => a + c.charCodeAt(0), 0));
  const semis = variant === 0 ? 0 : (r() * 3 - 1.5);
  return finish(d.render({ r, semis, seed: variant }), 0.89, 2);
}
