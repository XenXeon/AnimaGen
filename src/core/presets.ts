// Built-in motion presets. A motion instance in the project file names a preset,
// a target, a start cue and typed params; at evaluation time it expands into
// keyframe "channels" (and, for text, a per-unit reveal). Instances stay live;
// `bake` writes the expansion into raw tracks.
import type { EaseSpec, Keyframe, MotionInstance, SpringSpec, Word } from '../schema/types.js';
import { findWordRun, normWord } from './words.js';
import type { Tokens } from './tokens.js';
import { toFrames } from './tokens.js';
import { springSettle, impulseDuration } from './easing.js';
import { parsePath, polyline, pointAt } from './morph.js';

export type ParamType = 'number' | 'duration' | 'ease' | 'spring' | 'enum' | 'color' | 'boolean' | 'string';
export interface ParamDef { type: ParamType; default: unknown; min?: number; max?: number; options?: string[]; description?: string }

export interface Channel { prop: string; keys: Keyframe[] }

export interface TextReveal {
  unit: 'letter' | 'word' | 'line';
  start: number; // scene frame
  /** Frame when the last unit finishes. */
  end: number;
  stagger: number; // frames between units
  /** Explicit per-unit start frames (scene-relative), e.g. word times from the voiceover. Overrides start + i*stagger. */
  starts?: number[];
  dur: number; // frames per unit
  ease: EaseSpec;
  mode: 'in' | 'out';
  from: { opacity?: number; dx?: number; dy?: number; scale?: number; blur?: number };
  /** Clip each unit to its line box (mask reveal). */
  mask?: boolean;
}

export interface Expansion {
  channels: Channel[];
  reveal?: TextReveal;
  span: [number, number];
  /** Ease specs used, for lint (role-aware checks). */
  eases: { prop: string; ease: EaseSpec; dir: 'in' | 'out' | 'move' | 'accent' | 'ambient' }[];
}

export interface ExpandCtx {
  start: number;
  fps: number;
  tokens: Tokens;
  /** Resolved base props of the target (after tokens). */
  base: Record<string, number | string | boolean>;
  targetType: string;
  params: Record<string, unknown>;
  /** Length of the scene the motion lives in (frames). */
  sceneFrames: number;
  /** Global frame where the scene starts. */
  sceneStart: number;
  /** Spoken words (global frames), for voice-synced presets. */
  words: Word[];
  /** Units count for text targets (letters/words/lines), filled by the evaluator when available. */
  units?: { letter: number; word: number; line: number };
}

export interface PresetDef {
  id: string;
  kind: 'enter' | 'exit' | 'accent' | 'move' | 'ambient' | 'hold';
  description: string;
  targets: 'any' | 'text' | 'camera';
  params: Record<string, ParamDef>;
  expand(c: ExpandCtx): Expansion;
}

const num = (v: unknown, d = 0) => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !isNaN(+v) ? +v : d);

function frames(c: ExpandCtx, key: string): number {
  return toFrames(c.tokens.resolve(c.params[key]), c.fps);
}

function unitTotal(c: ExpandCtx, unit: 'letter' | 'word' | 'line', stagger: number, dur: number) {
  const n = c.units?.[unit] ?? 1;
  return dur + Math.max(0, n - 1) * stagger;
}

/** Caps a per-unit stagger so the group's total stagger stays within motion.stagger.groupMax. */
function capStagger(c: ExpandCtx, unit: 'letter' | 'word' | 'line', stagger: number) {
  const n = c.units?.[unit] ?? 1;
  if (n <= 1) return stagger;
  const max = toFrames(c.tokens.get('motion.stagger.groupMax'), c.fps);
  if (unit === 'letter') return stagger; // letters are judged by lint (per-letter-long) instead
  return Math.max(1, Math.min(stagger, Math.floor(max / (n - 1)) || 1));
}

export const PRESETS: Record<string, PresetDef> = {};
function def(p: PresetDef) { PRESETS[p.id] = p; }

