// Characters: rigged cartoon presenters drawn in code (shared by the export and the
// browser preview, like every other layer).
//
// A character layer names a spec in `project.characters` and is animated through plain
// numeric props (armL, elbowR, headTilt, lean, hop, squash, walk, turn…) and one string
// prop, `expression`. Life is automatic: breathing, idle sway, blinking (also on every
// expression change, which hides the swap, as hand animators do) and lip-sync from the
// voice (Rhubarb visemes when present, otherwise mouth shapes guessed from the letters
// of each spoken word).
//
// Kinds of spec:
//   procedural: body, species, face, hair and accessories generated from parameters
//   peeps:      an Open Peeps bust (CC0, fetched as SVG per facial expression), with
//               procedural sway, tilt and arms
//   image:      the user's own picture or SVG (or a cut-out of a reference image): squash,
//               lean, a head that tilts above a neck line, and an optional drawn face
//
// Canonical rig space: 100 units tall, origin at the feet (bottom centre), y down.
import type { CharacterSpec, Word } from '../schema/types.js';
import type { Ctx, DrawOpts, ImageLike } from './draw.js';
import type { Node } from './evaluate.js';

// ---- expressions ---------------------------------------------------------------------------
export type EyeShape = 'normal' | 'happy' | 'closed' | 'wide' | 'star' | 'heart' | 'half' | 'sad' | 'wink' | 'x';
export type MouthShape = 'smile' | 'o' | 'wave' | 'teeth' | 'smirk' | 'flat' | 'tongue';
export type Extra = '' | 'sweat' | 'tear' | 'anger' | 'question' | 'exclaim' | 'zzz' | 'hearts' | 'sparkle' | 'idea' | 'think';
export interface Face {
  /** Brow tilt in degrees (+ = inner ends up: worried; − = inner ends down: angry) and lift (units, − = up). */
  brow: [number, number];
  eye: EyeShape; open: number; pupil: number; look?: [number, number];
  mouth: MouthShape; curve: number; mopen: number; mwidth: number;
  blush: number; extra: Extra; tilt?: number;
}
const F = (o: Partial<Face>): Face => ({ brow: [0, 0], eye: 'normal', open: 0.9, pupil: 1, mouth: 'smile', curve: 0.15, mopen: 0, mwidth: 0.42, blush: 0, extra: '', ...o });

/** The expression library. Names are what plans, the ask bar and Studio use. */
export const EXPRESSIONS: Record<string, Face> = {
  neutral: F({}),
  happy: F({ brow: [-3, -1], curve: 0.75, mopen: 0.12, mwidth: 0.5, blush: 0.35 }),
  joyful: F({ brow: [-4, -2], eye: 'happy', curve: 0.9, mopen: 0.55, mwidth: 0.62, mouth: 'tongue', blush: 0.55, extra: 'sparkle' }),
  laugh: F({ brow: [-4, -3], eye: 'happy', curve: 0.95, mopen: 0.85, mwidth: 0.7, mouth: 'tongue', blush: 0.6, tilt: -6 }),
  excited: F({ brow: [-4, -4], eye: 'star', curve: 0.85, mopen: 0.6, mwidth: 0.6, blush: 0.4, extra: 'sparkle' }),
  love: F({ eye: 'heart', curve: 0.7, mopen: 0.2, blush: 0.8, extra: 'hearts' }),
  proud: F({ brow: [-2, -2], eye: 'half', open: 0.55, curve: 0.6, mwidth: 0.48, blush: 0.3, tilt: -5 }),
  smug: F({ brow: [-6, 0], eye: 'half', open: 0.5, mouth: 'smirk', curve: 0.45, mwidth: 0.4 }),
  wink: F({ eye: 'wink', curve: 0.75, mopen: 0.1, mwidth: 0.5, blush: 0.3, tilt: 6 }),
  cool: F({ eye: 'half', open: 0.6, mouth: 'smirk', curve: 0.4, mwidth: 0.38 }),
  surprised: F({ brow: [4, -5], eye: 'wide', open: 1.05, pupil: 0.7, mouth: 'o', curve: 0, mopen: 0.45, mwidth: 0.26 }),
  shocked: F({ brow: [8, -7], eye: 'wide', open: 1.15, pupil: 0.45, mouth: 'o', curve: -0.2, mopen: 0.85, mwidth: 0.34, extra: 'exclaim' }),
  amazed: F({ brow: [3, -5], eye: 'wide', open: 1.1, pupil: 0.85, mouth: 'o', curve: 0.35, mopen: 0.5, mwidth: 0.32, extra: 'sparkle' }),
  idea: F({ brow: [0, -5], eye: 'wide', open: 1, pupil: 0.8, curve: 0.7, mopen: 0.4, mwidth: 0.5, extra: 'idea' }),
  thinking: F({ brow: [6, -1], eye: 'normal', open: 0.8, look: [0.6, -0.6], mouth: 'flat', curve: -0.05, mwidth: 0.28, extra: 'think', tilt: 7 }),
  curious: F({ brow: [3, -3], open: 1, look: [0.3, 0], mouth: 'o', curve: 0.1, mopen: 0.15, mwidth: 0.22, tilt: 9 }),
  confused: F({ brow: [10, -2], open: 0.9, mouth: 'wave', curve: -0.15, mwidth: 0.42, extra: 'question', tilt: -8 }),
  skeptical: F({ brow: [-10, 0], eye: 'half', open: 0.55, mouth: 'smirk', curve: -0.15, mwidth: 0.38, look: [0.4, 0] }),
  worried: F({ brow: [12, -2], open: 0.9, mouth: 'wave', curve: -0.3, mwidth: 0.4, extra: 'sweat' }),
  nervous: F({ brow: [12, -1], open: 0.95, pupil: 0.7, mouth: 'teeth', curve: -0.1, mopen: 0.3, mwidth: 0.5, extra: 'sweat' }),
  scared: F({ brow: [14, -4], eye: 'wide', open: 1.1, pupil: 0.45, mouth: 'wave', curve: -0.5, mopen: 0.45, mwidth: 0.45, extra: 'sweat' }),
  sad: F({ brow: [12, 0], eye: 'sad', open: 0.7, look: [0, 0.4], curve: -0.6, mwidth: 0.38 }),
  crying: F({ brow: [14, -1], eye: 'sad', open: 0.35, curve: -0.75, mopen: 0.45, mwidth: 0.45, extra: 'tear' }),
  angry: F({ brow: [-16, 2], open: 0.75, pupil: 0.8, mouth: 'teeth', curve: -0.5, mopen: 0.35, mwidth: 0.5, extra: 'anger' }),
  annoyed: F({ brow: [-8, 1], eye: 'half', open: 0.5, mouth: 'flat', curve: -0.2, mwidth: 0.36, look: [0.5, 0] }),
  determined: F({ brow: [-10, 1], open: 0.85, curve: 0.25, mwidth: 0.44 }),
  sleepy: F({ brow: [4, 2], eye: 'half', open: 0.22, mouth: 'o', curve: 0, mopen: 0.12, mwidth: 0.18, extra: 'zzz', tilt: 8 }),
  bored: F({ brow: [0, 2], eye: 'half', open: 0.45, look: [-0.6, 0], mouth: 'flat', curve: -0.1, mwidth: 0.34 }),
  embarrassed: F({ brow: [10, -1], eye: 'happy', curve: 0.3, mouth: 'wave', mwidth: 0.36, blush: 1, extra: 'sweat', tilt: 6 }),
  dizzy: F({ eye: 'x', mouth: 'wave', curve: -0.1, mopen: 0.2, mwidth: 0.4, tilt: -8 }),
};
export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS);

// ---- mouth shapes for speech (Rhubarb letters) ---------------------------------------------
// A closed (M B P) · B slightly open (most consonants) · C open (EH, AE) · D wide (AA)
// E rounded (AO, ER) · F puckered (UW, OO, W) · G teeth on lip (F, V) · H tongue (L) · X rest
const VIS: Record<string, { open: number; width: number; round: number; teeth?: boolean; tongue?: boolean }> = {
  A: { open: 0, width: 0.4, round: 0 }, B: { open: 0.2, width: 0.42, round: 0, teeth: true }, C: { open: 0.45, width: 0.48, round: 0 },
  D: { open: 0.75, width: 0.52, round: 0, tongue: true }, E: { open: 0.45, width: 0.32, round: 0.6 }, F: { open: 0.28, width: 0.22, round: 1 },
  G: { open: 0.18, width: 0.42, round: 0, teeth: true }, H: { open: 0.5, width: 0.44, round: 0, tongue: true },
};
/** Mouth shape for a letter of a written word (when no Rhubarb visemes exist). */
function letterViseme(ch: string): string {
  if ('mbp'.includes(ch)) return 'A';
  if ('fv'.includes(ch)) return 'G';
  if ('ow'.includes(ch)) return 'E';
  if ('uq'.includes(ch)) return 'F';
  if ('ai'.includes(ch)) return 'D';
  if ('ey'.includes(ch)) return 'C';
  if (ch === 'l') return 'H';
  return 'B';
}

