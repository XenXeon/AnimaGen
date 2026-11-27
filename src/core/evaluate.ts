// The evaluator: frame N is a pure function of (project, N). No wall-clock,
// no unseeded randomness. Output is a resolved display list the renderer draws.
import type { CueRef, EaseSpec, Format, Keyframe, Layer, MotionInstance, Project, Scene, StyleRef } from '../schema/types.js';
import { isGradient, resolveGradient } from './gradient.js';
import { findWord } from './words.js';
import { visemeAt, expressionChangeAgo, charSeed, type CharLive } from './character.js';
import { resolveEase } from './easing.js';
import { isColorString, lerpColor, luminance } from './color.js';
import { PRESETS, presetParams, TRANSITIONS, type Channel, type Expansion, type TextReveal } from './presets.js';
import { Tokens, toFrames } from './tokens.js';
import { layoutText, approxMeasurer, type Measurer } from './text.js';

export type PropValue = number | string | boolean;
export type Props = Record<string, PropValue>;

export interface Node {
  id: string;
  type: Layer['type'];
  props: Props;
  layer: Layer;
  /** Layer effects with token references resolved. */
  effects?: Layer['effects'];
  children?: Node[];
  reveal?: { spec: TextReveal; t: number };
  /** character layers: automatic life (time, lip-sync, blinks) and the spec they draw. */
  char?: CharLive;
}

export interface SceneFrame {
  sceneId: string;
  local: number;
  background: Scene['background'];
  camera: { x: number; y: number; zoom: number; rotation: number };
  nodes: Node[];
}

export interface FrameState {
  frame: number;
  format: Format;
  current: SceneFrame;
  /** Style kit for this frame (scene override or project style), token refs resolved. */
  style?: StyleRef;
  /** Present during a transition: outgoing scene and transition progress 0..1. */
  transition?: { preset: string; progress: number; outgoing: SceneFrame; params: Record<string, unknown> };
}

interface TimedChannel extends Channel { start: number; source: string }

export interface PreparedScene {
  scene: Scene;
  index: number;
  start: number;
  layers: Map<string, { layer: Layer; parent?: string }>;
  /** target -> prop -> channels sorted by start */
  channels: Map<string, Map<string, TimedChannel[]>>;
  reveals: Map<string, TextReveal[]>;
  expansions: Map<string, { motion: MotionInstance; exp: Expansion; start: number }>;
  base: Map<string, Props>;
  effects: Map<string, Layer['effects']>;
  transitionFrames: number;
}

export interface Prepared {
  project: Project;
  tokens: Tokens;
  fps: number;
  format: Format;
  scenes: PreparedScene[];
  total: number;
  measurer: Measurer;
  errors: string[];
}

const DEFAULTS: Props = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 };

export function resolveProps(tokens: Tokens, props: Props): Props {
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) out[k] = typeof v === 'string' && v.startsWith('{') ? (tokens.resolve(v) as PropValue) : isGradient(v) && v.includes('{') ? resolveGradient(v, tokens) : v;
  return out;
}

function evalKeys(keys: Keyframe[], t: number, tokens: Tokens): PropValue {
  const val = (v: PropValue) => (typeof v === 'string' && v.startsWith('{') ? (tokens.resolve(v) as PropValue) : v);
  if (t <= keys[0].f) return val(keys[0].v);
  const last = keys[keys.length - 1];
  if (t >= last.f) return val(last.v);
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].f) i++;
  const a = keys[i], b = keys[i + 1];
  const span = b.f - a.f;
  const u = span <= 0 ? 1 : (t - a.f) / span;
  const ease = resolveEase(a.ease, tokens);
  if (ease.kind === 'hold') return val(a.v);
  const va = val(a.v), vb = val(b.v);
  if (ease.kind === 'impulse') {
    // Linear carrier (usually a == b) plus a ringing kick that returns to 0.
    if (typeof va === 'number' && typeof vb === 'number') return va + (vb - va) * u + (ease.amp ?? 0) * ease.fn(u);
    return u < 1 ? va : vb;
  }
  const e = ease.fn(u);
  if (typeof va === 'number' && typeof vb === 'number') return va + (vb - va) * e;
  if (isColorString(va) && isColorString(vb)) return lerpColor(va, vb, Math.max(0, Math.min(1, e)));
  return u < 1 ? va : vb;
}

