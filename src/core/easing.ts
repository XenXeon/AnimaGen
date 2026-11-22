// Easing: cubic-bezier solver, named eases, and analytic damped springs.
// Every function maps progress u in [0,1] to eased progress (may overshoot).
import type { EaseSpec, SpringSpec } from '../schema/types.js';
import type { Tokens } from './tokens.js';

export type EaseFn = (u: number) => number;

/** CSS-style cubic-bezier(x1,y1,x2,y2): Newton-Raphson with bisection fallback. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFn {
  if (x1 === y1 && x2 === y2) return (u) => u;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const solve = (x: number) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-7) return t;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 40; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-7) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };
  return (u) => (u <= 0 ? 0 : u >= 1 ? 1 : sy(solve(u)));
}

/** Unit step response of a damped spring (mass 1), x(0)=0 -> 1, at time t seconds. */
export function springAt(t: number, { ratio, stiffness }: SpringSpec): number {
  const w0 = Math.sqrt(stiffness);
  const z = ratio;
  if (t <= 0) return 0;
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const s = w0 * Math.sqrt(z * z - 1);
  const r1 = -z * w0 + s, r2 = -z * w0 - s;
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

/** Time (s) after which the spring stays within `eps` of rest. */
export function springSettle(spec: SpringSpec, eps = 0.001): number {
  const dt = 1 / 240;
  let last = 0;
  for (let t = 0; t < 10; t += dt) if (Math.abs(1 - springAt(t, spec)) > eps) last = t;
  return Math.max(dt, last + dt);
}

const settleCache = new Map<string, number>();
/** Spring stretched so that it settles exactly at u = 1 (like Remotion's durationInFrames). */
export function springEase(spec: SpringSpec): EaseFn {
  const key = `${spec.ratio}/${spec.stiffness}`;
  let T = settleCache.get(key);
  if (T === undefined) settleCache.set(key, (T = springSettle(spec)));
  const total = T;
  return (u) => (u <= 0 ? 0 : u >= 1 ? 1 : springAt(u * total, spec));
}

export const NAMED: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  easeOutCubic: [0.33, 1, 0.68, 1],
  easeInCubic: [0.32, 0, 0.67, 0],
  easeInOutCubic: [0.65, 0, 0.35, 1],
  easeOutQuint: [0.22, 1, 0.36, 1],
  easeOutExpo: [0.16, 1, 0.3, 1],
  easeInExpo: [0.7, 0, 0.84, 0],
  easeInOutExpo: [0.87, 0, 0.13, 1],
  easeOutBack: [0.34, 1.56, 0.64, 1],
  easeInBack: [0.36, 0, 0.66, -0.56],
};

export interface ResolvedEase {
  fn: EaseFn;
  kind: 'hold' | 'linear' | 'bezier' | 'spring' | 'impulse';
  bezier?: number[];
  spring?: SpringSpec;
  /** impulse only: peak offset added on top of the a→b interpolation */
  amp?: number;
  label: string;
}

/**
 * Damped impulse response (a "kick" that rings and settles back to 0),
 * normalised so its first peak is 1, stretched so it settles at u = 1.
 * Used for springy accents: one continuous curve instead of joined segments.
 */
/**
 * "Kick" shape used for pops/wiggles, continuous in value AND velocity:
 *  1. rise: eases from rest to the peak (sine in-out, zero velocity at both ends),
 *  2. ring: released from the peak with zero velocity, a damped oscillation back to rest.
 * A raw physical impulse would start at maximum velocity (a visible jolt on frame 1).
 */
function impulseParts(spec: SpringSpec) {
  const w0 = Math.sqrt(spec.stiffness);
  const z = Math.min(0.95, Math.max(0.05, spec.ratio));
  const wd = w0 * Math.sqrt(1 - z * z);
  const tRise = (1.5 * Math.PI) / (2 * wd); // 1.5x a quarter of the ring period
  const ring = (t: number) => Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  const tSettle = Math.log(200) / (z * w0); // envelope below 0.5% of the peak
  const T = tRise + tSettle;
  const shape = (t: number) => (t < tRise ? 0.5 - 0.5 * Math.cos((Math.PI * t) / tRise) : ring(t - tRise));
  return { shape, T };
}

export function impulseEase(spec: SpringSpec): EaseFn {
  const { shape, T } = impulseParts(spec);
  return (u) => (u <= 0 || u >= 1 ? 0 : shape(u * T));
}

/** Natural duration (s) of an impulse ring, for presets that default to physical timing. */
export function impulseDuration(spec: SpringSpec): number { return impulseParts(spec).T; }

const fnCache = new Map<string, ResolvedEase>();

/** Resolves an EaseSpec (token alias, name, bezier array, spring or impulse) to a function. */
export function resolveEase(spec: EaseSpec | undefined, tokens: Tokens, fallback: EaseSpec = '{motion.ease.enter}'): ResolvedEase {
  const s = spec ?? fallback;
  const label = typeof s === 'string' ? s : JSON.stringify(s);
  if (s === 'hold') return { fn: () => 0, kind: 'hold', label };
  let v: unknown = s;
  if (typeof s === 'string') v = s.startsWith('{') ? tokens.resolve(s) : NAMED[s];
  if (v === undefined) throw new Error(`unknown ease "${label}"`);
  // Cache on the resolved value, so token edits take effect in long-running processes.
  const key = JSON.stringify(v);
  const cached = fnCache.get(key);
  if (cached) return { ...cached, label };
  let out: ResolvedEase;
  if (typeof v === 'object' && v !== null && 'impulse' in v) {
    const sp = (v as { impulse: SpringSpec & { amp?: number } }).impulse;
    out = { fn: impulseEase(sp), kind: 'impulse', spring: sp, amp: sp.amp ?? 0, label };
  } else {
    if (typeof v === 'object' && v !== null && 'spring' in v) v = (v as { spring: unknown }).spring;
    if (Array.isArray(v)) {
      const [a, b, c, d] = v as number[];
      const linear = a === b && c === d;
      out = { fn: cubicBezier(a, b, c, d), kind: linear ? 'linear' : 'bezier', bezier: [a, b, c, d], label };
    } else if (typeof v === 'object' && v !== null && 'ratio' in v) {
      const sp = v as SpringSpec;
      out = { fn: springEase(sp), kind: 'spring', spring: sp, label };
    } else throw new Error(`bad ease "${label}"`);
  }
  fnCache.set(key, out);
  return out;
}

/** Clears the resolved-ease cache (call when tokens change). */
export function clearEaseCache() { fnCache.clear(); }