def({
  id: 'enter.scaleSettle',
  kind: 'enter',
  description: 'Hero/logo arrival: scales up from slightly small and settles on a spring while fading in.',
  targets: 'any',
  params: {
    spring: { type: 'spring', default: '{motion.spring.heavy}' },
    fromScale: { type: 'number', default: 0.92, min: 0.3, max: 1 },
    dur: { type: 'duration', default: '{motion.duration.heroReveal}' },
    fade: { type: 'duration', default: '{motion.duration.fade}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), fade = Math.min(frames(c, 'fade'), dur);
    const scale = num(c.base.scale, 1), op = num(c.base.opacity, 1);
    const spring = c.params.spring as EaseSpec;
    const springEase: EaseSpec = typeof spring === 'string' ? { spring: c.tokens.resolve(spring) as never } : spring;
    return {
      span: [s, s + dur],
      channels: [
        { prop: 'scale', keys: [{ f: s, v: scale * num(c.params.fromScale, 0.92), ease: springEase }, { f: s + dur, v: scale }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + fade, v: op }] },
      ],
      eases: [{ prop: 'scale', ease: springEase, dir: 'in' }, { prop: 'opacity', ease: '{motion.ease.fade}', dir: 'in' }],
    };
  },
});

def({
  id: 'enter.slide',
  kind: 'enter',
  description: 'Arrives from a direction with a decelerating ease. Use sparingly; vary direction and distance.',
  targets: 'any',
  params: {
    from: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'] },
    distance: { type: 'number', default: 80, min: 0, max: 2000 },
    dur: { type: 'duration', default: '{motion.duration.textIn}' },
    ease: { type: 'ease', default: '{motion.ease.enter}' },
    fade: { type: 'duration', default: '{motion.duration.fade}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), d = num(c.params.distance, 80);
    const dir = String(c.params.from);
    const axis = dir === 'left' || dir === 'right' ? 'x' : 'y';
    const sign = dir === 'left' || dir === 'up' ? -1 : 1;
    const base = num(c.base[axis], 0), ease = c.params.ease as EaseSpec;
    return {
      span: [s, s + dur],
      channels: [
        { prop: axis, keys: [{ f: s, v: base + sign * d, ease }, { f: s + dur, v: base }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + Math.min(dur, frames(c, 'fade')), v: num(c.base.opacity, 1) }] },
      ],
      eases: [{ prop: axis, ease, dir: 'in' }],
    };
  },
});

function textReveal(id: string, unit: 'letter' | 'word' | 'line', description: string, defaults: { stagger: string; dur: string; dy: number; mask?: boolean }) {
  def({
    id,
    kind: 'enter',
    description,
    targets: 'text',
    params: {
      stagger: { type: 'duration', default: defaults.stagger },
      dur: { type: 'duration', default: defaults.dur },
      ease: { type: 'ease', default: '{motion.ease.enter}' },
      dy: { type: 'number', default: defaults.dy, description: 'vertical travel in px (mask reveals use line height when 0)' },
    },
    expand(c) {
      const stagger = capStagger(c, unit, frames(c, 'stagger'));
      const dur = frames(c, 'dur');
      const ease = c.params.ease as EaseSpec;
      const end = c.start + unitTotal(c, unit, stagger, dur);
      return {
        span: [c.start, end],
        channels: [],
        reveal: { unit, start: c.start, end, stagger, dur, ease, mode: 'in', mask: defaults.mask, from: { opacity: defaults.mask ? 1 : 0, dy: num(c.params.dy, defaults.dy) } },
        eases: [{ prop: `reveal.${unit}`, ease, dir: 'in' }],
      };
    },
  });
}
textReveal('enter.maskUp', 'line', 'Each line rises from behind its own clip mask. Premium default for titles and statements.', { stagger: '{motion.stagger.line}', dur: '{motion.duration.textIn}', dy: 0, mask: true });
textReveal('enter.perWord', 'word', 'Words arrive one after another with a short rise. Good for sentences synced to voice.', { stagger: '{motion.stagger.word}', dur: '{motion.duration.textIn}', dy: 24 });
textReveal('enter.perLetter', 'letter', 'Letters arrive one by one. Short words and logos only (lint warns over 12 characters).', { stagger: '{motion.stagger.letter}', dur: '{motion.duration.textIn}', dy: 18 });

