// A small composer for background music, synthesised offline. It writes the way a media
// composer does: a motif first, varied rather than looped; chords that move (with voice
// leading); one part moving in 8ths or 16ths; humanised timing and velocity; an intro,
// sections that lift and settle, and a "button" (a final chord on the end card) instead
// of a fade. Each mood has its own key, progression, instruments and groove.
import { SR, Stereo, rng, noise, svf, env, mul, osc, pluck, reverb, finish, midiHz } from './dsp.js';

type Lead = 'piano' | 'marimba' | 'pluck' | 'bell' | 'synth' | 'epiano' | 'none';
type Chords = 'pad' | 'piano' | 'strings' | 'epiano' | 'none';
type Bass = 'round' | 'pluck' | 'sub' | 'none';
type Drums = 'none' | 'soft' | 'pop' | 'four' | 'lofi' | 'toms' | 'tech';
export interface Mood {
  id: string; name: string; blurb: string; bpm: [number, number]; mode: 'major' | 'minor' | 'dorian' | 'lydian';
  key: number; prog: number[]; lead: Lead; chords: Chords; bass: Bass; drums: Drums; arp: 'none' | '8' | '16'; swing?: number; wet: number; seventh?: boolean; barsPerChord?: number;
}

export const MOODS: Record<string, Mood> = {
  calm: { id: 'calm', name: 'Calm explainer', blurb: 'Warm piano and soft pulse. Good default for explainers.', bpm: [82, 96], mode: 'major', key: 62, prog: [0, 4, 5, 3], lead: 'piano', chords: 'pad', bass: 'round', drums: 'soft', arp: '8', wet: 0.3 },
  curious: { id: 'curious', name: 'Curious', blurb: 'Plucked strings and marimba, light and inquisitive. Science, how-it-works.', bpm: [96, 112], mode: 'lydian', key: 65, prog: [0, 1, 5, 4], lead: 'marimba', chords: 'piano', bass: 'pluck', drums: 'pop', arp: '8', wet: 0.22 },
  upbeat: { id: 'upbeat', name: 'Upbeat', blurb: 'Bright pop groove. Products, promos, tips.', bpm: [112, 124], mode: 'major', key: 64, prog: [5, 3, 0, 4], lead: 'pluck', chords: 'epiano', bass: 'pluck', drums: 'four', arp: '16', wet: 0.18 },
  inspiring: { id: 'inspiring', name: 'Inspiring', blurb: 'Piano and strings that build. Stories, missions, big ideas.', bpm: [92, 104], mode: 'major', key: 60, prog: [0, 4, 5, 3], lead: 'piano', chords: 'strings', bass: 'round', drums: 'toms', arp: '8', wet: 0.35, barsPerChord: 1 },
  tech: { id: 'tech', name: 'Tech', blurb: 'Synth arpeggios and a tight beat. Software, AI, data.', bpm: [104, 118], mode: 'minor', key: 57, prog: [0, 5, 2, 6], lead: 'synth', chords: 'pad', bass: 'sub', drums: 'tech', arp: '16', wet: 0.22 },
  dramatic: { id: 'dramatic', name: 'Dramatic', blurb: 'Minor strings, low piano and drums. History, warnings, mysteries.', bpm: [76, 88], mode: 'minor', key: 57, prog: [0, 5, 2, 6], lead: 'piano', chords: 'strings', bass: 'sub', drums: 'toms', arp: '8', wet: 0.4, barsPerChord: 1 },
  playful: { id: 'playful', name: 'Playful', blurb: 'Bouncy marimba and claps. Kids, fun facts, light topics.', bpm: [116, 128], mode: 'major', key: 67, prog: [0, 3, 4, 0], lead: 'marimba', chords: 'piano', bass: 'pluck', drums: 'pop', arp: '8', swing: 0.12, wet: 0.15 },
  lofi: { id: 'lofi', name: 'Lo-fi', blurb: 'Dusty electric piano and a lazy beat. Study, relaxed, personal.', bpm: [74, 84], mode: 'major', key: 62, prog: [1, 4, 0, 5], lead: 'epiano', chords: 'epiano', bass: 'round', drums: 'lofi', arp: 'none', swing: 0.18, wet: 0.25, seventh: true },
  gentle: { id: 'gentle', name: 'Gentle and caring', blurb: 'Sparse piano and warm pad. Health, sensitive or serious topics.', bpm: [66, 76], mode: 'major', key: 60, prog: [0, 3, 5, 4], lead: 'piano', chords: 'pad', bass: 'round', drums: 'none', arp: 'none', wet: 0.45, barsPerChord: 1 },
  wonder: { id: 'wonder', name: 'Wonder', blurb: 'Bells and shimmering pads. Space, nature, discovery.', bpm: [84, 96], mode: 'lydian', key: 62, prog: [0, 1, 0, 4], lead: 'bell', chords: 'pad', bass: 'round', drums: 'soft', arp: '8', wet: 0.5 },
};

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11] };