function walkLayers(layers: Layer[], cb: (l: Layer, parent?: string) => void, parent?: string) {
  for (const l of layers) {
    cb(l, parent);
    if (l.children) walkLayers(l.children, cb, l.id);
  }
}

export function sceneStarts(project: Project): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const s of project.scenes) { out.push(acc); acc += s.durationFrames; }
  return out;
}

export function transitionFrames(tokens: Tokens, fps: number, scene: Scene): number {
  const tr = scene.transitionIn;
  if (!tr || tr.preset === 'cut') return 0;
  const def = TRANSITIONS[tr.preset];
  if (!def) return 0;
  if (tr.params?.frames !== undefined) return toFrames(tokens.resolve(tr.params.frames), fps);
  const tok = def.token ? (tokens.get(def.token) as { frames?: number } | undefined) : undefined;
  return tok?.frames ?? 6;
}

/** Resolves a cue reference to a scene-relative frame. */
export function resolveCue(prep: Prepared, ps: PreparedScene, at: CueRef, seen = new Set<string>()): number {
  if (typeof at === 'number') return at;
  const off = at.offset ?? 0;
  const cue = at.cue;
  const kf = ps.scene.storyboard?.keyframes.find((k) => k.id === cue);
  if (kf) return kf.frame + off;
  if (cue === 'scene.start') return off;
  if (cue === 'scene.end') return ps.scene.durationFrames + off;
  const marker = prep.project.cues?.markers?.find((m) => m.id === cue);
  if (marker) return marker.frame - ps.start + off;
  const word = /^word:(.+?)(\.end)?$/.exec(cue);
  if (word) {
    const w = findWord(prep.project.cues?.words ?? [], word[1]);
    if (!w) throw new Error(`cue "${cue}": no such word in cues.words`);
    return Math.round((word[2] ? w.f1 : w.f0) - ps.start) + off;
  }
  const beat = /^beat:(\d+(?:\.\d+)?)$/.exec(cue);
  if (beat) {
    const bpm = prep.project.story?.bpm;
    if (!bpm) throw new Error(`cue "${cue}" needs story.bpm`);
    return Math.round((parseFloat(beat[1]) * prep.fps * 60) / bpm) - ps.start + off;
  }
  // Motion references: "m01" (start) or "m01.end".
  const mm = /^([^.]+(?:\.[^.]+)*?)(\.end)?$/.exec(cue);
  if (mm) {
    const id = mm[1];
    if (seen.has(id)) throw new Error(`cue cycle through motion "${id}"`);
    const motion = ps.scene.motions?.find((x) => x.id === id);
    if (motion) {
      seen.add(id);
      const e = expandMotion(prep, ps, motion, seen);
      return (mm[2] ? e.exp.span[1] : e.exp.span[0]) + off;
    }
  }
  throw new Error(`unknown cue "${cue}" in scene ${ps.scene.id}`);
}

function unitCounts(prep: Prepared, props: Props) {
  const text = String(props.text ?? '');
  const lay = layoutText(prep.measurer, props);
  return { letter: [...text.replace(/\s/g, '')].length, word: text.split(/\s+/).filter(Boolean).length, line: lay.lines.length };
}

export function expandMotion(prep: Prepared, ps: PreparedScene, m: MotionInstance, seen = new Set<string>()) {
  const cached = ps.expansions.get(m.id);
  if (cached) return cached;
  const p = PRESETS[m.preset];
  if (!p) throw new Error(`unknown preset "${m.preset}" (motion ${m.id})`);
  const isCam = m.target === 'camera';
  const target = isCam ? undefined : ps.layers.get(m.target);
  if (!isCam && !target) throw new Error(`motion ${m.id} targets unknown layer "${m.target}"`);
  if (p.targets === 'text' && target?.layer.type !== 'text') throw new Error(`preset ${m.preset} needs a text layer (motion ${m.id})`);
  if (p.targets === 'camera' && !isCam) throw new Error(`preset ${m.preset} targets "camera" only (motion ${m.id})`);
  const base = isCam ? ({ x: 0, y: 0, zoom: 1, rotation: 0, ...(ps.scene.camera ?? {}) } as Props) : ps.base.get(m.target)!;
  const start = resolveCue(prep, ps, m.at, seen);
  const exp = p.expand({
    start, fps: prep.fps, tokens: prep.tokens, base, targetType: isCam ? 'camera' : target!.layer.type, sceneFrames: ps.scene.durationFrames,
    sceneStart: ps.start, words: prep.project.cues?.words ?? [],
    params: presetParams(p, m, prep.project.presets),
    units: target?.layer.type === 'text' ? unitCounts(prep, base) : undefined,
  });
  const rec = { motion: m, exp, start };
  ps.expansions.set(m.id, rec);
  return rec;
}

