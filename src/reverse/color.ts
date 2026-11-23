// Colour maths for the reference analysis: sRGB <-> CIELAB, distances, k-means.

export type Lab = [number, number, number];

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labToRgb([L, a, b]: Lab): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const R = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, G = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, B = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  const g = (c: number) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)));
  return [g(R), g(G), g(B)];
}

export const dE = (p: Lab, q: Lab) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
export const hex = ([r, g, b]: [number, number, number]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export const labHex = (l: Lab) => hex(labToRgb(l));

/** A 32x32x32 lookup from quantised RGB to Lab (fast per-pixel conversion). */
let LUT: Float32Array | null = null;
export function labLut(): Float32Array {
  if (LUT) return LUT;
  LUT = new Float32Array(32 * 32 * 32 * 3);
  for (let r = 0; r < 32; r++) for (let g = 0; g < 32; g++) for (let b = 0; b < 32; b++) {
    const l = rgbToLab(r * 8 + 4, g * 8 + 4, b * 8 + 4);
    LUT.set(l, ((r << 10) | (g << 5) | b) * 3);
  }
  return LUT;
}
export const lutIndex = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** Deterministic k-means in Lab (k-means++ seeding from a fixed seed). Returns centres by weight. */
export function kmeans(points: Float32Array, k: number, iters = 12): { centers: Lab[]; weights: number[] } {
  const n = points.length / 3;
  if (!n) return { centers: [], weights: [] };
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const at = (i: number): Lab => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
  const centers: Lab[] = [at(Math.floor(rnd() * n))];
  const d2 = new Float64Array(n).fill(Infinity);
  while (centers.length < Math.min(k, n)) {
    const c = centers[centers.length - 1];
    let sum = 0;
    for (let i = 0; i < n; i++) { const d = (points[i * 3] - c[0]) ** 2 + (points[i * 3 + 1] - c[1]) ** 2 + (points[i * 3 + 2] - c[2]) ** 2; if (d < d2[i]) d2[i] = d; sum += d2[i]; }
    if (sum <= 1e-6) break;
    let r = rnd() * sum, pick = 0;
    for (let i = 0; i < n; i++) { r -= d2[i]; if (r <= 0) { pick = i; break; } }
    centers.push(at(pick));
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    const acc = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let j = 0; j < centers.length; j++) { const c = centers[j]; const d = (points[i * 3] - c[0]) ** 2 + (points[i * 3 + 1] - c[1]) ** 2 + (points[i * 3 + 2] - c[2]) ** 2; if (d < bd) { bd = d; best = j; } }
      assign[i] = best;
      const a = acc[best]; a[0] += points[i * 3]; a[1] += points[i * 3 + 1]; a[2] += points[i * 3 + 2]; a[3]++;
    }
    acc.forEach((a, j) => { if (a[3]) centers[j] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
  }
  const weights = centers.map(() => 0);
  for (let i = 0; i < n; i++) weights[assign[i]]++;
  // Merge centres closer than a just-noticeable difference.
  const order = centers.map((_, i) => i).sort((a, b) => weights[b] - weights[a]);
  const out: Lab[] = [], w: number[] = [];
  for (const i of order) {
    const j = out.findIndex((c) => dE(c, centers[i]) < 7);
    if (j >= 0) w[j] += weights[i]; else if (weights[i] > 0) { out.push(centers[i]); w.push(weights[i]); }
  }
  return { centers: out, weights: w.map((x) => x / n) };
}