// ---- live state ----------------------------------------------------------------------------
export interface CharLive {
  /** Global time in seconds (idle motion and blinks). */
  t: number;
  /** Current mouth shape while speaking, or undefined at rest. */
  viseme?: string;
  /** Frames since the expression last changed (Infinity if never). */
  changeAgo: number;
  /** Stable per-layer seed. */
  seed: number;
  spec?: CharacterSpec;
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const frac = (x: number) => x - Math.floor(x);
const rnd = (i: number, seed: number) => frac(Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453);

/** Mouth shape at a global frame from Rhubarb visemes or the spoken words. */
export function visemeAt(frame: number, words: Word[], visemes?: { f0: number; f1: number; v: string }[]): string | undefined {
  if (visemes?.length) {
    const v = visemes.find((x) => frame >= x.f0 && frame < x.f1);
    return v && v.v !== 'X' ? v.v : undefined;
  }
  const w = words.find((x) => frame >= x.f0 && frame < x.f1);
  if (!w) {
    // Short gaps between words keep the mouth slightly open, as real speech does.
    const prev = [...words].reverse().find((x) => x.f1 <= frame);
    const next = words.find((x) => x.f0 > frame);
    return prev && next && next.f0 - prev.f1 <= 4 ? 'B' : undefined;
  }
  const letters = w.text.toLowerCase().replace(/[^a-z]/g, '') || 'a';
  const u = (frame - w.f0) / Math.max(1, w.f1 - w.f0);
  if (u > 0.88) return 'B';
  // One shape per letter, but never faster than about 3 frames each (mouths that flap at
  // every letter look like chattering).
  const steps = Math.max(1, Math.min(letters.length, Math.round((w.f1 - w.f0) / 3)));
  const k = Math.min(steps - 1, Math.floor(u * steps));
  return letterViseme(letters[Math.floor((k / steps) * letters.length)]);
}

/** Frames since the expression channel last changed value (scene-local keys). */
export function expressionChangeAgo(keys: { f: number; v: unknown }[] | undefined, t: number): number {
  if (!keys?.length) return Infinity;
  let last = -Infinity;
  for (let i = 1; i < keys.length; i++) if (keys[i].f <= t && keys[i].v !== keys[i - 1].v) last = keys[i].f;
  return t - last;
}

// ---- spec defaults -------------------------------------------------------------------------
export const BODIES = ['bean', 'ball', 'ghost', 'blob', 'human', 'robot', 'critter', 'box'] as const;
export const SPECIES = ['none', 'cat', 'bear', 'bunny', 'dog', 'mouse', 'fox', 'monster', 'alien', 'bird'] as const;
export const EYES = ['round', 'dot', 'oval', 'screen'] as const;
export const HAIR = ['none', 'tuft', 'spiky', 'bob', 'curly', 'bun', 'long', 'mohawk'] as const;
export const ACCESSORIES = ['glasses', 'sunglasses', 'cap', 'tophat', 'beanie', 'gradcap', 'crown', 'headphones', 'bowtie', 'scarf', 'antenna', 'horns', 'labcoat', 'cape'] as const;

export function withDefaults(s: CharacterSpec): Required<Pick<CharacterSpec, 'kind' | 'body' | 'species' | 'eyes' | 'hair' | 'accessories' | 'arms' | 'legs' | 'outline' | 'render'>> & CharacterSpec {
  return {
    body: 'bean', species: 'none', eyes: 'round', hair: 'none', accessories: [], arms: true, legs: true, outline: 3, render: 'vector',
    ...s, kind: s.kind ?? 'procedural',
    colors: { body: '#5b8cff', belly: '', outline: '#1d1b2e', cheek: '#ff7a9a', accent: '#ffcc33', hair: '#2b2133', shoes: '#1d1b2e', visor: '#121826', iris: '#1d1b2e', ...(s.colors ?? {}) },
  };
}

// ---- drawing -------------------------------------------------------------------------------
const D2R = Math.PI / 180;
interface Pal { body: string; belly: string; outline: string; cheek: string; accent: string; hair: string; shoes: string; visor: string; iris: string }

/** Box in layer space (origin at the feet), for selection and layout. */
export function characterBox(props: Record<string, unknown>, spec?: CharacterSpec): [number, number, number, number] {
  const h = Number(props.h ?? 400);
  const w = h * (spec?.kind === 'peeps' ? 0.95 : spec?.kind === 'image' ? Number(spec.aspect ?? 0.75) : 0.72);
  return [-w / 2, -h, w, h];
}

export function drawCharacter(ctx: Ctx, n: Node & { char?: CharLive }, o: DrawOpts) {
  const live = n.char;
  const raw = live?.spec;
  if (!raw) { placeholder(ctx, n); return; }
  const spec = withDefaults(raw);
  const p = n.props;
  const h = Number(p.h ?? 400);
  if (spec.render === 'pixel') return drawPixel(ctx, n, o, spec, live!, h);
  ctx.save();
  ctx.scale(h / 100, h / 100);
  if (Number(p.facing ?? 1) < 0) ctx.scale(-1, 1);
  rig(ctx, n, o, spec, live!);
  ctx.restore();
}

function placeholder(ctx: Ctx, n: Node) {
  const h = Number(n.props.h ?? 400);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 2;
  ctx.strokeRect(-h * 0.36, -h, h * 0.72, h);
  ctx.restore();
}

/** Pixel look: the character drawn small and scaled up without smoothing. */
function drawPixel(ctx: Ctx, n: Node, o: DrawOpts, spec: ReturnType<typeof withDefaults>, live: CharLive, h: number) {
  const px = Math.max(24, Math.round(Number(spec.pixelRows ?? 72)));
  const k = px / 100; // device pixels per rig unit in the small canvas
  const W = Math.ceil(110 * k), H = Math.ceil(124 * k);
  const c = o.makeCanvas(W, H);
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.imageSmoothingEnabled = false;
  g.setTransform(k, 0, 0, k, W / 2, H - 2 * k);
  if (Number(n.props.facing ?? 1) < 0) g.scale(-1, 1);
  rig(g as Ctx, n, o, { ...spec, outline: Math.max(spec.outline, 4) }, live);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const s = h / 100 / k;
  ctx.drawImage(c as unknown as CanvasImageSource, (-W / 2) * s, (-H + 2 * k) * s, W * s, H * s);
  ctx.restore();
}

interface Pose {
  armL: number; armR: number; elbowL: number; elbowR: number; handL: string; handR: string;
  headTilt: number; lean: number; squash: number; hop: number; walk: number; turn: number; nod: number;
  lookX: number; lookY: number; breathe: number; talk: number; blink: number;
}

function pose(p: Record<string, unknown>): Pose {
  const N = (k: string, d: number) => { const v = Number(p[k]); return isFinite(v) ? v : d; };
  return {
    armL: N('armL', 12), armR: N('armR', 12), elbowL: N('elbowL', 4), elbowR: N('elbowR', 4),
    handL: String(p.handL ?? 'open'), handR: String(p.handR ?? 'open'),
    headTilt: N('headTilt', 0), lean: N('lean', 0), squash: N('squash', 0), hop: N('hop', 0), walk: N('walk', 0), turn: N('turn', 0), nod: N('nod', 0),
    lookX: N('lookX', 0), lookY: N('lookY', 0), breathe: N('breathe', 1), talk: N('talk', 1), blink: N('blink', 0),
  };
}

function colors(spec: ReturnType<typeof withDefaults>, o: DrawOpts): Pal {
  const r = (v: string | undefined, d: string) => { const s = v || d; return s.startsWith('{') ? String(o.tokens.resolve(s) ?? d) : s; };
  const c = spec.colors ?? {};
  const body = r(c.body, '#5b8cff');
  return { body, belly: r(c.belly, ''), outline: r(c.outline, '#1d1b2e'), cheek: r(c.cheek, '#ff7a9a'), accent: r(c.accent, '#ffcc33'), hair: r(c.hair, '#2b2133'), shoes: r(c.shoes, '#1d1b2e'), visor: r(c.visor, '#121826'), iris: r(c.iris, '#1d1b2e') };
}

/** The whole rig in canonical units. */
function rig(ctx: Ctx, n: Node, o: DrawOpts, spec: ReturnType<typeof withDefaults>, live: CharLive) {
  const P = pose(n.props);
  const pal = colors(spec, o);
  const expr = EXPRESSIONS[String(n.props.expression ?? 'neutral')] ?? EXPRESSIONS.neutral;
  const t = live.t;
  // Idle life: breathing, a slow sway, and a little anticipation squash on expression swaps.
  const breath = Math.sin((t / 3.2) * Math.PI * 2) * 0.012 * P.breathe;
  const sway = Math.sin((t / 4.7) * Math.PI * 2 + live.seed * 6) * 1.1 * P.breathe;
  const swap = live.changeAgo < 8 ? Math.sin((live.changeAgo / 8) * Math.PI) * 0.05 : 0;
  const walkPh = P.walk * Math.PI * 2;
  const bob = P.walk ? Math.abs(Math.sin(walkPh)) * -2.2 : 0;
  const sq = P.squash + swap;
  ctx.save();
  ctx.translate(0, -P.hop + bob);
  ctx.rotate((P.lean + sway) * D2R);
  ctx.scale(1 + sq * 0.6, 1 - sq + breath);
  const blink = blinkAmount(live, P.blink);
  const lw = spec.outline;
  if (spec.kind === 'peeps') peepsRig(ctx, o, spec, pal, P, expr, live, blink, lw);
  else if (spec.kind === 'image') imageRig(ctx, o, spec, pal, P, expr, live, blink, lw);
  else proceduralRig(ctx, spec, pal, P, expr, live, blink, lw, walkPh);
  ctx.restore();
}

function blinkAmount(live: CharLive, forced: number): number {
  if (forced > 0) return Math.min(1, forced);
  // A blink hides every expression swap.
  if (live.changeAgo >= 0 && live.changeAgo < 4) return 1 - live.changeAgo / 4;
  const period = 3.4, i = Math.floor(live.t / period);
  const at = i * period + 0.4 + rnd(i, live.seed) * 2.4;
  const d = Math.abs(live.t - at);
  if (d < 0.075) return 1 - d / 0.075;
  // Now and then a double blink.
  if (rnd(i + 99, live.seed) > 0.8) { const d2 = Math.abs(live.t - at - 0.22); if (d2 < 0.07) return 1 - d2 / 0.07; }
  return 0;
}

// ---- procedural ----------------------------------------------------------------------------
interface Geo { L: number; bodyTop: number; bodyBot: number; bw: number; head?: { cx: number; cy: number; w: number; h: number }; face: { cx: number; cy: number; w: number }; oneHead: boolean; shoulderY: number }

function geometry(spec: ReturnType<typeof withDefaults>): Geo {
  const legs = spec.legs && spec.body !== 'ghost' && spec.body !== 'blob';
  const L = legs ? 15 : 0;
  const oneHead = ['bean', 'ball', 'ghost', 'blob'].includes(spec.body);
  const hs = Math.max(0.6, Math.min(1.5, Number(spec.headSize ?? 1)));
  if (oneHead) {
    const bodyH = 100 - L - (spec.body === 'ball' ? 6 : 0);
    const bw = spec.body === 'ball' ? bodyH * 0.96 : spec.body === 'blob' ? bodyH * 0.8 : bodyH * 0.74;
    const top = -(L + bodyH);
    return { L, bodyTop: top, bodyBot: -L, bw, oneHead, face: { cx: 0, cy: top + bodyH * 0.34, w: bw * 0.78 }, shoulderY: top + bodyH * 0.55 };
  }
  const headH = 42 * hs, headW = spec.body === 'robot' || spec.body === 'box' ? headH * 1.15 : headH * 1.02;
  const bodyTop = -(100 - headH * 0.92);
  const bodyH = -bodyTop - L;
  const bw = spec.body === 'robot' || spec.body === 'box' ? 40 : spec.body === 'critter' ? 42 : 34;
  const cy = bodyTop - headH * 0.42;
  return { L, bodyTop, bodyBot: -L, bw: Math.min(bw, bodyH * 1.2), oneHead, head: { cx: 0, cy, w: headW, h: headH }, face: { cx: 0, cy: cy + headH * 0.06, w: headW * 0.82 }, shoulderY: bodyTop + bodyH * 0.2 };
}

function stroke(ctx: Ctx, lw: number, col: string) { if (lw > 0) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); } }

