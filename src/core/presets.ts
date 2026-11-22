// Built-in motion presets. A motion instance in the project file names a preset,
// a target, a start cue and typed params; at evaluation time it expands into
// keyframe "channels" (and, for text, a per-unit reveal). Instances stay live;
// `bake` writes the expansion into raw tracks.
import type { EaseSpec, Keyframe, MotionInstance } from '../schema/types.js';
import type { Tokens } from './tokens.js';
import { toFrames } from './tokens.js';

export type ParamType = 'number' | 'duration' | 'ease' | 'spring' | 'enum' | 'color' | 'boolean';
export interface ParamDef { type: ParamType; default: unknown; min?: number; max?: number; options?: string[]; description?: string }

export interface Channel { prop: string; keys: Keyframe[] }

export interface TextReveal {
  unit: 'letter' | 'word' | 'line';
  start: number; // scene frame
  /** Frame when the last unit finishes. */
  end: number;
  stagger: number; // frames between units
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

def({
  id: 'accent.pop',
  kind: 'accent',
  description: 'A quick overshoot pulse to draw the eye. Icons and accents only, never body text.',
  targets: 'any',
  params: {
    peak: { type: 'number', default: 1.12, min: 1, max: 2 },
    dur: { type: 'duration', default: '{motion.duration.fastMove}' },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur'), scale = num(c.base.scale, 1), up = Math.max(1, Math.round(dur * 0.4));
    return {
      span: [s, s + dur],
      channels: [{ prop: 'scale', keys: [{ f: s, v: scale, ease: '{motion.ease.pop}' }, { f: s + up, v: scale * num(c.params.peak, 1.12), ease: '{motion.ease.move}' }, { f: s + dur, v: scale }] }],
      eases: [{ prop: 'scale', ease: '{motion.ease.pop}', dir: 'accent' }],
    };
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
  description: 'Slow continuous camera push-in (or any layer drift) across a span. Linear is allowed here.',
  targets: 'any',
  params: {
    zoomTo: { type: 'number', default: 1.05, min: 0.5, max: 2 },
    dx: { type: 'number', default: 0 }, dy: { type: 'number', default: 0 },
    dur: { type: 'duration', default: 90 },
  },
  expand(c) {
    const s = c.start, dur = frames(c, 'dur');
    const isCam = c.targetType === 'camera';
    const zProp = isCam ? 'zoom' : 'scale';
    const z0 = num(c.base[zProp], 1);
    const ch: Channel[] = [{ prop: zProp, keys: [{ f: s, v: z0, ease: 'linear' }, { f: s + dur, v: z0 * num(c.params.zoomTo, 1.05) }] }];
    const dx = num(c.params.dx, 0), dy = num(c.params.dy, 0);
    if (dx) ch.push({ prop: 'x', keys: [{ f: s, v: num(c.base.x, 0), ease: 'linear' }, { f: s + dur, v: num(c.base.x, 0) + dx }] });
    if (dy) ch.push({ prop: 'y', keys: [{ f: s, v: num(c.base.y, 0), ease: 'linear' }, { f: s + dur, v: num(c.base.y, 0) + dy }] });
    return { span: [s, s + dur], channels: ch, eases: ch.map((x) => ({ prop: x.prop, ease: 'linear' as EaseSpec, dir: 'ambient' as const })) };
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
