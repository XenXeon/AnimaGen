// Adaptive motion blur (temporal supersampling with a virtual shutter).
// A frame at time f integrates the scene over [f - s/2, f + s/2] where s is the
// shutter as a fraction of a frame (180° -> 0.5). The number of sub-samples is
// chosen from measured on-screen motion, so still frames cost nothing extra.
// Samples never cross a hard cut (scene boundary).
import { evaluate, sceneAt, type Prepared } from '../core/evaluate.js';
import { screenBoxes } from '../core/geometry.js';
import { resolveEase } from '../core/easing.js';
import type { Measurer } from '../core/text.js';

export interface MotionBlurOpts {
  /** shutter angle in degrees (180 = half a frame) */
  shutter: number;
  maxSamples: number;
  /** one sample per this many device pixels of motion */
  pxPerSample: number;
  /** below this much motion (device px) during the exposure, skip blur */
  minPx?: number;
  /** output frame duration in project frames (fps conversion: 30->60 gives 0.5) */
  frameStep?: number;
}

export function mbFromTokens(prep: Prepared): MotionBlurOpts {
  const v = (prep.tokens.get('finish.motionBlur') as Partial<MotionBlurOpts> | undefined) ?? {};
  return { shutter: v.shutter ?? 180, maxSamples: v.maxSamples ?? 24, pxPerSample: v.pxPerSample ?? 2, minPx: v.minPx ?? 3 };
}

// Transitions with real travel; dissolves (crossfade, dip, blurSwap) don't need shutter blur.
const FAST_TRANSITIONS = new Set(['cut.whip', 'cut.flood', 'cut.zoomThrough']);

/** Exposure window [t0, t1] for frame f, clamped inside its scene. */
export function exposure(prep: Prepared, f: number, o: MotionBlurOpts): [number, number] {
  const half = ((o.shutter / 360) * (o.frameStep ?? 1)) / 2;
  const ps = sceneAt(prep, f);
  const lo = ps.start, hi = ps.start + ps.scene.durationFrames - 1e-3;
  return [Math.max(lo, f - half), Math.min(hi, Math.min(prep.total - 1, f + half))];
}

/** Largest on-screen displacement (device px) of anything across [t0, t1]. */
export function motionPx(prep: Prepared, t0: number, t1: number, scale: number, m: Measurer, imageSize?: (a: string) => [number, number] | undefined): number {
  if (t1 <= t0) return 0;
  const W = prep.format.w, H = prep.format.h;
  const a = evaluate(prep, t0), b = evaluate(prep, t1);
  let px = 0;
  if (b.transition && FAST_TRANSITIONS.has(b.transition.preset)) {
    const dp = Math.abs((b.transition.progress - (a.transition?.progress ?? b.transition.progress)));
    // Flood crosses the frame twice per transition; whip/zoom peak at ~2x their average speed.
    px = Math.max(px, dp * W * scale * 2);
  }
  const ba = new Map(screenBoxes(a.current, W, H, m, imageSize).map((x) => [x.id, x]));
  for (const y of screenBoxes(b.current, W, H, m, imageSize)) {
    const x = ba.get(y.id);
    if (!x || (x.opacity < 0.02 && y.opacity < 0.02)) continue;
    const d = Math.max(Math.abs(x.box[0] - y.box[0]), Math.abs(x.box[1] - y.box[1]),
      Math.abs(x.box[0] + x.box[2] - y.box[0] - y.box[2]), Math.abs(x.box[1] + x.box[3] - y.box[1] - y.box[3]));
    px = Math.max(px, d * scale);
  }
  // Text reveals move glyphs inside an unchanged box: estimate their travel.
  const walk = (ns: typeof b.current.nodes) => {
    for (const n of ns) {
      if (n.reveal) {
        const { spec } = n.reveal;
        const fn = resolveEase(spec.ease, prep.tokens).fn;
        const travel = Math.abs(spec.from.dy ?? 0) || (spec.mask ? Number(n.props.size ?? 64) * 1.15 : 0);
        const lt0 = t0 - prep.scenes.find((s) => s.scene.id === b.current.sceneId)!.start;
        const lt1 = lt0 + (t1 - t0);
        // Only real units: the last one starts at end - dur.
        const units = spec.starts?.length ?? (spec.stagger > 0 ? Math.round((spec.end - spec.start - spec.dur) / spec.stagger) + 1 : 1);
        for (let i = 0; i < Math.min(units, 400); i++) {
          const s0 = spec.starts?.[i] ?? spec.start + i * spec.stagger;
          if (s0 > lt1) { if (!spec.starts) break; continue; }
          const u0 = Math.max(0, Math.min(1, (lt0 - s0) / Math.max(1, spec.dur)));
          const u1 = Math.max(0, Math.min(1, (lt1 - s0) / Math.max(1, spec.dur)));
          px = Math.max(px, Math.abs(fn(u1) - fn(u0)) * travel * scale * Number(n.props.scale ?? 1));
        }
      }
      if (n.children) walk(n.children);
    }
  };
  walk(b.current.nodes);
  return px;
}

export function samplesFor(px: number, o: MotionBlurOpts): number {
  if (px < (o.minPx ?? 3)) return 1;
  return Math.max(2, Math.min(o.maxSamples, Math.ceil(px / o.pxPerSample)));
}