interface Note { t: number; dur: number; midi: number; vel: number; inst: string; pan?: number }

// ---- instruments ---------------------------------------------------------------------------------
function voice(n: Note, r: () => number): Float32Array {
  const sec = n.dur, hz = midiHz(n.midi), v = n.vel;
  const tail = (s: number) => Math.round((sec + s) * SR);
  switch (n.inst) {
    case 'piano': {
      const len = tail(Math.min(2.5, 1.2 + (72 - n.midi) * 0.03)), y = new Float32Array(len);
      const d = Math.max(0.4, 2.2 - (n.midi - 48) * 0.03);
      [[1, 1], [2, 0.42], [3, 0.2], [4, 0.12], [5, 0.06]].forEach(([m, g], k) => { const p = mul(osc(len, hz * m * (1 + 0.0007 * k * k)), env(len, 0.002, d / (1 + k * 0.6), 4)); for (let i = 0; i < len; i++) y[i] += p[i] * g; });
      const rel = Math.round(sec * SR);
      for (let i = rel; i < len; i++) y[i] *= Math.exp(-(i - rel) / (SR * 0.25));
      return y.map((x) => x * v * 0.5);
    }
    case 'epiano': {
      const len = tail(0.8), y = new Float32Array(len), e = env(len, 0.003, sec + 0.6, 3), ie = env(len, 0.001, 0.25, 4);
      let pc = 0, pm = 0;
      for (let i = 0; i < len; i++) { pm += hz / SR; pc += (hz + Math.sin(2 * Math.PI * pm) * hz * 1.6 * ie[i]) / SR; y[i] = Math.sin(2 * Math.PI * pc) * e[i] * (1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * i / SR)); }
      return y.map((x) => x * v * 0.38);
    }
    case 'marimba': {
      const len = tail(0.4), y = mul(osc(len, hz), env(len, 0.001, 0.35, 5)), o = mul(osc(len, hz * 3.93), env(len, 0.001, 0.06, 5));
      for (let i = 0; i < len; i++) y[i] = (y[i] + o[i] * 0.35) * v * 0.55;
      return y;
    }
    case 'pluck': return mul(svf(pluck(tail(0.5), hz, r, 0.45, 0.994), 'lp', 3500), env(tail(0.5), 0.001, sec + 0.4, 2)).map((x) => x * v * 0.7);
    case 'bell': {
      const len = tail(1.6), y = new Float32Array(len);
      for (const [m, g, d] of [[1, 1, 1.4], [2, 0.3, 0.7], [3.01, 0.18, 0.4], [4.2, 0.08, 0.2]] as const) { const p = mul(osc(len, hz * m), env(len, 0.002, d, 5)); for (let i = 0; i < len; i++) y[i] += p[i] * g; }
      return y.map((x) => x * v * 0.3);
    }
    case 'synth': { const len = tail(0.2), saw = osc(len, hz, 'saw'), e = env(len, 0.004, sec * 0.8 + 0.1, 3); return mul(svf(saw, 'lp', (i) => 700 + 2600 * e[i], 1.3), e).map((x) => x * v * 0.3); }
    case 'pad': case 'strings': {
      const att = n.inst === 'pad' ? 0.6 : 0.25, rel = n.inst === 'pad' ? 1.2 : 0.6, len = tail(rel), y = new Float32Array(len);
      for (const det of [-0.12, 0, 0.11]) { const vib = n.inst === 'strings' ? (i: number) => hz * Math.pow(2, (det + 0.08 * Math.sin(2 * Math.PI * 5.2 * i / SR)) / 12) : hz * Math.pow(2, det / 12); const s = osc(len, vib, 'saw', r()); for (let i = 0; i < len; i++) y[i] += s[i]; }
      const f = svf(y, 'lp', n.inst === 'pad' ? 1100 : 2400, 0.7);
      const a = att * SR, hold = sec * SR;
      for (let i = 0; i < len; i++) f[i] *= (i < a ? i / a : 1) * (i > hold ? Math.exp(-(i - hold) / (rel * SR / 4)) : 1) * v * (n.inst === 'pad' ? 0.11 : 0.13);
      return f;
    }
    case 'bass-round': { const len = tail(0.15), y = osc(len, hz), s = svf(osc(len, hz, 'saw'), 'lp', 420); const e = env(len, 0.006, sec + 0.1, 2); for (let i = 0; i < len; i++) y[i] = (y[i] * 0.8 + s[i] * 0.3) * e[i] * v * 0.6; return y; }
    case 'bass-pluck': return mul(svf(pluck(tail(0.2), hz, r, 0.3, 0.996), 'lp', 900), env(tail(0.2), 0.001, sec, 2)).map((x) => x * v * 0.9);
    case 'bass-sub': { const len = tail(0.1), e = env(len, 0.005, sec + 0.05, 1.5); return mul(osc(len, hz), e).map((x) => Math.tanh(x * 1.6) * v * 0.55); }
    // drums
    case 'kick': { const len = Math.round(0.4 * SR); return mul(osc(len, (i) => 46 + 110 * Math.exp(-i / (SR * 0.03))), env(len, 0.001, 0.28, 3)).map((x) => x * v * 0.95); }
    case 'snare': { const len = Math.round(0.25 * SR), nz = mul(svf(noise(len, r), 'bp', 1900, 0.8), env(len, 0.001, 0.12, 4)), t = mul(osc(len, 190), env(len, 0.001, 0.06)); for (let i = 0; i < len; i++) nz[i] = (nz[i] * 1.2 + t[i] * 0.5) * v * 0.45; return nz; }
    case 'clap': { const len = Math.round(0.3 * SR), y = new Float32Array(len); for (const o of [0, 0.011, 0.023]) { const b = mul(svf(noise(len, r), 'bp', 1300, 1.2), env(len, 0.0005, 0.03 + (o > 0.02 ? 0.12 : 0), 4)); const off = Math.round(o * SR); for (let i = 0; i + off < len; i++) y[i + off] += b[i]; } return y.map((x) => x * v * 0.5); }
    case 'hat': { const len = Math.round(0.06 * SR); return mul(svf(noise(len, r), 'hp', 7500, 0.8), env(len, 0.0005, 0.03, 4)).map((x) => x * v * 0.28); }
    case 'shaker': { const len = Math.round(0.09 * SR); return mul(svf(noise(len, r), 'bp', 6000, 1), env(len, 0.012, 0.04, 4)).map((x) => x * v * 0.22); }
    case 'tom': { const len = Math.round(0.6 * SR); return mul(osc(len, (i) => 72 + 60 * Math.exp(-i / (SR * 0.05))), env(len, 0.001, 0.4, 3)).map((x) => x * v * 0.8); }
    case 'rim': { const len = Math.round(0.08 * SR); return mul(svf(noise(len, r), 'bp', 1700, 6), env(len, 0.0005, 0.015, 5)).map((x) => x * v * 1.4); }
    default: return new Float32Array(1);
  }
}

