// Motion smoothness diagnostics on rendered frames.
//  R (stepping ratio) = mean|I(t+1)-2I(t)+I(t-1)| / mean|I(t+1)-I(t)| over a
//  range. Smooth continuous motion: well below 1. Frozen-then-jump stepping
//  (snapped text, integer positions, duplicated frames): approaches 2.
//  Jumps: frames whose change is far above their neighbours' (pops, glitches),
//  excluding scene cuts.
import type { NodeRenderer } from './node.js';
import type { MotionBlurOpts } from './motionblur.js';

export interface SmoothReport {
  range: [number, number];
  R: number;
  verdict: 'smooth' | 'ok' | 'stepping' | 'static';
  meanChange: number;
  jumps: { frame: number; change: number; neighbours: number }[];
  holds: { from: number; to: number }[];
}

export function measureSmoothness(r: NodeRenderer, a: number, b: number, cuts: Set<number>, o: { step?: number; mb?: MotionBlurOpts | null } = {}): SmoothReport {
  let prev2: Uint8Array | null = null, prev: Uint8Array | null = null;
  let d1 = 0, d2 = 0;
  const change: number[] = [];
  const step = o.step ?? 1;
  const times: number[] = [];
  for (let f = a; f < b - 1e-9; f += step) times.push(f);
  const cutIdx = new Set(times.map((t, i) => (cuts.has(Math.ceil(t - 1e-9)) && Math.ceil(t - 1e-9) - t < step ? i : -1)).filter((i) => i >= 0));
  for (const f of times) {
    const cur = new Uint8Array(r.renderBuffer(f, o.mb ?? null).data);
    if (prev) {
      let c = 0;
      for (let i = 0; i < cur.length; i += 4) c += Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]);
      change.push(c / (cur.length / 4));
      if (prev2) for (let i = 0; i < cur.length; i += 4) {
        for (let k = 0; k < 3; k++) {
          d1 += Math.abs(cur[i + k] - prev[i + k]);
          d2 += Math.abs(cur[i + k] - 2 * prev[i + k] + prev2[i + k]);
        }
      }
    }
    prev2 = prev;
    prev = cur;
  }
  const meanChange = change.reduce((x, y) => x + y, 0) / Math.max(1, change.length);
  const R = d1 > 0 ? d2 / d1 : 0;
  const jumps: SmoothReport['jumps'] = [];
  const holds: SmoothReport['holds'] = [];
  let holdStart = -1;
  change.forEach((c, i) => {
    const f = +times[i + 1].toFixed(2);
    const nb = [change[i - 2], change[i - 1], change[i + 1], change[i + 2]].filter((x) => x !== undefined) as number[];
    const med = nb.sort((x, y) => x - y)[Math.floor(nb.length / 2)] ?? 0;
    if (!cutIdx.has(i + 1) && c > 0.05 && c > med * 4 + 0.02) jumps.push({ frame: f, change: +c.toFixed(3), neighbours: +med.toFixed(3) });
    // A frozen frame inside motion (both neighbours moving) is a hitch.
    if (c === 0 && (change[i - 1] ?? 0) > 0.01 && (change[i + 1] ?? 0) > 0.01) {
      if (holdStart < 0) holdStart = f;
    } else if (holdStart >= 0) { holds.push({ from: holdStart, to: f - 1 }); holdStart = -1; }
  });
  const verdict = meanChange < 0.002 ? 'static' : R < 1 ? 'smooth' : R < 1.5 ? 'ok' : 'stepping';
  return { range: [a, b], R: +R.toFixed(3), verdict, meanChange: +meanChange.toFixed(4), jumps, holds };
}