def({
  id: 'text.speak',
  kind: 'enter',
  description: 'Each word appears exactly when it is spoken (needs cues.words from `audio voiceover` or `audio align`). Voice-synced statements and captions.',
  targets: 'text',
  params: {
    fromWord: { type: 'number', default: null, description: 'index into cues.words of the first word; null = find this text in the transcript' },
    lead: { type: 'duration', default: 2, description: 'show each word this many frames before it is heard' },
    dur: { type: 'duration', default: '250ms' },
    ease: { type: 'ease', default: '{motion.ease.enter}' },
    dy: { type: 'number', default: 18 },
  },
  expand(c) {
    const words = String(c.base.text ?? '').split(/\s+/).filter(Boolean);
    let i0 = c.params.fromWord === null || c.params.fromWord === undefined ? -1 : num(c.params.fromWord);
    if (i0 < 0) {
      // Find the text in the transcript: try the first 3 words, then 2, then 1, preferring matches inside this scene.
      const sceneFirst = c.words.findIndex((w) => w.f1 >= c.sceneStart);
      for (const n of [3, 2, 1]) {
        i0 = findWordRun(c.words, words.slice(0, n), Math.max(0, sceneFirst));
        if (i0 < 0) i0 = findWordRun(c.words, words.slice(0, n));
        if (i0 >= 0) break;
      }
    }
    if (i0 < 0 || !c.words.length) throw new Error(`text.speak: "${words.slice(0, 3).join(' ')}…" not found in cues.words (run "audio voiceover" or "audio align", or set fromWord)`);
    const lead = frames(c, 'lead'), dur = frames(c, 'dur');
    const starts: number[] = [];
    words.forEach((w, k) => {
      const cue = c.words[i0 + k];
      const usable = cue && normWord(cue.text) === normWord(w);
      if (cue && (usable || k === 0)) starts.push(Math.round(cue.f0 - c.sceneStart) - lead);
      else starts.push((starts[k - 1] ?? 0) + Math.max(3, Math.round(c.fps * 0.25))); // transcript ran out / mismatch: keep a natural pace
    });
    for (let k = 1; k < starts.length; k++) starts[k] = Math.max(starts[k], starts[k - 1]);
    const ease = c.params.ease as EaseSpec;
    const end = starts[starts.length - 1] + dur;
    return {
      span: [starts[0], end],
      channels: [],
      reveal: { unit: 'word', start: starts[0], end, stagger: 0, starts, dur, ease, mode: 'in', from: { opacity: 0, dy: num(c.params.dy, 18) } },
      eases: [{ prop: 'reveal.word', ease, dir: 'in' }],
    };
  },
});

def({
  id: 'enter.trackIn',
  kind: 'enter',
  description: 'Title letter-spacing closes from wide to its resting value while fading in. Titles only.',
  targets: 'text',
  params: {
    fromEm: { type: 'number', default: 0.3, min: 0, max: 2 },
    dur: { type: 'duration', default: '{motion.duration.heroReveal}' },
    ease: { type: 'ease', default: '{motion.ease.enterSoft}' },
    fade: { type: 'duration', default: '{motion.duration.fade}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), size = num(c.base.size, 64), ls = num(c.base.letterSpacing, 0);
    const ease = c.params.ease as EaseSpec;
    return {
      span: [s, s + dur],
      channels: [
        { prop: 'letterSpacing', keys: [{ f: s, v: ls + num(c.params.fromEm, 0.3) * size, ease }, { f: s + dur, v: ls }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + Math.min(dur, frames(c, 'fade')), v: num(c.base.opacity, 1) }] },
      ],
      eases: [{ prop: 'letterSpacing', ease, dir: 'in' }],
    };
  },
});

def({
  id: 'enter.glowIn',
  kind: 'enter',
  description: 'Light blooms in: glow opacity and radius rise to the layer\'s glow effect values.',
  targets: 'any',
  params: {
    dur: { type: 'duration', default: '{motion.duration.heroReveal}' },
    ease: { type: 'ease', default: '{motion.ease.enterSoft}' },
    fromBlur: { type: 'number', default: 0, min: 0 },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    return {
      span: [s, s + dur],
      channels: [
        { prop: 'glowOpacity', keys: [{ f: s, v: 0, ease }, { f: s + dur, v: num(c.base.glowOpacity, 1) }] },
        { prop: 'glowBlur', keys: [{ f: s, v: num(c.params.fromBlur, 0), ease }, { f: s + dur, v: num(c.base.glowBlur, 40) }] },
      ],
      eases: [{ prop: 'glowOpacity', ease, dir: 'in' }],
    };
  },
});