function proceduralRig(ctx: Ctx, spec: ReturnType<typeof withDefaults>, pal: Pal, P: Pose, expr: Face, live: CharLive, blink: number, lw: number, walkPh: number) {
  const g = geometry(spec);
  // Tail behind everything.
  if (['cat', 'dog', 'fox', 'monster', 'mouse'].includes(spec.species)) tail(ctx, spec, pal, g, lw, live.t);
  if (spec.accessories.includes('cape')) cape(ctx, pal, g, lw, live.t);
  // Legs.
  if (g.L > 0) {
    for (const side of [-1, 1]) {
      const ph = walkPh + (side > 0 ? Math.PI : 0);
      const fx = side * g.bw * 0.2 + (P.walk ? Math.sin(ph) * 6 : 0);
      const lift = P.walk ? Math.max(0, Math.cos(ph)) * 4 : 0;
      hose(ctx, side * g.bw * 0.2, -g.L - 1, fx, -lift - 2, 0, 5.4, pal.body, pal.outline, lw);
      ctx.beginPath(); ctx.ellipse(fx + side * 1.6, -lift - 2, 5.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.shoes; ctx.fill(); stroke(ctx, lw * 0.8, pal.outline);
    }
  }
  // Arms behind the body when relaxed, in front when raised (reads better).
  const armBehind = (a: number) => a < 35;
  if (spec.arms) for (const side of [-1, 1] as const) if (armBehind(side < 0 ? P.armL : P.armR)) arm(ctx, side, g, P, pal, lw, spec);
  // Body.
  bodyShape(ctx, spec, g, pal, lw, live.t);
  if (spec.accessories.includes('labcoat')) labcoat(ctx, g, lw, pal);
  if (spec.accessories.includes('bowtie')) bowtie(ctx, g, pal, lw);
  if (spec.accessories.includes('scarf')) scarf(ctx, g, pal, lw);
  // Head (or the face on a one-piece body), tilting at the neck.
  ctx.save();
  const pivotY = g.oneHead ? g.bodyBot : g.bodyTop;
  const tilt = P.headTilt + (expr.tilt ?? 0) * 0.6;
  ctx.translate(0, pivotY + P.nod * 0.6);
  ctx.rotate((g.oneHead ? tilt * 0.35 : tilt) * D2R);
  ctx.translate(0, -pivotY);
  if (!g.oneHead && g.head) headShape(ctx, spec, g, pal, lw);
  ears(ctx, spec, g, pal, lw, 'front');
  hair(ctx, spec, g, pal, lw);
  face(ctx, spec, g, pal, P, expr, live, blink, lw);
  hats(ctx, spec, g, pal, lw, live.t);
  extras(ctx, g, pal, expr.extra, live.t, lw);
  ctx.restore();
  if (spec.arms) for (const side of [-1, 1] as const) if (!armBehind(side < 0 ? P.armL : P.armR)) arm(ctx, side, g, P, pal, lw, spec);
}

/** A rubber-hose limb from (x0,y0) to (x1,y1), bowed by `bow` units. */
function hose(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, bow: number, w: number, fill: string, line: string, lw: number) {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bow, cy = my + (dx / len) * bow;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (lw > 0) { ctx.lineWidth = w + lw * 2; ctx.strokeStyle = line; ctx.stroke(); }
  ctx.lineWidth = w; ctx.strokeStyle = fill; ctx.stroke();
}

function arm(ctx: Ctx, side: -1 | 1, g: Geo, P: Pose, pal: Pal, lw: number, spec: ReturnType<typeof withDefaults>, handCol?: string) {
  const a = (side < 0 ? P.armL : P.armR) * D2R, b = (side < 0 ? P.elbowL : P.elbowR) * D2R;
  const sx = side * g.bw * 0.46, sy = g.shoulderY;
  const seg = spec.body === 'ball' || spec.body === 'blob' ? 11 : 13;
  // Angles from "hanging down", rotating outward; the forearm bends up from there.
  const ex = sx + side * Math.sin(a) * seg, ey = sy + Math.cos(a) * seg;
  const a2 = a + b;
  const hx = ex + side * Math.sin(a2) * seg, hy = ey + Math.cos(a2) * seg;
  const armCol = spec.accessories.includes('labcoat') ? '#f4f6fb' : pal.body;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(ex, ey, hx, hy);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (lw > 0) { ctx.lineWidth = 5.6 + lw * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); }
  ctx.lineWidth = 5.6; ctx.strokeStyle = armCol; ctx.stroke();
  hand(ctx, hx, hy, a2, side, side < 0 ? P.handL : P.handR, pal, lw, handCol ?? (spec.body === 'robot' ? '#d9dee8' : spec.body === 'human' && spec.colors?.skin ? spec.colors.skin : pal.body));
}

function hand(ctx: Ctx, x: number, y: number, ang: number, side: number, kind: string, pal: Pal, lw: number, col: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-side * ang);
  ctx.fillStyle = col;
  const outline = () => stroke(ctx, lw * 0.85, pal.outline);
  if (kind === 'point') {
    ctx.beginPath(); ctx.ellipse(0, 1, 4, 4.2, 0, 0, Math.PI * 2); ctx.fill(); outline();
    ctx.beginPath(); ctx.roundRect?.(-1.4, 3, 2.8, 7, 1.4); ctx.fill(); outline();
  } else if (kind === 'thumb') {
    ctx.beginPath(); ctx.ellipse(0, 1, 4.2, 4.2, 0, 0, Math.PI * 2); ctx.fill(); outline();
    ctx.beginPath(); ctx.roundRect?.(side * 2 - 1.4, -6, 2.8, 6.5, 1.4); ctx.fill(); outline();
  } else if (kind === 'fist') {
    ctx.beginPath(); ctx.ellipse(0, 1, 3.8, 3.8, 0, 0, Math.PI * 2); ctx.fill(); outline();
  } else {
    // Open mitten: the thumb first, so the palm covers its root.
    ctx.beginPath(); ctx.ellipse(-side * 3.4, 0.2, 1.9, 2.8, -side * 0.6, 0, Math.PI * 2); ctx.fill(); outline();
    ctx.beginPath(); ctx.ellipse(0, 2.2, 4.2, 4.8, 0, 0, Math.PI * 2); ctx.fill(); outline();
  }
  ctx.restore();
}

