// Gradient paints for shape fills, strokes and text colour, written as strings so they live in
// project JSON and patches like any colour:
//   radial(#ffd27a, #ff7a1a 40%, transparent)        centre → edge of the shape's box
//   linear(90, {color.accent}, {color.accent2})       angle in degrees (0 = left→right, 90 = top→bottom)
// Stops take an optional position; colours may be tokens, `transparent`, or a colour with an
// alpha suffix: `{color.accent}/35` or `#ff5a6e/35` (35% opacity).

import type { Tokens } from './tokens.js';

type Ctx = CanvasRenderingContext2D;

export const isGradient = (s: unknown): s is string => typeof s === 'string' && /^(radial|linear)\(/.test(s);

/** Resolves tokens and `/alpha` suffixes inside a gradient string (whole-string tokens are resolved elsewhere). */
export function resolveGradient(s: string, tokens: Tokens): string {
  return s.replace(/\{[^}]+\}/g, (m) => String(tokens.resolve(m) ?? m));
}

/** `#rgb`, `#rrggbb` or `#rrggbbaa` with an optional `/NN` percent alpha → a canvas colour. */
export function colorWithAlpha(c: string): string {
  const m = /^\s*(#[0-9a-f]{3,8}|transparent|rgba?\([^)]*\))\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*$/i.exec(c);
  if (!m) return c.trim();
  if (m[2] === undefined) return m[1];
  const a = Math.max(0, Math.min(100, Number(m[2]))) / 100;
  let h = m[1];
  if (!h.startsWith('#')) return h;
  h = h.slice(1);
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16);
  const base = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${+(a * base).toFixed(3)})`;
}

function splitArgs(s: string): string[] {
  const out: string[] = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const cache = new Map<string, { kind: 'radial' | 'linear'; angle: number; stops: [number, string][] }>();

function parse(s: string) {
  let g = cache.get(s);
  if (g) return g;
  const m = /^(radial|linear)\((.*)\)\s*$/.exec(s.trim());
  if (!m) return null;
  const args = splitArgs(m[2]);
  const kind = m[1] as 'radial' | 'linear';
  let angle = 90;
  if (kind === 'linear' && args.length && /^-?\d+(\.\d+)?$/.test(args[0])) angle = Number(args.shift());
  const raw = args.map((a) => { const p = /^(.*?)\s+(-?\d+(?:\.\d+)?)%$/.exec(a); return p ? { c: p[1], at: Number(p[2]) / 100 } : { c: a, at: NaN }; });
  const stops: [number, string][] = raw.map((r, i) => [Number.isNaN(r.at) ? (raw.length === 1 ? 0 : i / (raw.length - 1)) : r.at, colorWithAlpha(r.c)]);
  g = { kind, angle, stops };
  if (cache.size > 500) cache.clear();
  cache.set(s, g);
  return g;
}

/** A canvas paint for `s` over a w×h box centred on the origin (or a plain colour). */
export function paintFor(ctx: Ctx, s: string, w: number, h: number, cx = 0, cy = 0): string | CanvasGradient {
  if (!isGradient(s)) return colorWithAlpha(s);
  const g = parse(s);
  if (!g) return '#000';
  let grad: CanvasGradient;
  // Radius to the nearer edge, so a stretched ellipse never shows a hard rim.
  if (g.kind === 'radial') grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.min(w, h) / 2));
  else {
    const a = (g.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
    grad = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  }
  for (const [at, c] of g.stops) { try { grad.addColorStop(Math.max(0, Math.min(1, at)), c); } catch { /* bad colour */ } }
  return grad;
}

/** True when every colour in a paint (plain, `/alpha`, or gradient) is usable. */
export function paintValid(s: string, isColour: (c: string) => boolean): boolean {
  const ok = (c: string) => c === 'transparent' || isColour(c) || isColour(colorWithAlpha(c));
  if (!isGradient(s)) return ok(s);
  const g = parse(s);
  return !!g && g.stops.length > 0 && g.stops.every(([, c]) => ok(c));
}