// ---- writing ---------------------------------------------------------------------------------------
const DRUMS: Record<Exclude<Drums, 'none'>, Record<string, number[]>> = {
  soft: { kick: [1, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0, 0, 0, 0, 0], shaker: [0, 0, 0.6, 0, 0, 0, 0.6, 0, 0, 0, 0.6, 0, 0, 0, 0.6, 0], rim: [0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0] },
  pop: { kick: [1, 0, 0, 0, 0, 0, 0.5, 0, 0.8, 0, 0, 0, 0, 0, 0, 0], clap: [0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.8, 0, 0, 0], hat: [0.5, 0, 0.4, 0, 0.5, 0, 0.4, 0, 0.5, 0, 0.4, 0, 0.5, 0, 0.4, 0.3] },
  four: { kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], clap: [0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.8, 0, 0, 0], hat: [0, 0, 0.6, 0, 0, 0, 0.6, 0, 0, 0, 0.6, 0, 0, 0, 0.6, 0], shaker: [0.3, 0.2, 0, 0.2, 0.3, 0.2, 0, 0.2, 0.3, 0.2, 0, 0.2, 0.3, 0.2, 0, 0.2] },
  lofi: { kick: [1, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0.8, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0], hat: [0.4, 0, 0.3, 0, 0.4, 0, 0.3, 0, 0.4, 0, 0.3, 0, 0.4, 0, 0.3, 0] },
  toms: { kick: [1, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0], tom: [0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0, 0, 0, 0.7, 0, 0.5, 0], shaker: [0, 0, 0.4, 0, 0, 0, 0.4, 0, 0, 0, 0.4, 0, 0, 0, 0.4, 0] },
  tech: { kick: [1, 0, 0, 0, 0, 0, 0, 0.6, 0.9, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.8, 0, 0, 0.3], hat: [0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.4] },
};