function bodyShape(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, lw: number, t: number) {
  const top = g.bodyTop, bot = g.bodyBot, w = g.bw, h = bot - top;
  ctx.beginPath();
  switch (spec.body) {
    case 'ball': ctx.ellipse(0, top + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); break;
    case 'blob': {
      const k = Math.sin(t * 2.1) * 0.8;
      ctx.moveTo(-w / 2, bot); ctx.bezierCurveTo(-w * 0.62, top + h * 0.2, -w * 0.25, top - 2 + k, 0, top + k);
      ctx.bezierCurveTo(w * 0.25, top - 2 - k, w * 0.62, top + h * 0.2, w / 2, bot); ctx.closePath(); break;
    }
    case 'ghost': {
      ctx.moveTo(-w / 2, bot); ctx.lineTo(-w / 2, top + w / 2); ctx.arc(0, top + w / 2, w / 2, Math.PI, 0); ctx.lineTo(w / 2, bot);
      const waves = 4;
      for (let i = waves; i > 0; i--) { const x0 = -w / 2 + (w * i) / waves, x1 = -w / 2 + (w * (i - 1)) / waves; ctx.quadraticCurveTo((x0 + x1) / 2, bot - 5 + Math.sin(t * 4 + i) * 1.5, x1, bot); }
      ctx.closePath(); break;
    }
    case 'robot': case 'box': ctx.roundRect?.(-w / 2, top, w, h, spec.body === 'box' ? 4 : 8); break;
    case 'human': ctx.roundRect?.(-w / 2, top, w, h + 2, [w * 0.42, w * 0.42, 6, 6]); break;
    case 'critter': ctx.ellipse(0, top + h * 0.52, w / 2, h * 0.56, 0, 0, Math.PI * 2); break;
    default: { // bean
      ctx.moveTo(0, top); ctx.bezierCurveTo(w * 0.56, top, w * 0.56, bot, w * 0.08, bot);
      ctx.lineTo(-w * 0.08, bot); ctx.bezierCurveTo(-w * 0.56, bot, -w * 0.56, top, 0, top); ctx.closePath();
    }
  }
  ctx.fillStyle = pal.body; ctx.fill(); stroke(ctx, spec.outline, pal.outline);
  // Belly patch or robot panel.
  if (pal.belly) {
    ctx.save(); ctx.clip();
    ctx.beginPath();
    if (g.oneHead) ctx.ellipse(0, bot - h * 0.22, w * 0.34, h * 0.26, 0, 0, Math.PI * 2);
    else ctx.ellipse(0, top + h * 0.58, w * 0.3, h * 0.36, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.belly; ctx.fill(); ctx.restore();
  }
  if (spec.body === 'robot') {
    ctx.beginPath(); ctx.roundRect?.(-w * 0.26, top + h * 0.22, w * 0.52, h * 0.3, 3); ctx.fillStyle = pal.visor; ctx.fill();
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-w * 0.13 + i * w * 0.13, top + h * 0.37, 1.6, 0, Math.PI * 2); ctx.fillStyle = i === 1 ? pal.accent : '#5ee6a8'; ctx.fill(); }
  }
  void lw;
}

function headShape(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, lw: number) {
  const hd = g.head!;
  ears(ctx, spec, g, pal, lw, 'back');
  ctx.beginPath();
  if (spec.body === 'robot' || spec.body === 'box') ctx.roundRect?.(-hd.w / 2, hd.cy - hd.h / 2, hd.w, hd.h, spec.body === 'box' ? 5 : 11);
  else if (spec.species === 'bird') ctx.ellipse(0, hd.cy, hd.w / 2, hd.h / 2, 0, 0, Math.PI * 2);
  else ctx.ellipse(0, hd.cy, hd.w / 2, hd.h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = spec.body === 'human' && spec.colors?.skin ? spec.colors.skin : pal.body; ctx.fill(); stroke(ctx, spec.outline, pal.outline);
  if (spec.body === 'robot') {
    // Face plate (the eyes glow on it).
    ctx.beginPath(); ctx.roundRect?.(-hd.w * 0.38, hd.cy - hd.h * 0.27, hd.w * 0.76, hd.h * 0.56, 8); ctx.fillStyle = pal.visor; ctx.fill();
  }
}

function ears(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, lw: number, layer: 'back' | 'front') {
  const s = spec.species;
  if (s === 'none' || s === 'bird' || s === 'alien') { if (layer === 'back' && s === 'alien') antennae(ctx, g, pal, lw, '#b6ff5c'); return; }
  if (layer !== 'back' && !g.oneHead) return;
  if (layer === 'front' && !g.oneHead) return;
  const top = g.oneHead ? g.bodyTop + 4 : g.head!.cy - g.head!.h / 2 + 3;
  const half = g.oneHead ? g.bw * 0.32 : g.head!.w * 0.34;
  const inner = pal.cheek;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x = side * half;
    if (s === 'cat' || s === 'fox') { ctx.moveTo(x - side * 7, top + 3); ctx.lineTo(x + side * 2, top - 13); ctx.lineTo(x + side * 8, top + 4); ctx.closePath(); }
    else if (s === 'bear' || s === 'mouse') { const r = s === 'mouse' ? 10 : 6.5; ctx.arc(x + side * 2, top - 1, r, 0, Math.PI * 2); }
    else if (s === 'bunny') ctx.ellipse(x * 0.7, top - 15, 4.5, 15, side * 0.15, 0, Math.PI * 2);
    else if (s === 'dog') ctx.ellipse(x + side * 6, top + 8, 5, 11, -side * 0.35, 0, Math.PI * 2);
    else if (s === 'monster') { ctx.moveTo(x - side * 3, top + 2); ctx.quadraticCurveTo(x + side * 6, top - 10, x + side * 1, top - 16); ctx.quadraticCurveTo(x + side * 3, top - 4, x + side * 5, top + 3); ctx.closePath(); }
    ctx.fillStyle = s === 'monster' ? '#f4ecd8' : pal.body; ctx.fill(); stroke(ctx, lw, pal.outline);
    if (s === 'cat' || s === 'fox' || s === 'bunny' || s === 'bear' || s === 'mouse') {
      ctx.beginPath();
      if (s === 'bunny') ctx.ellipse(x * 0.7, top - 15, 2, 10, side * 0.15, 0, Math.PI * 2);
      else if (s === 'bear' || s === 'mouse') ctx.arc(x + side * 2, top - 1, s === 'mouse' ? 6 : 3.5, 0, Math.PI * 2);
      else { ctx.moveTo(x - side * 3.5, top + 1); ctx.lineTo(x + side * 2, top - 7); ctx.lineTo(x + side * 4.5, top + 2); ctx.closePath(); }
      ctx.fillStyle = inner; ctx.globalAlpha *= 0.7; ctx.fill(); ctx.globalAlpha /= 0.7;
    }
  }
}

function antennae(ctx: Ctx, g: Geo, pal: Pal, lw: number, tip: string) {
  const top = g.oneHead ? g.bodyTop : g.head!.cy - g.head!.h / 2;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 5, top + 2); ctx.quadraticCurveTo(side * 9, top - 8, side * 7, top - 14);
    ctx.lineWidth = 1.6 + lw * 0.3; ctx.strokeStyle = pal.outline; ctx.stroke();
    ctx.beginPath(); ctx.arc(side * 7, top - 15, 2.6, 0, Math.PI * 2); ctx.fillStyle = tip; ctx.fill(); stroke(ctx, lw * 0.6, pal.outline);
  }
}

function tail(ctx: Ctx, spec: ReturnType<typeof withDefaults>, pal: Pal, g: Geo, lw: number, t: number) {
  const y = g.bodyBot - 8, x = -g.bw * 0.4;
  const wag = Math.sin(t * 3) * 4;
  ctx.beginPath(); ctx.moveTo(x + 4, y);
  if (spec.species === 'fox') { ctx.quadraticCurveTo(x - 14, y - 6 + wag, x - 16, y - 18 + wag); ctx.quadraticCurveTo(x - 4, y - 14, x + 4, y - 4); ctx.fillStyle = pal.body; ctx.fill(); stroke(ctx, lw, pal.outline); return; }
  ctx.quadraticCurveTo(x - 12, y - 2, x - 12 + wag * 0.5, y - 16);
  ctx.lineCap = 'round';
  if (lw > 0) { ctx.lineWidth = 4 + lw * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); }
  ctx.lineWidth = 4; ctx.strokeStyle = pal.body; ctx.stroke();
}