def({
  id: 'morph.to',
  kind: 'move',
  description: 'Morphs a path into another shape (`to` = SVG path data) or a text into another text (`to` = the new words), outline to outline. For chains, set `from` to the previous target.',
  targets: 'any',
  params: {
    to: { type: 'string', default: '', description: 'target path data (path layers) or text (text layers)' },
    from: { type: 'string', default: null, description: 'optional start shape/text (defaults to the layer\'s own)' },
    mode: { type: 'enum', default: 'magic', options: ['magic', 'outline'], description: 'text only: magic = shared letters glide, others shrink/grow (clean); outline = glyph outlines melt' },
    dur: { type: 'duration', default: '{motion.duration.heroReveal}' },
    ease: { type: 'ease', default: '{motion.ease.move}' },
  },
  expand(c) {
    if (c.targetType !== 'path' && c.targetType !== 'text') throw new Error('morph.to needs a path or text layer');
    const to = String(c.params.to ?? '');
    if (!to) throw new Error('morph.to needs params.to (path data or text)');
    const s = c.start, dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    const ch: Channel[] = [
      { prop: 'morphTo', keys: [{ f: s, v: to, ease: 'hold' }] },
      { prop: 'morph', keys: [{ f: s, v: 0, ease }, { f: s + dur, v: 1 }] },
    ];
    if (c.targetType === 'text' && c.params.mode === 'outline') ch.push({ prop: 'morphMode', keys: [{ f: s, v: 'outline', ease: 'hold' }] });
    if (c.params.from) ch.push({ prop: 'morphFrom', keys: [{ f: s, v: String(c.params.from), ease: 'hold' }] });
    return { span: [s, s + dur], channels: ch, eases: [{ prop: 'morph', ease, dir: 'move' }] };
  },
});

def({
  id: 'exit.default',
  kind: 'exit',
  description: 'Leaves faster than it arrived: accelerating ease, slight shrink, fade out.',
  targets: 'any',
  params: {
    dur: { type: 'duration', default: '{motion.duration.fade}' },
    ease: { type: 'ease', default: '{motion.ease.exit}' },
    toScale: { type: 'number', default: 0.96, min: 0, max: 2 },
    dy: { type: 'number', default: 0 },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    const scale = num(c.base.scale, 1), y = num(c.base.y, 0), dy = num(c.params.dy, 0);
    const ch: Channel[] = [
      { prop: 'opacity', keys: [{ f: s, v: num(c.base.opacity, 1), ease }, { f: s + dur, v: 0 }] },
      { prop: 'scale', keys: [{ f: s, v: scale, ease }, { f: s + dur, v: scale * num(c.params.toScale, 0.96) }] },
    ];
    if (dy) ch.push({ prop: 'y', keys: [{ f: s, v: y, ease }, { f: s + dur, v: y + dy }] });
    return { span: [s, s + dur], channels: ch, eases: [{ prop: 'scale', ease, dir: 'out' }] };
  },
});

def({
  id: 'exit.text',
  kind: 'exit',
  description: 'Text leaves unit by unit (words by default), faster than it arrived.',
  targets: 'text',
  params: {
    unit: { type: 'enum', default: 'word', options: ['letter', 'word', 'line'] },
    stagger: { type: 'duration', default: '{motion.stagger.item}' },
    dur: { type: 'duration', default: '{motion.duration.fade}' },
    ease: { type: 'ease', default: '{motion.ease.exit}' },
    dy: { type: 'number', default: -16 },
  },
  expand(c) {
    const unit = (c.params.unit as 'letter' | 'word' | 'line') ?? 'word';
    const stagger = capStagger(c, unit, frames(c, 'stagger')), dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    const end = c.start + unitTotal(c, unit, stagger, dur);
    return {
      span: [c.start, end],
      channels: [],
      reveal: { unit, start: c.start, end, stagger, dur, ease, mode: 'out', from: { opacity: 0, dy: num(c.params.dy, -16) } },
      eases: [{ prop: `reveal.${unit}`, ease, dir: 'out' }],
    };
  },
});

/** Resolves a spring param (token alias or object) to {ratio, stiffness}. */
function springParam(c: ExpandCtx, key: string): SpringSpec {
  const v = c.tokens.resolve(c.params[key]) as SpringSpec | { spring: SpringSpec };
  return 'spring' in v ? v.spring : v;
}

/** Duration param that defaults to the spring's natural settle time when null. */
function springFrames(c: ExpandCtx, key: string, spring: SpringSpec, kind: 'spring' | 'impulse'): number {
  const v = c.params[key];
  if (v !== null && v !== undefined && v !== 'natural') return frames(c, key);
  const secs = kind === 'spring' ? springSettle(spring, 0.002) : impulseDuration(spring);
  return Math.max(4, Math.min(90, Math.round(secs * c.fps)));
}