export interface ScoreOptions { mood: string; seconds: number; endCue?: number; seed?: number; bpm?: number; avgShot?: number; intro?: boolean }
export interface Score { notes: Note[]; bpm: number; bars: number; barSec: number; button: number; mood: Mood; seconds: number }

/** Tempo from the cut: short shots want a quicker pulse, long ones a slower one (inside the mood's range). */
export function tempoFor(m: Mood, avgShot?: number): number {
  if (!avgShot) return Math.round((m.bpm[0] + m.bpm[1]) / 2);
  const u = Math.max(0, Math.min(1, (6 - avgShot) / 4)); // 2 s shots -> top of range, 6 s+ -> bottom
  return Math.round(m.bpm[0] + (m.bpm[1] - m.bpm[0]) * u);
}

export function compose(o: ScoreOptions): Score {
  const m = MOODS[o.mood] ?? MOODS.calm;
  const r = rng(o.seed ?? 20261123);
  const bpm = o.bpm ?? tempoFor(m, o.avgShot);
  const beat = 60 / bpm, barSec = beat * 4, step = beat / 4;
  const scale = SCALES[m.mode];
  const deg = (d: number, oct = 0) => m.key + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
  const button = Math.min(o.endCue ?? o.seconds - 2.5, o.seconds - 0.5);
  // Bars until the button; the button lands on a downbeat by nudging tempo-free: the last bar is cut short.
  const bars = Math.max(2, Math.ceil(button / barSec)); // the last bar may be partial: it's cut at the button
  const notes: Note[] = [];
  const hum = () => (r() - 0.5) * 0.016; // ±8 ms
  const vel = (base: number) => Math.max(0.3, Math.min(1, base + (r() - 0.5) * 0.25));
  const bpc = m.barsPerChord ?? 1;
  const chordAt = (bar: number) => m.prog[Math.floor(bar / bpc) % m.prog.length];
  // Motif: 2 bars of 8ths, 5-7 onsets, stepwise around chord tones.
  const rhythm = Array.from({ length: 16 }, (_, i) => (i === 0 || r() < 0.42 ? 1 : 0));
  const contour = Array.from({ length: 16 }, () => Math.round((r() - 0.5) * 3));
  let prevVoicing: number[] = [deg(0, -1), deg(2, -1), deg(4, -1)];
  const section = (bar: number) => (bar < 2 ? 'intro' : Math.floor((bar - 2) / 8) % 2 === 0 ? 'A' : 'B');
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * barSec, c = chordAt(bar), sec = section(bar);
    const lift = sec === 'B' ? 1 : 0;
    // Chord: voice-led (closest inversion to the previous chord).
    const tones = [c, c + 2, c + 4, ...(m.seventh ? [c + 6] : [])].map((d) => deg(d, -1));
    const voicing = tones.map((tn) => { let best = tn, bd = 99; for (const oc of [-12, 0, 12]) { const x = tn + oc; const dd = Math.min(...prevVoicing.map((p) => Math.abs(p - x))); if (dd < bd && x >= 50 && x <= 74) { bd = dd; best = x; } } return best; });
    prevVoicing = voicing;
    if (m.chords !== 'none') {
      const inst = m.chords === 'epiano' ? 'epiano' : m.chords;
      if (inst === 'pad' || inst === 'strings') { if (bar % bpc === 0) for (const v of voicing) notes.push({ t: t0, dur: barSec * bpc, midi: v, vel: vel(0.6 + lift * 0.2), inst, pan: (v - 62) / 20 }); }
      else for (const off of [0, 2.5 * beat]) for (const v of voicing) notes.push({ t: t0 + off + hum(), dur: off ? beat * 1.2 : beat * 2.2, midi: v, vel: vel(off ? 0.4 : 0.55), inst, pan: (v - 62) / 24 });
    }
    // Bass: root (and fifth on beat 3 in busier moods).
    if (m.bass !== 'none' && sec !== 'intro') {
      const root = deg(c, -2) >= 36 ? deg(c, -2) : deg(c, -1);
      notes.push({ t: t0 + hum(), dur: m.drums === 'four' || m.drums === 'tech' ? beat * 0.9 : beat * 1.8, midi: root, vel: vel(0.8), inst: `bass-${m.bass}` });
      notes.push({ t: t0 + 2 * beat + hum(), dur: beat * 1.6, midi: m.bass === 'sub' ? root : root + 7, vel: vel(0.65), inst: `bass-${m.bass}` });
      if (m.drums === 'four' || m.drums === 'tech') for (const b of [1, 3]) notes.push({ t: t0 + b * beat + beat / 2, dur: beat * 0.4, midi: root, vel: vel(0.5), inst: `bass-${m.bass}` });
    }
    // Arpeggio: the part that moves.
    if (m.arp !== 'none' && (sec !== 'intro')) {
      const sub = m.arp === '16' ? 16 : 8, pat = [0, 1, 2, 1, 2, 0, 1, 2];
      const arpTones = voicing.map((v) => v + 12);
      for (let i = 0; i < sub; i++) {
        if (sec === 'A' && m.arp === '16' && i % 2) continue;
        const sw = m.swing && i % 2 ? m.swing * (barSec / sub) : 0;
        notes.push({ t: t0 + (i * barSec) / sub + sw + hum(), dur: barSec / sub * 0.9, midi: arpTones[pat[i % pat.length] % arpTones.length], vel: vel(i % 4 === 0 ? 0.55 : 0.38), inst: m.lead === 'synth' ? 'synth' : m.lead === 'bell' ? 'bell' : 'pluck', pan: i % 2 ? 0.35 : -0.35 });
      }
    }
    // Lead motif: bars 1-2 of each 4-bar phrase state it, 3-4 answer (shifted, fragmented).
    if (m.lead !== 'none' && sec !== 'intro') {
      const phraseBar = (bar - 2) % 4;
      const answer = phraseBar >= 2;
      for (let i = 0; i < 8; i++) {
        const idx = (phraseBar % 2) * 8 + i;
        if (!rhythm[idx] || (answer && i > 5 && r() < 0.6)) continue;
        const target = c + [0, 2, 4][Math.abs(contour[idx]) % 3] + (answer ? 1 : 0) + (contour[idx] < 0 ? -2 : 0);
        const midi = deg(target, lift ? 1 : 0);
        const sw = m.swing && i % 2 ? m.swing * beat / 2 : 0;
        notes.push({ t: t0 + i * beat / 2 + sw + hum(), dur: beat * (rhythm[idx + 1] ? 0.5 : 1), midi, vel: vel(0.7 + (i === 0 ? 0.15 : 0)), inst: m.lead, pan: 0.1 });
      }
    }
    // Drums: lighter in A, full in B, none in the intro.
    if (m.drums !== 'none' && sec !== 'intro') {
      for (const [inst, pat] of Object.entries(DRUMS[m.drums])) {
        if (sec === 'A' && (inst === 'hat' || inst === 'clap' || inst === 'snare') && m.drums !== 'four' && m.drums !== 'lofi') continue;
        pat.forEach((v, i) => { if (!v) return; const sw = m.swing && i % 2 ? m.swing * step * 2 : 0; notes.push({ t: t0 + i * step + sw + hum() * 0.5, dur: step, midi: 60, vel: vel(v), inst, pan: inst === 'hat' || inst === 'shaker' ? 0.3 : 0 }); });
      }
    }
    // A small fill into each B section.
    if (m.drums !== 'none' && section(bar + 1) === 'B' && sec !== 'B') for (const i of [12, 13, 14, 15]) notes.push({ t: t0 + i * step, dur: step, midi: 60, vel: vel(0.5 + (i - 12) * 0.1), inst: m.drums === 'toms' ? 'tom' : 'snare' });
  }
  // The button: tonic chord + bass + lead on the end cue, all together, left to ring.
  const tonic = [deg(0, -1), deg(2, -1), deg(4, -1), deg(0)];
  for (const v of tonic) notes.push({ t: button, dur: 1.6, midi: v, vel: 0.75, inst: m.chords === 'none' || m.chords === 'pad' ? 'piano' : m.chords });
  if (m.bass !== 'none') notes.push({ t: button, dur: 1.6, midi: deg(0, -2) >= 36 ? deg(0, -2) : deg(0, -1), vel: 0.85, inst: `bass-${m.bass}` });
  if (m.lead !== 'none') notes.push({ t: button, dur: 1.4, midi: deg(7), vel: 0.7, inst: m.lead });
  if (m.drums !== 'none') notes.push({ t: button, dur: 0.4, midi: 60, vel: 0.9, inst: m.drums === 'toms' ? 'tom' : 'kick' });
  // Nothing else may sound after the button (cut what overhangs it, so it lands clean).
  const kept = notes.filter((n) => n.t < button - 0.02 || Math.abs(n.t - button) < 0.001).map((n) => (n.t < button && n.t + n.dur > button ? { ...n, dur: Math.max(0.05, button - n.t) } : n));
  return { notes: kept, bpm, bars, barSec, button, mood: m, seconds: o.seconds };
}