function cape(ctx: Ctx, pal: Pal, g: Geo, lw: number, t: number) {
  const y0 = g.shoulderY - 2, w = g.bw;
  const fl = Math.sin(t * 2.4) * 3;
  ctx.beginPath(); ctx.moveTo(-w * 0.4, y0); ctx.lineTo(w * 0.4, y0); ctx.quadraticCurveTo(w * 0.7 + fl, g.bodyBot - 4, w * 0.55 + fl, g.bodyBot + 2);
  ctx.lineTo(-w * 0.55 + fl, g.bodyBot + 2); ctx.quadraticCurveTo(-w * 0.7 + fl, g.bodyBot - 4, -w * 0.4, y0); ctx.closePath();
  ctx.fillStyle = '#d9334f'; ctx.fill(); stroke(ctx, lw, pal.outline);
}

function labcoat(ctx: Ctx, g: Geo, lw: number, pal: Pal) {
  const w = g.bw, top = g.shoulderY - 3, bot = g.bodyBot + 1;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * w * 0.08, top); ctx.lineTo(side * w * 0.5, top + 3); ctx.lineTo(side * w * 0.52, bot); ctx.lineTo(side * w * 0.1, bot); ctx.closePath();
    ctx.fillStyle = '#f4f6fb'; ctx.fill(); stroke(ctx, lw * 0.8, pal.outline);
  }
}

function bowtie(ctx: Ctx, g: Geo, pal: Pal, lw: number) {
  const y = g.oneHead ? g.face.cy + g.face.w * 0.62 : g.bodyTop + 3;
  ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-7, y - 4); ctx.lineTo(-7, y + 4); ctx.closePath(); ctx.moveTo(0, y); ctx.lineTo(7, y - 4); ctx.lineTo(7, y + 4); ctx.closePath();
  ctx.fillStyle = pal.accent; ctx.fill(); stroke(ctx, lw * 0.7, pal.outline);
  ctx.beginPath(); ctx.arc(0, y, 2, 0, Math.PI * 2); ctx.fill(); stroke(ctx, lw * 0.6, pal.outline);
}

function scarf(ctx: Ctx, g: Geo, pal: Pal, lw: number) {
  // One-piece bodies have no neck: the scarf sits just under the mouth, its tail hangs to the side.
  const y = g.oneHead ? g.face.cy + g.face.w * 0.5 : g.bodyTop + 2, w = g.oneHead ? g.bw * 0.9 : g.bw * 0.92;
  ctx.beginPath(); ctx.roundRect?.(-w / 2, y - 3, w, 6, 3); ctx.fillStyle = pal.accent; ctx.fill(); stroke(ctx, lw * 0.8, pal.outline);
  ctx.beginPath(); ctx.moveTo(w * 0.28, y + 1); ctx.lineTo(w * 0.42, y + 11); ctx.lineTo(w * 0.32, y + 12); ctx.lineTo(w * 0.2, y + 2); ctx.closePath(); ctx.fill(); stroke(ctx, lw * 0.8, pal.outline);
}

function hair(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, lw: number) {
  if (spec.hair === 'none') return;
  const top = g.oneHead ? g.bodyTop : g.head!.cy - g.head!.h / 2;
  const hw = g.oneHead ? g.bw * 0.5 : g.head!.w * 0.5;
  ctx.fillStyle = pal.hair;
  ctx.beginPath();
  switch (spec.hair) {
    case 'tuft': ctx.moveTo(-3, top + 2); ctx.quadraticCurveTo(-4, top - 9, 3, top - 10); ctx.quadraticCurveTo(0, top - 4, 4, top + 2); ctx.closePath(); break;
    case 'spiky': ctx.moveTo(-hw * 0.9, top + 7); for (let i = 0; i <= 6; i++) { const x = -hw * 0.9 + (hw * 1.8 * i) / 6; ctx.lineTo(x, top + (i % 2 ? -7 : 3)); } ctx.lineTo(hw * 0.9, top + 7); ctx.closePath(); break;
    case 'mohawk': ctx.moveTo(-3, top + 3); for (let i = 0; i <= 4; i++) ctx.lineTo(-3 + i * 1.5, top - 12 + (i % 2) * 5); ctx.lineTo(4, top + 3); ctx.closePath(); break;
    case 'bob': ctx.moveTo(-hw * 1.05, top + hw * 1.1); ctx.bezierCurveTo(-hw * 1.25, top - hw * 0.25, hw * 1.25, top - hw * 0.25, hw * 1.05, top + hw * 1.1); ctx.lineTo(hw * 0.75, top + hw * 0.5); ctx.quadraticCurveTo(0, top + hw * 0.15, -hw * 0.75, top + hw * 0.5); ctx.closePath(); break;
    case 'long': ctx.moveTo(-hw * 1.05, top + hw * 1.9); ctx.bezierCurveTo(-hw * 1.3, top - hw * 0.3, hw * 1.3, top - hw * 0.3, hw * 1.05, top + hw * 1.9); ctx.lineTo(hw * 0.78, top + hw * 1.9); ctx.lineTo(hw * 0.75, top + hw * 0.45); ctx.quadraticCurveTo(0, top + hw * 0.1, -hw * 0.75, top + hw * 0.45); ctx.lineTo(-hw * 0.78, top + hw * 1.9); ctx.closePath(); break;
    case 'curly': for (let i = 0; i < 7; i++) { const a = Math.PI + (Math.PI * i) / 6; ctx.moveTo(Math.cos(a) * hw * 0.85 + 5, top + hw * 0.55 + Math.sin(a) * hw * 0.62); ctx.arc(Math.cos(a) * hw * 0.85, top + hw * 0.55 + Math.sin(a) * hw * 0.62, 5, 0, Math.PI * 2); } break;
    case 'bun': ctx.arc(0, top - 4, 6.5, 0, Math.PI * 2); ctx.moveTo(-hw, top + hw * 0.6); ctx.bezierCurveTo(-hw * 1.1, top - hw * 0.2, hw * 1.1, top - hw * 0.2, hw, top + hw * 0.6); ctx.quadraticCurveTo(0, top + hw * 0.2, -hw, top + hw * 0.6); break;
  }
  ctx.fill(); stroke(ctx, lw * 0.8, pal.outline);
}

function hats(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, lw: number, t: number) {
  const acc = spec.accessories;
  const top = g.oneHead ? g.bodyTop : g.head!.cy - g.head!.h / 2;
  const hw = g.oneHead ? g.bw * 0.42 : g.head!.w * 0.5;
  const outline = () => stroke(ctx, lw * 0.9, pal.outline);
  if (acc.includes('antenna') && spec.species !== 'alien') {
    ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(0, top - 10); ctx.lineWidth = 1.8 + lw * 0.3; ctx.strokeStyle = pal.outline; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, top - 12, 3, 0, Math.PI * 2); ctx.fillStyle = Math.sin(t * 5) > 0 ? pal.accent : '#ff5a5a'; ctx.fill(); outline();
  }
  if (acc.includes('horns')) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * hw * 0.5, top + 3); ctx.quadraticCurveTo(s * hw * 0.85, top - 6, s * hw * 0.6, top - 12); ctx.quadraticCurveTo(s * hw * 0.55, top - 3, s * hw * 0.25, top + 2); ctx.closePath(); ctx.fillStyle = '#f4ecd8'; ctx.fill(); outline(); }
  if (acc.includes('headphones')) {
    ctx.beginPath(); ctx.arc(0, top + hw * 0.75, hw * 1.02, Math.PI * 1.05, Math.PI * 1.95); ctx.lineWidth = 3 + lw; ctx.strokeStyle = pal.outline; ctx.stroke();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect?.(s * hw * 1.02 - 4, top + hw * 0.55, 8, 12, 3); ctx.fillStyle = pal.accent; ctx.fill(); outline(); }
  }
  ctx.beginPath();
  if (acc.includes('cap')) { ctx.moveTo(-hw * 0.95, top + 5); ctx.bezierCurveTo(-hw, top - hw * 0.55, hw, top - hw * 0.55, hw * 0.95, top + 5); ctx.closePath(); ctx.fillStyle = pal.accent; ctx.fill(); outline(); ctx.beginPath(); ctx.ellipse(hw * 0.65, top + 5, hw * 0.6, 2.6, 0, 0, Math.PI * 2); ctx.fill(); outline(); }
  else if (acc.includes('tophat')) { ctx.roundRect?.(-hw * 0.55, top - 20, hw * 1.1, 21, 2); ctx.fillStyle = '#1e1b26'; ctx.fill(); outline(); ctx.beginPath(); ctx.ellipse(0, top + 1, hw * 0.95, 3, 0, 0, Math.PI * 2); ctx.fill(); outline(); ctx.beginPath(); ctx.rect(-hw * 0.55, top - 6, hw * 1.1, 3.5); ctx.fillStyle = pal.accent; ctx.fill(); }
  else if (acc.includes('beanie')) { ctx.moveTo(-hw * 0.98, top + 6); ctx.bezierCurveTo(-hw, top - hw * 0.7, hw, top - hw * 0.7, hw * 0.98, top + 6); ctx.closePath(); ctx.fillStyle = pal.accent; ctx.fill(); outline(); ctx.beginPath(); ctx.arc(0, top - hw * 0.5, 3.4, 0, Math.PI * 2); ctx.fill(); outline(); }
  else if (acc.includes('gradcap')) { ctx.moveTo(-hw * 1.05, top - 3); ctx.lineTo(0, top - 10); ctx.lineTo(hw * 1.05, top - 3); ctx.lineTo(0, top + 4); ctx.closePath(); ctx.fillStyle = '#1e1b26'; ctx.fill(); outline(); ctx.beginPath(); ctx.moveTo(0, top - 4); ctx.lineTo(hw * 0.8, top + 2); ctx.lineTo(hw * 0.8, top + 9); ctx.lineWidth = 1.2; ctx.strokeStyle = pal.accent; ctx.stroke(); }
  else if (acc.includes('crown')) { ctx.moveTo(-hw * 0.6, top + 2); ctx.lineTo(-hw * 0.6, top - 8); ctx.lineTo(-hw * 0.3, top - 3); ctx.lineTo(0, top - 11); ctx.lineTo(hw * 0.3, top - 3); ctx.lineTo(hw * 0.6, top - 8); ctx.lineTo(hw * 0.6, top + 2); ctx.closePath(); ctx.fillStyle = '#ffcc33'; ctx.fill(); outline(); }
}