def({
  id: 'accent.pop',
  kind: 'accent',
  description: 'A springy scale kick that rings and settles (one continuous damped spring). Icons and accents, never body text.',
  targets: 'any',
  params: {
    peak: { type: 'number', default: 1.15, min: 1, max: 2, description: 'scale multiplier at the first peak' },
    spring: { type: 'spring', default: '{motion.spring.pop}' },
    dur: { type: 'duration', default: null, description: 'null = natural spring timing' },
  },
  expand(c) {
    const s = c.start, sp = springParam(c, 'spring'), dur = springFrames(c, 'dur', sp, 'impulse');
    const scale = num(c.base.scale, 1);
    const ease: EaseSpec = { impulse: { ...sp, amp: scale * (num(c.params.peak, 1.15) - 1) } };
    return {
      span: [s, s + dur],
      channels: [{ prop: 'scale', keys: [{ f: s, v: scale, ease }, { f: s + dur, v: scale }] }],
      eases: [{ prop: 'scale', ease, dir: 'accent' }],
    };
  },
});

def({
  id: 'accent.wiggle',
  kind: 'accent',
  description: 'A rotational spring kick (a "nudge"). Icons, mascots, notifications.',
  targets: 'any',
  params: {
    degrees: { type: 'number', default: 10, min: -90, max: 90 },
    spring: { type: 'spring', default: '{motion.spring.pop}' },
    dur: { type: 'duration', default: null },
  },
  expand(c) {
    const s = c.start, sp = springParam(c, 'spring'), dur = springFrames(c, 'dur', sp, 'impulse');
    const rot = num(c.base.rotation, 0);
    const ease: EaseSpec = { impulse: { ...sp, amp: num(c.params.degrees, 10) } };
    return { span: [s, s + dur], channels: [{ prop: 'rotation', keys: [{ f: s, v: rot, ease }, { f: s + dur, v: rot }] }], eases: [{ prop: 'rotation', ease, dir: 'accent' }] };
  },
});

def({
  id: 'enter.popIn',
  kind: 'enter',
  description: 'Springs up from nothing with a lively overshoot. Icons, badges, shapes, stickers.',
  targets: 'any',
  params: {
    spring: { type: 'spring', default: '{motion.spring.snappy}' },
    fromScale: { type: 'number', default: 0, min: 0, max: 1 },
    dur: { type: 'duration', default: null, description: 'null = natural spring timing' },
    fade: { type: 'duration', default: 4 },
  },
  expand(c) {
    const s = c.start, sp = springParam(c, 'spring'), dur = springFrames(c, 'dur', sp, 'spring');
    const scale = num(c.base.scale, 1), op = num(c.base.opacity, 1);
    const ease: EaseSpec = { spring: sp };
    return {
      span: [s, s + dur],
      channels: [
        { prop: 'scale', keys: [{ f: s, v: scale * num(c.params.fromScale, 0), ease }, { f: s + dur, v: scale }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + Math.min(dur, frames(c, 'fade')), v: op }] },
      ],
      eases: [{ prop: 'scale', ease, dir: 'in' }],
    };
  },
});

def({
  id: 'enter.drop',
  kind: 'enter',
  description: 'Falls in from above and lands with a springy bounce.',
  targets: 'any',
  params: {
    distance: { type: 'number', default: 220, min: 0, max: 2000 },
    spring: { type: 'spring', default: { ratio: 0.5, stiffness: 240 } },
    dur: { type: 'duration', default: null },
    fade: { type: 'duration', default: 4 },
  },
  expand(c) {
    const s = c.start, sp = springParam(c, 'spring'), dur = springFrames(c, 'dur', sp, 'spring');
    const y = num(c.base.y, 0), ease: EaseSpec = { spring: sp };
    return {
      span: [s, s + dur],
      channels: [
        { prop: 'y', keys: [{ f: s, v: y - num(c.params.distance, 220), ease }, { f: s + dur, v: y }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + Math.min(dur, frames(c, 'fade')), v: num(c.base.opacity, 1) }] },
      ],
      eases: [{ prop: 'y', ease, dir: 'in' }],
    };
  },
});