export function prepare(project: Project, opts: { formatId?: string; measurer?: Measurer; extraTokens?: Record<string, unknown> } = {}): Prepared {
  const tokens = Tokens.from(project.tokens as Record<string, unknown> | undefined, opts.extraTokens);
  const fps = project.timebase.fps;
  const format = project.formats.find((f) => f.id === opts.formatId) ?? project.formats[0];
  const starts = sceneStarts(project);
  const prep: Prepared = {
    project, tokens, fps, format, scenes: [], measurer: opts.measurer ?? approxMeasurer, errors: [],
    total: project.scenes.reduce((a, s) => a + s.durationFrames, 0),
  };

  project.scenes.forEach((scene, index) => {
    const ps: PreparedScene = {
      scene, index, start: starts[index], layers: new Map(), channels: new Map(), reveals: new Map(),
      expansions: new Map(), base: new Map(), effects: new Map(), transitionFrames: transitionFrames(tokens, fps, scene),
    };
    walkLayers(scene.layers, (l, parent) => {
      if (ps.layers.has(l.id)) prep.errors.push(`duplicate layer id "${l.id}" in scene ${scene.id}`);
      ps.layers.set(l.id, { layer: l, parent });
      const props: Props = { ...DEFAULTS, ...resolveProps(tokens, l.props) };
      if (l.effects) {
        const fx = tokens.resolve(l.effects) as Layer['effects'];
        ps.effects.set(l.id, fx);
        if (fx?.glow) {
          props.glowOpacity ??= fx.glow.opacity ?? 1;
          props.glowBlur ??= fx.glow.blur;
        }
      }
      ps.base.set(l.id, props);
    });
    prep.scenes.push(ps);

    const add = (target: string, prop: string, ch: TimedChannel) => {
      let byProp = ps.channels.get(target);
      if (!byProp) ps.channels.set(target, (byProp = new Map()));
      const list = byProp.get(prop) ?? [];
      list.push(ch);
      list.sort((a, b) => a.start - b.start);
      byProp.set(prop, list);
    };

    for (const m of scene.motions ?? []) {
      try {
        const { exp } = expandMotion(prep, ps, m);
        for (const ch of exp.channels) add(m.target, ch.prop, { ...ch, start: ch.keys[0]?.f ?? exp.span[0], source: m.id });
        if (exp.reveal) {
          const list = ps.reveals.get(m.target) ?? [];
          list.push(exp.reveal);
          list.sort((a, b) => a.start - b.start);
          ps.reveals.set(m.target, list);
        }
      } catch (e) {
        prep.errors.push((e as Error).message);
      }
    }
    for (const [key, keys] of Object.entries(scene.tracks ?? {})) {
      const dot = key.lastIndexOf('.');
      if (dot < 0 || !keys.length) { prep.errors.push(`bad track key "${key}" in scene ${scene.id}`); continue; }
      const target = key.slice(0, dot), prop = key.slice(dot + 1);
      if (target !== 'camera' && !ps.layers.has(target)) { prep.errors.push(`track "${key}" targets unknown layer in scene ${scene.id}`); continue; }
      const sorted = [...keys].sort((a, b) => a.f - b.f);
      add(target, prop, { prop, keys: sorted, start: sorted[0].f, source: `track:${key}` });
    }
  });
  return prep;
}

function channelValue(list: TimedChannel[], t: number, tokens: Tokens): PropValue {
  let active = list[0];
  for (const c of list) if (c.start <= t) active = c;
  return evalKeys(active.keys, t, tokens);
}