function face(ctx: Ctx, spec: ReturnType<typeof withDefaults>, g: Geo, pal: Pal, P: Pose, e: Face, live: CharLive, blink: number, lw: number) {
  const f = g.face;
  const turn = Math.max(-1, Math.min(1, P.turn));
  const cx = f.cx + turn * f.w * 0.16;
  const ex = f.w * 0.21 * (1 - Math.abs(turn) * 0.15), ey = f.cy - f.w * 0.05;
  const er = f.w * (spec.eyes === 'dot' ? 0.07 : spec.eyes === 'oval' ? 0.11 : 0.13);
  const idleX = Math.sin(live.t * 0.7 + live.seed * 9) > 0.86 ? 0.4 : 0;
  const lookX = Math.max(-1, Math.min(1, P.lookX + (e.look?.[0] ?? 0) + idleX + turn * 0.5));
  const lookY = Math.max(-1, Math.min(1, P.lookY + (e.look?.[1] ?? 0)));
  const screen = spec.eyes === 'screen' || spec.body === 'robot';
  const eyeCol = screen ? '#7cf0ff' : pal.iris;
  // Cheeks.
  if (e.blush > 0.01) for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * ex * 1.45, ey + er * 1.9, er * 1.1, er * 0.6, 0, 0, Math.PI * 2); ctx.fillStyle = withA(pal.cheek, 0.55 * e.blush); ctx.fill(); }
  // Beak or snout.
  if (spec.species === 'bird') { ctx.beginPath(); ctx.moveTo(cx - 4, ey + er * 1.7); ctx.lineTo(cx + 4, ey + er * 1.7); ctx.lineTo(cx, ey + er * 3.2); ctx.closePath(); ctx.fillStyle = '#ffb02e'; ctx.fill(); stroke(ctx, lw * 0.7, pal.outline); }
  else if (['bear', 'dog', 'mouse', 'cat', 'fox'].includes(spec.species)) { ctx.beginPath(); ctx.ellipse(cx, ey + er * 1.85, er * 0.65, er * 0.45, 0, 0, Math.PI * 2); ctx.fillStyle = pal.outline; ctx.fill(); }
  // Eyes.
  for (const s of [-1, 1] as const) {
    const x = cx + s * ex, y = ey;
    let shape = e.eye;
    if (shape === 'wink') shape = s < 0 ? 'happy' : 'normal';
    const open = Math.max(0, (e.open ?? 0.9) * (1 - blink));
    if (blink > 0.85 && shape !== 'happy' && shape !== 'x') shape = 'closed';
    eye(ctx, x, y, er, s, shape, open, e.pupil, lookX, lookY, eyeCol, pal, lw, screen, spec.eyes);
  }
  // Brows (not on screen faces: those read through eye shapes).
  if (!screen) for (const s of [-1, 1]) {
    const bx = cx + s * ex, by = ey - er * 1.75 + e.brow[1] * 0.6;
    const tilt = s * e.brow[0] * D2R;
    ctx.save(); ctx.translate(bx, by); ctx.rotate(-tilt);
    ctx.beginPath(); ctx.moveTo(-er * 0.9, 0); ctx.quadraticCurveTo(0, -er * 0.35, er * 0.9, 0);
    ctx.lineWidth = Math.max(1.6, er * 0.42); ctx.lineCap = 'round'; ctx.strokeStyle = spec.hair !== 'none' ? pal.hair : pal.outline; ctx.stroke();
    ctx.restore();
  }
  // Mouth: the expression's shape, opened and rounded by speech.
  const talking = live.viseme && P.talk > 0.5 ? VIS[live.viseme] : undefined;
  mouth(ctx, cx, ey + er * (spec.species === 'bird' ? 3.9 : 2.75), f.w, e, talking, pal, lw, screen, eyeCol);
}