def({
  id: 'enter.snap',
  kind: 'enter',
  description: 'A sudden, fast arrival with squash-and-stretch along the travel direction, settling crisply. Pair with motion blur.',
  targets: 'any',
  params: {
    from: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'] },
    distance: { type: 'number', default: 260, min: 0, max: 3000 },
    dur: { type: 'duration', default: 8 },
    stretch: { type: 'number', default: 0.25, min: 0, max: 1, description: 'extra length along the motion at launch' },
    settle: { type: 'spring', default: '{motion.spring.snappy}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), d = num(c.params.distance, 260), st = num(c.params.stretch, 0.25);
    const dir = String(c.params.from);
    const horiz = dir === 'left' || dir === 'right';
    const axis = horiz ? 'x' : 'y', sign = dir === 'left' || dir === 'up' ? -1 : 1;
    const base = num(c.base[axis], 0);
    const along = horiz ? 'scaleX' : 'scaleY', across = horiz ? 'scaleY' : 'scaleX';
    const a0 = num(c.base[along], 1), b0 = num(c.base[across], 1);
    const settle: EaseSpec = { spring: springParam(c, 'settle') };
    const settleDur = Math.max(6, Math.round(dur * 1.5));
    return {
      span: [s, s + dur + settleDur],
      channels: [
        { prop: axis, keys: [{ f: s, v: base + sign * d, ease: '{motion.ease.enter}' }, { f: s + dur, v: base }] },
        // Stretch while travelling fast, then a slight squash on impact that springs back.
        { prop: along, keys: [{ f: s, v: a0 * (1 + st), ease: '{motion.ease.enter}' }, { f: s + dur, v: a0 * (1 - st * 0.3), ease: settle }, { f: s + dur + settleDur, v: a0 }] },
        { prop: across, keys: [{ f: s, v: b0 * (1 - st * 0.4), ease: '{motion.ease.enter}' }, { f: s + dur, v: b0 * (1 + st * 0.15), ease: settle }, { f: s + dur + settleDur, v: b0 }] },
        { prop: 'opacity', keys: [{ f: s, v: 0, ease: '{motion.ease.fade}' }, { f: s + 2, v: num(c.base.opacity, 1) }] },
      ],
      eases: [{ prop: axis, ease: '{motion.ease.enter}', dir: 'in' }],
    };
  },
});

def({
  id: 'move.spring',
  kind: 'move',
  description: 'Moves to new values on a spring (natural timing, optional overshoot).',
  targets: 'any',
  params: {
    x: { type: 'number', default: null }, y: { type: 'number', default: null },
    scale: { type: 'number', default: null }, rotation: { type: 'number', default: null },
    spring: { type: 'spring', default: '{motion.spring.premium}' },
    dur: { type: 'duration', default: null },
  },
  expand(c) {
    const s = c.start, sp = springParam(c, 'spring'), dur = springFrames(c, 'dur', sp, 'spring');
    const ease: EaseSpec = { spring: sp };
    const ch: Channel[] = [];
    for (const p of ['x', 'y', 'scale', 'rotation']) {
      const to = c.params[p];
      if (to === null || to === undefined) continue;
      ch.push({ prop: p, keys: [{ f: s, v: num(c.base[p], p === 'scale' ? 1 : 0), ease }, { f: s + dur, v: num(to) }] });
    }
    return { span: [s, s + dur], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease, dir: 'move' as const })) };
  },
});

def({
  id: 'move.to',
  kind: 'move',
  description: 'Moves an on-screen element to new values (any of x, y, scale, rotation, opacity).',
  targets: 'any',
  params: {
    x: { type: 'number', default: null }, y: { type: 'number', default: null },
    scale: { type: 'number', default: null }, rotation: { type: 'number', default: null }, opacity: { type: 'number', default: null },
    dur: { type: 'duration', default: '{motion.duration.fastMove}' },
    ease: { type: 'ease', default: '{motion.ease.move}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    const ch: Channel[] = [];
    for (const p of ['x', 'y', 'scale', 'rotation', 'opacity']) {
      const to = c.params[p];
      if (to === null || to === undefined) continue;
      const from = num(c.base[p], p === 'scale' || p === 'opacity' ? 1 : 0);
      ch.push({ prop: p, keys: [{ f: s, v: from, ease }, { f: s + dur, v: num(to) }] });
    }
    return { span: [s, s + dur], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease, dir: 'move' as const })) };
  },
});