const GAIN: Record<string, number> = { piano: 0.9, epiano: 0.9, marimba: 0.8, pluck: 0.6, bell: 0.7, synth: 0.55, pad: 0.8, strings: 0.85, 'bass-round': 1, 'bass-pluck': 0.9, 'bass-sub': 0.9, kick: 0.9, snare: 0.6, clap: 0.6, hat: 0.4, shaker: 0.4, tom: 0.7, rim: 0.6 };

export function renderScore(sc: Score): Stereo {
  const s = Stereo.seconds(sc.seconds);
  const r = rng(99);
  // Dry drums and bass; everything melodic through a shared reverb send.
  const wetBus = Stereo.seconds(sc.seconds);
  for (const n of sc.notes) {
    const y = voice(n, r);
    const at = Math.round(n.t * SR), g = GAIN[n.inst] ?? 0.7;
    const dry = /^(kick|snare|clap|hat|shaker|tom|rim|bass-)/.test(n.inst);
    s.add(y, at, g, Math.max(-0.8, Math.min(0.8, n.pan ?? 0)));
    if (!dry) wetBus.add(y, at, g * 0.8, n.pan ?? 0);
  }
  // reverb() adds its tail on top of its input, so keep the input and add back only the tail.
  const dryL = wetBus.L.slice(), dryR = wetBus.R.slice();
  reverb(wetBus, sc.mood.wet * 1.6, 0.84, 0.55);
  for (let i = 0; i < s.length; i++) { s.L[i] += wetBus.L[i] - dryL[i]; s.R[i] += wetBus.R[i] - dryR[i]; }
  // A gentle high-cut on everything: synthesised highs are harsher than played ones.
  { const hc = sc.mood.id === 'lofi' ? 5200 : 9000; s.L = svf(s.L, 'lp', hc, 0.6); s.R = svf(s.R, 'lp', hc, 0.6); }
  if (sc.mood.id === 'lofi') {
    const crackle = noise(s.length, rng(5));
    for (let i = 0; i < s.length; i++) { const c = crackle[i] > 0.9993 ? crackle[i] * 0.15 : 0; s.L[i] += c + crackle[i] * 0.004; s.R[i] += c + crackle[i] * 0.004; }
  }
  // Ring-out of the button, then a short fade to silence at the very end.
  const fade = Math.round(0.6 * SR);
  for (let i = 0; i < fade; i++) { const k = 1 - i / fade, j = s.length - fade + i; if (j >= 0) { s.L[j] *= k; s.R[j] *= k; } }
  return finish(s, 0.8, 5);
}