function withA(col: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(col);
  if (!m) return col;
  const v = parseInt(m[1], 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function eye(ctx: Ctx, x: number, y: number, r: number, side: number, shape: EyeShape, open: number, pupil: number, lx: number, ly: number, col: string, pal: Pal, lw: number, screen: boolean, style: string) {
  ctx.save();
  ctx.translate(x, y);
  const lineW = Math.max(1.4, r * 0.38);
  const arc = (up: boolean) => { ctx.beginPath(); if (up) { ctx.moveTo(-r, r * 0.25); ctx.quadraticCurveTo(0, -r * 1.05, r, r * 0.25); } else { ctx.moveTo(-r, -r * 0.1); ctx.quadraticCurveTo(0, r * 0.75, r, -r * 0.1); } ctx.lineWidth = lineW; ctx.lineCap = 'round'; ctx.strokeStyle = col; ctx.stroke(); };
  if (shape === 'happy') { arc(true); ctx.restore(); return; }
  if (shape === 'closed' || open < 0.08) { arc(false); ctx.restore(); return; }
  if (shape === 'x') { ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.7); ctx.lineTo(r * 0.7, r * 0.7); ctx.moveTo(r * 0.7, -r * 0.7); ctx.lineTo(-r * 0.7, r * 0.7); ctx.lineWidth = lineW; ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); return; }
  if (shape === 'heart') { heartPath(ctx, 0, 0, r * 1.25); ctx.fillStyle = '#ff4d79'; ctx.fill(); ctx.restore(); return; }
  if (shape === 'star') { starPath(ctx, 0, 0, r * 1.25, r * 0.55); ctx.fillStyle = screen ? col : '#ffcc33'; ctx.fill(); stroke(ctx, lw * 0.6, pal.outline); ctx.restore(); return; }
  const oy = shape === 'sad' ? 0.15 : 0;
  if (screen) {
    // LED eyes: a glowing capsule that squashes to a line.
    ctx.beginPath(); ctx.roundRect?.(-r * 0.75 + lx * r * 0.3, -r * open + oy * r + ly * r * 0.3, r * 1.5, Math.max(r * 0.3, r * 2 * open), r * 0.7);
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = r * 1.2; ctx.fill();
    ctx.restore(); return;
  }
  const wide = shape === 'wide' ? 1.18 : 1;
  const ry = r * wide * Math.min(1.15, open), rx = r * wide;
  if (style === 'dot') {
    ctx.beginPath(); ctx.ellipse(lx * r * 0.35, ly * r * 0.35, rx * 0.8, Math.max(r * 0.12, ry * 0.95), 0, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.beginPath(); ctx.arc(lx * r * 0.35 - r * 0.25, ly * r * 0.35 - ry * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  } else {
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry * (style === 'oval' ? 1.25 : 1), 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill(); stroke(ctx, lw * 0.6, pal.outline);
    ctx.save(); ctx.clip();
    const pr = r * 0.52 * pupil;
    ctx.beginPath(); ctx.arc(lx * r * 0.42, ly * r * 0.42 + oy * r, pr, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.beginPath(); ctx.arc(lx * r * 0.42 - pr * 0.35, ly * r * 0.42 - pr * 0.4, pr * 0.32, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    // Sad eyes droop at the outer corner; half-open lids cover the top.
    if (shape === 'sad') { ctx.beginPath(); ctx.moveTo(-rx * 1.2, -ry * 1.2); ctx.lineTo(rx * 1.2, -ry * 1.2); ctx.lineTo(side * rx * 1.2, -ry * 0.2); ctx.closePath(); ctx.fillStyle = pal.body; ctx.fill(); }
    if (open < 0.86 || shape === 'half') {
      const lid = (shape === 'half' ? Math.min(open, 0.6) : open);
      ctx.beginPath(); ctx.rect(-rx * 1.3, -ry * 1.4, rx * 2.6, ry * 1.4 * (1 - lid) * 1.4); ctx.fillStyle = pal.body; ctx.fill();
    }
    ctx.restore();
    if (open < 0.86 || shape === 'half') {
      const lid = (shape === 'half' ? Math.min(open, 0.6) : open);
      const ly2 = -ry + ry * 1.96 * (1 - lid);
      ctx.beginPath(); ctx.moveTo(-rx * 1.05, ly2); ctx.lineTo(rx * 1.05, ly2); ctx.lineWidth = Math.max(1, lw * 0.7); ctx.strokeStyle = pal.outline; ctx.stroke();
    }
  }
  ctx.restore();
}

function mouth(ctx: Ctx, cx: number, cy: number, fw: number, e: Face, talk: typeof VIS[string] | undefined, pal: Pal, lw: number, screen: boolean, glow: string) {
  const W = fw * (talk ? talk.width * 0.7 + e.mwidth * 0.3 : e.mwidth) * 0.62;
  const open = talk ? talk.open * 0.8 + e.mopen * 0.2 : e.mopen;
  const curve = (talk ? e.curve * 0.5 : e.curve) * fw * 0.09;
  const round = talk?.round ?? (e.mouth === 'o' ? 1 : 0);
  const dark = screen ? glow : '#3a1420';
  ctx.save();
  ctx.translate(cx, cy);
  if (screen) { ctx.shadowColor = glow; ctx.shadowBlur = fw * 0.05; }
  if (open < 0.06 && round < 0.5) {
    ctx.beginPath();
    if (e.mouth === 'wave') { ctx.moveTo(-W / 2, 0); ctx.bezierCurveTo(-W / 6, -fw * 0.04, W / 6, fw * 0.04, W / 2, 0); }
    else if (e.mouth === 'smirk') { ctx.moveTo(-W / 2, curve * 0.1); ctx.quadraticCurveTo(W * 0.1, curve * 0.6, W / 2, -Math.abs(curve) * 0.9 - fw * 0.02); }
    else { ctx.moveTo(-W / 2, -curve * 0.25); ctx.quadraticCurveTo(0, curve, W / 2, -curve * 0.25); }
    ctx.lineWidth = Math.max(1.6, fw * 0.035); ctx.lineCap = 'round'; ctx.strokeStyle = screen ? glow : pal.outline; ctx.stroke();
    ctx.restore(); return;
  }
  const H = Math.max(fw * 0.04, open * fw * 0.24);
  ctx.beginPath();
  if (round > 0.5) ctx.ellipse(0, H * 0.3, Math.max(W * 0.5, fw * 0.05), H * 0.62, 0, 0, Math.PI * 2);
  else {
    // A D-shaped open mouth: the top lip follows the expression's curve, the jaw drops below it.
    ctx.moveTo(-W / 2, -curve * 0.25);
    ctx.quadraticCurveTo(0, curve * 0.35, W / 2, -curve * 0.25);
    ctx.quadraticCurveTo(W * 0.42, H + curve * 0.6, 0, H + curve * 0.55);
    ctx.quadraticCurveTo(-W * 0.42, H + curve * 0.6, -W / 2, -curve * 0.25);
    ctx.closePath();
  }
  ctx.fillStyle = dark; ctx.fill();
  if (!screen) {
    ctx.save(); ctx.clip();
    if ((talk?.teeth || e.mouth === 'teeth') && !talk?.tongue) { ctx.fillStyle = '#fff'; ctx.fillRect(-W / 2, -fw, W, fw + H * 0.32); }
    if (talk?.tongue || e.mouth === 'tongue' || (open > 0.5 && round < 0.5)) { ctx.beginPath(); ctx.ellipse(0, H + curve * 0.5, W * 0.28, H * 0.42, 0, 0, Math.PI * 2); ctx.fillStyle = '#ff6f8a'; ctx.fill(); }
    ctx.restore();
    stroke(ctx, Math.max(1.2, lw * 0.75), pal.outline);
  }
  ctx.restore();
}

function heartPath(ctx: Ctx, x: number, y: number, s: number) {
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.7);
  ctx.bezierCurveTo(x - s * 1.2, y - s * 0.1, x - s * 0.5, y - s * 0.95, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.95, x + s * 1.2, y - s * 0.1, x, y + s * 0.7); ctx.closePath();
}
function starPath(ctx: Ctx, x: number, y: number, R: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath();
}

/** Emotion symbols around the head (sweat drop, tear, anger mark, ?, !, zzz…). */
function extras(ctx: Ctx, g: Geo, pal: Pal, kind: Extra, t: number, lw: number) {
  if (!kind) return;
  const f = g.face, top = g.oneHead ? g.bodyTop : g.head!.cy - g.head!.h / 2;
  const R = f.w * 0.55;
  const bob = Math.sin(t * 3) * 1.2;
  ctx.save();
  const label = (txt: string, x: number, y: number, size: number, col: string) => { ctx.font = `800 ${size}px "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.lineWidth = Math.max(1, lw * 0.8); ctx.strokeStyle = pal.outline; ctx.strokeText(txt, x, y); ctx.fillText(txt, x, y); };
  switch (kind) {
    case 'sweat': { const x = f.cx + R * 0.95, y = f.cy - R * 0.35 + ((t * 6) % 6); ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.quadraticCurveTo(x + 4, y + 1, x, y + 3); ctx.quadraticCurveTo(x - 4, y + 1, x, y - 5); ctx.fillStyle = '#8fd8ff'; ctx.fill(); stroke(ctx, lw * 0.6, pal.outline); break; }
    case 'tear': for (const s of [-1, 1]) { const x = f.cx + s * f.w * 0.24, y = f.cy + ((t * 14 + (s > 0 ? 4 : 0)) % 12); ctx.beginPath(); ctx.ellipse(x, y, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fillStyle = '#8fd8ff'; ctx.fill(); } break;
    case 'anger': { const x = f.cx + R * 0.85, y = top + 4 + bob; ctx.lineWidth = 2; ctx.strokeStyle = '#ff3b3b'; for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(x, y); ctx.rotate((i * Math.PI) / 2); ctx.beginPath(); ctx.moveTo(1.5, -1.5); ctx.quadraticCurveTo(4, -1, 4, -5); ctx.stroke(); ctx.restore(); } break; }
    case 'question': label('?', f.cx + R * 0.95, top - 2 + bob, 16, '#ffffff'); break;
    case 'exclaim': label('!', f.cx + R * 0.95, top - 2 + bob, 17, '#ffcc33'); break;
    case 'zzz': { const k = (t * 0.8) % 1; label('z', f.cx + R * 0.8 + k * 6, top - k * 10, 8 + k * 4, '#ffffff'); label('z', f.cx + R * 1.1, top - 12 - bob, 10, '#ffffff'); break; }
    case 'hearts': for (let i = 0; i < 2; i++) { const k = (t * 0.6 + i * 0.5) % 1; heartPath(ctx, f.cx + (i ? 1 : -1) * R * 0.9, top + 4 - k * 14, 3 + k * 1.5); ctx.globalAlpha = 1 - k; ctx.fillStyle = '#ff4d79'; ctx.fill(); ctx.globalAlpha = 1; } break;
    case 'sparkle': case 'think': case 'idea': {
      if (kind === 'idea') { const y = top - 12 + bob; ctx.beginPath(); ctx.arc(f.cx, y, 5.5, 0, Math.PI * 2); ctx.fillStyle = '#ffe14d'; ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0; stroke(ctx, lw * 0.6, pal.outline); ctx.fillStyle = '#9aa3b5'; ctx.fillRect(f.cx - 2.5, y + 5, 5, 3); break; }
      if (kind === 'think') { for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(f.cx + R * (0.7 + i * 0.25), top - i * 5 + bob * (i / 2), 1.2 + i * 1.1, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); stroke(ctx, lw * 0.5, pal.outline); } break; }
      for (let i = 0; i < 3; i++) { const a = t * 1.5 + i * 2.1, k = (Math.sin(a) + 1) / 2; starPath(ctx, f.cx + Math.cos(i * 2.1) * R * 1.15, top + 6 + Math.sin(i * 2.1) * R * 0.6, 2 + k * 2, 0.8 + k * 0.6); ctx.fillStyle = '#fff3a6'; ctx.fill(); } break;
    }
  }
  ctx.restore();
}

// ---- Open Peeps busts (head swap per expression) ------------------------------------------
/** Which Open Peeps face shows each expression, and its open-mouth twin for speech. */
export const PEEPS_FACE: Record<string, [string, string]> = {
  neutral: ['calm', 'explaining'], happy: ['smile', 'smileBig'], joyful: ['smileBig', 'smileLOL'], laugh: ['smileLOL', 'smileBig'],
  excited: ['lovingGrin1', 'smileBig'], love: ['lovingGrin2', 'lovingGrin1'], proud: ['cheeky', 'smileBig'], smug: ['cheeky', 'explaining'],
  wink: ['cheeky', 'smileBig'], cool: ['serious', 'explaining'], surprised: ['awe', 'awe'], shocked: ['fear', 'concernedFear'],
  amazed: ['awe', 'smileTeethGap'], idea: ['smileTeethGap', 'smileBig'], thinking: ['solemn', 'explaining'], curious: ['awe', 'explaining'],
  confused: ['concerned', 'explaining'], skeptical: ['suspicious', 'explaining'], worried: ['concerned', 'concernedFear'], nervous: ['concernedFear', 'hectic'],
  scared: ['fear', 'concernedFear'], sad: ['solemn', 'concerned'], crying: ['tired', 'concerned'], angry: ['veryAngry', 'rage'],
  annoyed: ['contempt', 'serious'], determined: ['driven', 'serious'], sleepy: ['tired', 'eyesClosed'], bored: ['blank', 'tired'],
  embarrassed: ['cute', 'smile'], dizzy: ['hectic', 'awe'],
};
export const PEEPS_FACES = [...new Set(Object.values(PEEPS_FACE).flat()), 'eyesClosed'];

function peepsRig(ctx: Ctx, o: DrawOpts, spec: ReturnType<typeof withDefaults>, pal: Pal, P: Pose, e: Face, live: CharLive, blink: number, lw: number) {
  const name = String(Object.entries(EXPRESSIONS).find(([, v]) => v === e)?.[0] ?? 'neutral');
  const [rest, open] = PEEPS_FACE[name] ?? PEEPS_FACE.neutral;
  const speaking = live.viseme && P.talk > 0.5 && !['A', 'X'].includes(live.viseme);
  let faceId = blink > 0.6 ? 'eyesClosed' : speaking ? open : rest;
  if (!spec.faces?.[faceId]) faceId = spec.faces?.[rest] ? rest : Object.keys(spec.faces ?? {})[0] ?? '';
  const img = faceId ? o.images?.get(spec.faces![faceId]) : undefined;
  // The bust fills a 100-unit square standing on the origin; arms come from its shoulders.
  if (spec.arms) for (const side of [-1, 1] as const) peepArm(ctx, side, P, pal, lw, spec, 'back');
  ctx.save();
  const tilt = P.headTilt + (e.tilt ?? 0) * 0.5;
  ctx.translate(0, -12); ctx.rotate(tilt * 0.6 * D2R); ctx.translate(0, 12);
  if (img) drawImg(ctx, img, -50, -100, 100, 100);
  else { ctx.beginPath(); ctx.arc(0, -60, 26, 0, Math.PI * 2); ctx.fillStyle = pal.body; ctx.fill(); stroke(ctx, lw, pal.outline); }
  extras(ctx, { L: 0, bodyTop: -92, bodyBot: 0, bw: 60, oneHead: true, face: { cx: 4, cy: -58, w: 46 }, shoulderY: -20 }, pal, e.extra, live.t, lw);
  ctx.restore();
  if (spec.arms) for (const side of [-1, 1] as const) peepArm(ctx, side, P, pal, lw, spec, 'front');
}

function peepArm(ctx: Ctx, side: -1 | 1, P: Pose, pal: Pal, lw: number, spec: ReturnType<typeof withDefaults>, layer: 'back' | 'front') {
  const a = side < 0 ? P.armL : P.armR;
  if ((a < 35) !== (layer === 'back')) return;
  if (a < 35) return; // resting arms are below the bust's frame
  const g: Geo = { L: 0, bodyTop: -30, bodyBot: 0, bw: 74, oneHead: false, face: { cx: 0, cy: -60, w: 40 }, shoulderY: -18 };
  arm(ctx, side, g, P, { ...pal, body: spec.colors?.body ?? pal.body }, lw * 1.4, { ...spec, body: 'human' }, spec.peeps?.skin ? `#${spec.peeps.skin.replace('#', '')}` : undefined);
}

// ---- the user's own picture ----------------------------------------------------------------
function imageRig(ctx: Ctx, o: DrawOpts, spec: ReturnType<typeof withDefaults>, pal: Pal, P: Pose, e: Face, live: CharLive, blink: number, lw: number) {
  const img = spec.image ? o.images?.get(spec.image) : undefined;
  const asp = Number(spec.aspect ?? (img ? img.width / img.height : 0.75));
  const w = 100 * asp;
  if (!img) { ctx.beginPath(); ctx.roundRect?.(-w / 2, -100, w, 100, 8); ctx.fillStyle = pal.body; ctx.fill(); return; }
  // Body below the neck line, head above it (tilting at the neck), from the same picture.
  const neck = -100 * (1 - Math.max(0.2, Math.min(0.8, Number(spec.neck ?? 0.55))));
  ctx.save(); ctx.beginPath(); ctx.rect(-w, neck, w * 2, 200); ctx.clip();
  drawImg(ctx, img, -w / 2, -100, w, 100); ctx.restore();
  ctx.save();
  const tilt = P.headTilt + (e.tilt ?? 0) * 0.6;
  ctx.translate(0, neck + P.nod * 0.5); ctx.rotate(tilt * D2R); ctx.translate(0, -neck);
  ctx.beginPath(); ctx.rect(-w, -140, w * 2, neck + 140 + 0.6); ctx.clip();
  drawImg(ctx, img, -w / 2, -100, w, 100);
  ctx.restore();
  // A drawn face on top, where the user placed it (optional).
  if (spec.face) {
    const fc = spec.face;
    const g: Geo = { L: 0, bodyTop: -100, bodyBot: 0, bw: w, oneHead: true, face: { cx: (fc.x - 0.5) * w, cy: -100 + fc.y * 100, w: fc.w * w }, shoulderY: neck + 6 };
    ctx.save();
    ctx.translate(0, neck); ctx.rotate(tilt * D2R); ctx.translate(0, -neck);
    if (fc.cover) { ctx.beginPath(); ctx.ellipse(g.face.cx, g.face.cy + g.face.w * 0.08, g.face.w * 0.55, g.face.w * 0.48, 0, 0, Math.PI * 2); ctx.fillStyle = fc.cover; ctx.fill(); }
    face(ctx, { ...spec, body: 'bean', species: 'none', hair: 'none' }, g, { ...pal, body: fc.cover || pal.body }, P, e, live, blink, lw);
    extras(ctx, g, pal, e.extra, live.t, lw);
    ctx.restore();
  }
  if (spec.arms) for (const side of [-1, 1] as const) {
    const a = side < 0 ? P.armL : P.armR;
    if (a < 35) continue;
    const g: Geo = { L: 0, bodyTop: neck, bodyBot: 0, bw: w * 0.8, oneHead: false, face: { cx: 0, cy: 0, w: 1 }, shoulderY: neck + 10 };
    arm(ctx, side, g, P, pal, lw, spec);
  }
}

function drawImg(ctx: Ctx, img: ImageLike, x: number, y: number, w: number, h: number) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x, y, w, h);
}

// ---- performance helpers (used by the generator and the ask bar) ---------------------------
/** Gesture presets and the expression each suits by default. */
export const GESTURES = ['wave', 'point', 'present', 'explain', 'think', 'shrug', 'celebrate', 'jump', 'nod', 'shake', 'surprise', 'thumbsUp', 'clap', 'facepalm', 'walkIn', 'walkOut', 'bounce', 'popIn'] as const;

/** A quick guess at an expression for a line of narration (no-AI brain and fallbacks). */
export function guessExpression(text: string, index: number, count: number): string {
  const s = text.toLowerCase();
  if (index === count - 1) return 'happy';
  if (/\?\s*$/.test(s) || /\b(why|how|what if|ever wondered)\b/.test(s)) return 'curious';
  if (/\b(danger|risk|deadly|harm|pain|worse|problem|threat|attack|disease)\b/.test(s)) return 'worried';
  if (/\b(amazing|incredible|huge|million|billion|record|astonishing|surprising)\b/.test(s) || /\d{3,}/.test(s)) return 'amazed';
  if (/\b(but|however|actually|myth|wrong)\b/.test(s)) return 'skeptical';
  if (/\b(idea|solution|answer|key|secret|trick|discover)\b/.test(s)) return 'idea';
  if (/\b(sad|loss|lost|die|death|lonely)\b/.test(s)) return 'sad';
  if (/\b(great|good|best|love|happy|win|success|easy)\b/.test(s)) return 'joyful';
  return index % 3 === 1 ? 'happy' : 'neutral';
}

/** Expression name if the spec text is a known one (accepts a few synonyms). */
export function normExpression(v: unknown): string | undefined {
  const s = String(v ?? '').toLowerCase().trim();
  const syn: Record<string, string> = { smile: 'happy', glad: 'happy', excited: 'excited', thrilled: 'excited', surprise: 'surprised', shock: 'shocked', think: 'thinking', worry: 'worried', fear: 'scared', afraid: 'scared', mad: 'angry', upset: 'sad', tired: 'sleepy', confident: 'determined', funny: 'laugh' };
  if (EXPRESSIONS[s]) return s;
  return syn[s];
}

/** The rig's hash seed from a layer id. */
export const charSeed = (id: string) => hash(id);