def({
  id: 'move.camera',
  kind: 'move',
  description: 'Camera move (pan/zoom/rotate) with an in-out ease. Target "camera".',
  targets: 'camera',
  params: {
    x: { type: 'number', default: null }, y: { type: 'number', default: null },
    zoom: { type: 'number', default: null }, rotation: { type: 'number', default: null },
    dur: { type: 'duration', default: '{motion.duration.heroReveal}' },
    ease: { type: 'ease', default: '{motion.ease.move}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), ease = c.params.ease as EaseSpec;
    const ch: Channel[] = [];
    for (const p of ['x', 'y', 'zoom', 'rotation']) {
      const to = c.params[p];
      if (to === null || to === undefined) continue;
      ch.push({ prop: p, keys: [{ f: s, v: num(c.base[p], p === 'zoom' ? 1 : 0), ease }, { f: s + dur, v: num(to) }] });
    }
    return { span: [s, s + dur], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease, dir: 'move' as const })) };
  },
});

def({
  id: 'ambient.push',
  kind: 'ambient',
  description: 'Slow continuous camera push-in (or any layer drift). Constant speed; by default it runs to the scene end and keeps going through the outgoing transition, so it never freezes mid-cut. zoomTo is the value at the scene end.',
  targets: 'any',
  params: {
    zoomTo: { type: 'number', default: 1.05, min: 0.5, max: 2 },
    dx: { type: 'number', default: 0 }, dy: { type: 'number', default: 0 },
    dur: { type: 'duration', default: null, description: 'null = until the scene end (continues through the next transition)' },
  },
  expand(c) {
    const s = c.start;
    const toEnd = c.params.dur === null || c.params.dur === undefined;
    const reach = toEnd ? Math.max(1, c.sceneFrames - s) : frames(c, 'dur');
    // Extend past the scene end at the same speed (covers the next scene's transition-in).
    const dur = toEnd ? reach + 30 : reach;
    const k = dur / reach;
    const isCam = c.targetType === 'camera';
    const zProp = isCam ? 'zoom' : 'scale';
    const z0 = num(c.base[zProp], 1);
    const ch: Channel[] = [{ prop: zProp, keys: [{ f: s, v: z0, ease: 'linear' }, { f: s + dur, v: z0 * (1 + (num(c.params.zoomTo, 1.05) - 1) * k) }] }];
    const dx = num(c.params.dx, 0) * k, dy = num(c.params.dy, 0) * k;
    if (dx) ch.push({ prop: 'x', keys: [{ f: s, v: num(c.base.x, 0), ease: 'linear' }, { f: s + dur, v: num(c.base.x, 0) + dx }] });
    if (dy) ch.push({ prop: 'y', keys: [{ f: s, v: num(c.base.y, 0), ease: 'linear' }, { f: s + dur, v: num(c.base.y, 0) + dy }] });
    return { span: [s, s + reach], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease: 'linear' as EaseSpec, dir: 'ambient' as const })) };
  },
});

def({
  id: 'ambient.float',
  kind: 'ambient',
  description: 'Gentle idle bob (and a slight sway) that keeps illustrations alive while the narration talks about them. Smooth in-out at every turn, so it never snaps.',
  targets: 'any',
  params: {
    amp: { type: 'number', default: 10, min: 0, max: 80, description: 'how far it bobs, in px' },
    period: { type: 'duration', default: '3s', description: 'one full up-and-down' },
    sway: { type: 'number', default: 2, min: 0, max: 20, description: 'rotation swing in degrees' },
    dur: { type: 'duration', default: null, description: 'null = until the scene end (and through the next transition)' },
  },
  expand(c) {
    const s = c.start;
    const end = c.params.dur === null || c.params.dur === undefined ? c.sceneFrames + 30 : s + frames(c, 'dur');
    const half = Math.max(6, Math.round(frames(c, 'period') / 2));
    const amp = num(c.params.amp, 10), sway = num(c.params.sway, 2);
    const y0 = num(c.base.y, 0), r0 = num(c.base.rotation, 0);
    const ease: EaseSpec = '{motion.ease.move}';
    const ys: Keyframe[] = [], rs: Keyframe[] = [];
    // Starts at rest and eases into the bob, so it can begin any time without a jump.
    ys.push({ f: s, v: y0, ease }); rs.push({ f: s, v: r0, ease });
    let i = 0;
    for (let f = s + Math.round(half / 2); f < end; f += half, i++) {
      ys.push({ f, v: y0 + (i % 2 ? amp : -amp), ease });
      rs.push({ f: f + Math.round(half / 3), v: r0 + (i % 2 ? -sway : sway), ease });
    }
    const ch: Channel[] = [{ prop: 'y', keys: ys }];
    if (sway) ch.push({ prop: 'rotation', keys: rs });
    return { span: [s, Math.min(end, c.sceneFrames)], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease, dir: 'ambient' as const })) };
  },
});