export function evaluateScene(prep: Prepared, ps: PreparedScene, t: number): SceneFrame {
  const { tokens } = prep;
  const animate = (target: string, base: Props): Props => {
    const chans = ps.channels.get(target);
    if (!chans) return base;
    const out = { ...base };
    for (const [prop, list] of chans) out[prop] = channelValue(list, t, tokens);
    return out;
  };
  const build = (l: Layer): Node => {
    const node: Node = { id: l.id, type: l.type, layer: l, effects: ps.effects.get(l.id), props: animate(l.id, ps.base.get(l.id)!) };
    const rv = ps.reveals.get(l.id);
    if (rv?.length) {
      let active = rv[0];
      for (const r of rv) if (r.start <= t) active = r;
      node.reveal = { spec: active, t };
    }
    if (l.children) node.children = l.children.filter((c) => !c.hidden).map(build);
    if (l.type === 'character') {
      const g = ps.start + t;
      const ex = ps.channels.get(l.id)?.get('expression');
      let keys: { f: number; v: unknown }[] | undefined;
      if (ex?.length) { let a = ex[0]; for (const c of ex) if (c.start <= t) a = c; keys = a.keys; }
      node.char = {
        t: g / prep.fps, seed: charSeed(l.id), changeAgo: expressionChangeAgo(keys, t),
        viseme: Number(node.props.talk ?? 1) > 0.5 ? visemeAt(g, prep.project.cues?.words ?? [], prep.project.cues?.visemes) : undefined,
        spec: prep.project.characters?.[String(node.props.character ?? '')],
      };
    }
    return node;
  };
  const cam = animate('camera', { x: 0, y: 0, zoom: 1, rotation: 0, ...(ps.scene.camera ?? {}) } as Props);
  const bg = ps.scene.background;
  return {
    sceneId: ps.scene.id,
    local: t,
    background: typeof bg === 'string' && bg.startsWith('{') ? (tokens.resolve(bg) as string)
      : bg && typeof bg === 'object' ? { ...bg, stops: bg.stops.map(([o, c]) => [o, typeof c === 'string' && c.startsWith('{') ? String(tokens.resolve(c)) : c] as [number, string]) } : bg,
    camera: { x: Number(cam.x), y: Number(cam.y), zoom: Number(cam.zoom), rotation: Number(cam.rotation) },
    nodes: ps.scene.layers.filter((l) => !l.hidden).map(build),
  };
}

function backgroundLuminance(bg: Scene['background']): number {
  const c = typeof bg === 'string' ? bg : bg && 'stops' in bg ? String(bg.stops[Math.floor(bg.stops.length / 2)]?.[1] ?? '#000') : '#000';
  return luminance(c) ?? 0;
}

/** Finds the scene containing global frame f. */
export function sceneAt(prep: Prepared, f: number): PreparedScene {
  let ps = prep.scenes[0];
  for (const s of prep.scenes) if (s.start <= f) ps = s;
  return ps;
}

export function evaluate(prep: Prepared, frame: number): FrameState {
  const f = Math.max(0, Math.min(frame, prep.total - 1));
  const ps = sceneAt(prep, f);
  const local = f - ps.start;
  const st = ps.scene.style ?? prep.project.style;
  const current = evaluateScene(prep, ps, local);
  const state: FrameState = {
    frame: f, format: prep.format, current,
    // _bgLum: the scene's background brightness, a stable per-scene hint for kits that adapt to dark designs.
    style: st ? { kit: st.kit, params: { _bgLum: backgroundLuminance(current.background), ...(prep.tokens.resolve(st.params ?? {}) as Record<string, unknown>) } } : undefined,
  };
  const tf = ps.transitionFrames;
  if (tf > 0 && ps.index > 0 && local < tf) {
    const prev = prep.scenes[ps.index - 1];
    const tr = ps.scene.transitionIn!;
    const def = TRANSITIONS[tr.preset];
    const params: Record<string, unknown> = {};
    for (const [k, d] of Object.entries(def?.params ?? {})) params[k] = prep.tokens.resolve(tr.params?.[k] ?? d.default);
    state.transition = {
      preset: tr.preset,
      progress: (local + 1) / (tf + 1),
      outgoing: evaluateScene(prep, prev, prev.scene.durationFrames + local),
      params,
    };
  }
  return state;
}

/** Ease spec helper for lint: the resolved kind of an ease. */
export function easeKind(spec: EaseSpec | undefined, tokens: Tokens) {
  return resolveEase(spec, tokens);
}