def({
  id: 'move.along',
  kind: 'move',
  description: 'Travels along a path (SVG path data in the layer coordinates): orbits, routes, flows. Even speed; optional laps and facing the direction of travel.',
  targets: 'any',
  params: {
    path: { type: 'string', default: 'M-300,0 C-100,-200 100,-200 300,0', description: 'SVG path data, same coordinates as the layer x/y' },
    dur: { type: 'duration', default: '4s' },
    laps: { type: 'number', default: 1, min: 0.05, max: 20 },
    from: { type: 'number', default: 0, min: 0, max: 1, description: 'start point along the path (0-1)' },
    orient: { type: 'boolean', default: false, description: 'rotate to face the direction of travel' },
    ease: { type: 'ease', default: 'linear' },
  },
  expand(c) {
    const s = c.start, dur = Math.max(2, frames(c, 'dur'));
    const pts = polyline(parsePath(String(c.params.path ?? '')));
    const laps = num(c.params.laps, 1), u0 = num(c.params.from, 0);
    const ease: EaseSpec = (c.params.ease as EaseSpec) ?? 'linear';
    const xs: Keyframe[] = [], ys: Keyframe[] = [], rs: Keyframe[] = [];
    // Dense keys (every 2 frames) so even a linear interpolation reads as a smooth curve.
    const n = Math.max(2, Math.ceil(dur / 2));
    for (let i = 0; i <= n; i++) {
      const f = s + (dur * i) / n;
      const [x, y, a] = pointAt(pts, u0 + laps * (i / n));
      const k = i === 0 ? ease : 'linear';
      xs.push({ f: Math.round(f * 100) / 100, v: x, ease: k }); ys.push({ f: Math.round(f * 100) / 100, v: y, ease: k }); rs.push({ f: Math.round(f * 100) / 100, v: a, ease: k });
    }
    const ch: Channel[] = [{ prop: 'x', keys: xs }, { prop: 'y', keys: ys }];
    if (c.params.orient) ch.push({ prop: 'rotation', keys: rs });
    // Constant-speed travel (orbits, routes) is ambient motion, not a mechanical ease.
    return { span: [s, s + dur], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease: ease, dir: ease === 'linear' ? 'ambient' as const : 'move' as const })) };
  },
});

def({
  id: 'hold.endCard',
  kind: 'hold',
  description: 'Marks the final card hold. No motion; lint checks it lasts at least pace.endCard.',
  targets: 'any',
  params: { dur: { type: 'duration', default: '{pace.endCard}' } },
  expand(c) {
    return { span: [c.start, c.start + frames(c, 'dur')], channels: [], eases: [] };
  },
});

/** Scene transitions (scene.transitionIn.preset). Frames come from transition.* tokens. */
export const TRANSITIONS: Record<string, { description: string; token?: string; params: Record<string, ParamDef> }> = {
  cut: { description: 'Hard cut.', params: {} },
  'cut.dip': { description: 'Brief darken through the cut (~40% for 3 frames).', token: 'transition.dip', params: { color: { type: 'color', default: '#000000' } } },
  'cut.crossfade': { description: 'Short cross-dissolve.', token: 'transition.crossfade', params: {} },
  'cut.whip': { description: 'Whip pan with directional blur.', token: 'transition.whip', params: { direction: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'] } } },
  'cut.flood': { description: 'A colour floods across the frame, then reveals the next scene.', token: 'transition.flood', params: { color: { type: 'color', default: '{color.accent}' }, direction: { type: 'enum', default: 'left', options: ['left', 'right', 'up', 'down'] } } },
  'cut.blurSwap': { description: 'Outgoing blurs out while incoming sharpens in.', token: 'transition.blurSwap', params: {} },
  'cut.zoomThrough': { description: 'Punches through the outgoing scene into the next (8% to 250%, strong ease-in).', token: 'transition.zoomThrough', params: {} },
};

export function presetParams(p: PresetDef, inst: MotionInstance, projectPresets?: Record<string, { params?: Record<string, { default?: unknown }> }>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const over = projectPresets?.[p.id]?.params ?? {};
  for (const [k, d] of Object.entries(p.params)) out[k] = inst.params?.[k] ?? over[k]?.default ?? d.default;
  for (const [k, v] of Object.entries(inst.params ?? {})) if (!(k in out)) out[k] = v;
  return out;
}
