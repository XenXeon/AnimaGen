// Reference analysis ("Motion-Vectorization-lite", CPU only): shots and their
// transitions, a palette and background per shot, solid-colour objects found by
// connected components and tracked across frames, each object's shape fitted once
// (rect, rounded rect, ellipse or traced path) and its motion reduced to a few
// keyframes with fitted easing. Assumes flat motion graphics: solid colours, a
// static or simple-gradient background, affine-ish motion. Everything temporal is
// measured here; naming what things are is left to a person or an agent.
import type { Frames } from './video.js';
import { type Lab, dE, kmeans, labLut, lutIndex } from './color.js';
import { cubicBezier } from '../core/easing.js';

export type TransitionKind = 'cut' | 'cut.crossfade' | 'cut.dip';
export interface Shot { i0: number; i1: number; transition: TransitionKind }
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Mask { x0: number; y0: number; w: number; h: number; bits: Uint8Array }
export interface Track {
  id: number; label: number; color: Lab;
  frames: number[]; boxes: Box[]; area: number[];
  heroAt: number; hero: Mask; heroArea: number;
  kind: 'rect' | 'ellipse' | 'path' | 'text';
  radius?: number; contour?: [number, number][]; members?: number;
}
/** The backdrop as a smooth surface: a quadratic in x and y per Lab channel (flat, linear and radial
 *  gradients and vignettes all fit), plus what it looks like at a few places, for the project. */
export interface Bg { kind: 'field'; coef: number[][]; center: Lab; corner: Lab; top: Lab; bottom: Lab }
export interface ShotAnalysis { shot: Shot; palette: { color: Lab; weight: number }[]; bg: Bg; tracks: Track[]; motion: number }

// ---- shots --------------------------------------------------------------------------------------
function hist(fr: Uint8Array): Float32Array {
  const H = new Float32Array(64);
  let n = 0;
  for (let p = 0; p < fr.length; p += 6) { H[((fr[p] >> 6) << 4) | ((fr[p + 1] >> 6) << 2) | (fr[p + 2] >> 6)]++; n++; }
  for (let i = 0; i < 64; i++) H[i] /= n;
  return H;
}
const l1 = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / 2; };
const meanLuma = (fr: Uint8Array) => { let s = 0, n = 0; for (let p = 0; p < fr.length; p += 9) { s += 0.2126 * fr[p] + 0.7152 * fr[p + 1] + 0.0722 * fr[p + 2]; n++; } return s / n; };
export function pixDiff(a: Uint8Array, b: Uint8Array) { let s = 0, n = 0; for (let p = 0; p < a.length; p += 21) { s += Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]); n += 3; } return s / n / 255; }

/** True when the later frame keeps the earlier frame's backdrop and most of its foreground. */
function keeps(F: Frames, a: Uint8Array, b: Uint8Array): boolean {
  const border = (fr: Uint8Array) => { let r = 0, g = 0, bl = 0, n = 0; for (let x = 0; x < F.w; x += 3) for (const y of [0, F.h - 1]) { const p = (y * F.w + x) * 3; r += fr[p]; g += fr[p + 1]; bl += fr[p + 2]; n++; } return [r / n, g / n, bl / n]; };
  const ca = border(a), cb = border(b);
  if (Math.abs(ca[0] - cb[0]) + Math.abs(ca[1] - cb[1]) + Math.abs(ca[2] - cb[2]) > 36) return false; // the backdrop changed
  let fg = 0, same = 0, n = 0;
  for (let p = 0; p < a.length; p += 15) {
    n++;
    if (Math.abs(a[p] - ca[0]) + Math.abs(a[p + 1] - ca[1]) + Math.abs(a[p + 2] - ca[2]) < 45) continue;
    fg++;
    if (Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]) < 45) same++;
  }
  if (fg < n * 0.004) return true; // an empty frame filling up: an entrance
  return same / fg > 0.55;
}

export function detectShots(F: Frames): { shots: Shot[]; diff: number[] } {
  const n = F.frames.length;
  const hs = F.frames.map(hist);
  const lum = F.frames.map(meanLuma);
  // d: frame-to-frame change (sudden cuts). S: change across a short window (gradual
  // transitions: dissolves, whips, pushes), which flat graphics on a shared background
  // only show as a modest bump, so both are judged against this clip's own baseline.
  const d = [0];
  for (let i = 1; i < n; i++) d.push(0.6 * l1(hs[i], hs[i - 1]) + 0.4 * pixDiff(F.frames[i], F.frames[i - 1]));
  const k = Math.max(1, Math.round(F.fps * 0.2));
  const S = F.frames.map((_, i) => (i - k >= 0 && i + k < n ? 0.5 * l1(hs[i - k], hs[i + k]) + pixDiff(F.frames[i - k], F.frames[i + k]) : 0));
  const median = (a: number[]) => { const s = a.filter((x) => x > 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const mS = median(S), mD = median(d);
  const minLen = Math.max(2, Math.round(F.fps * 0.35));
  const nearBlack = (i: number) => lum[i] !== undefined && lum[i] < 14;
  const cand: { at: number; score: number; kind: TransitionKind }[] = [];
  for (let i = 1; i < n; i++) {
    const local = median(S.slice(Math.max(0, i - F.fps * 2), i + F.fps * 2));
    const sudden = d[i] > Math.max(0.08, 8 * mD) && d[i] >= (d[i - 1] ?? 0) && d[i] >= (d[i + 1] ?? 0);
    const gradual = S[i] > Math.max(0.03, 6 * mS, 3 * local) && S[i] >= (S[i - 1] ?? 0) && S[i] >= (S[i + 1] ?? 0);
    if (!sudden && !gradual) continue;
    // Things arriving on screen over the same backdrop are animation, not a cut.
    if (i - k >= 0 && i + k < n && keeps(F, F.frames[i - k], F.frames[i + k])) continue;
    let dip = false;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (nearBlack(j)) dip = true;
    const kind: TransitionKind = dip && !nearBlack(Math.max(0, i - 2 * k)) ? 'cut.dip' : sudden && d[i] > 0.5 * S[i] ? 'cut' : 'cut.crossfade';
    cand.push({ at: i, score: Math.max(d[i], S[i]), kind });
  }
  // One cut per transition: within 0.6 s keep the strongest.
  const cuts: typeof cand = [];
  for (const c of cand) {
    const last = cuts[cuts.length - 1];
    if (last && c.at - last.at < Math.max(minLen, F.fps * 0.6)) { if (c.score > last.score) cuts[cuts.length - 1] = c; }
    else cuts.push(c);
  }
  const shots: Shot[] = [];
  let prev = 0, kind: TransitionKind = 'cut';
  const edge = Math.round(F.fps * 0.6); // fades in from (or out to) black at the very ends aren't cuts
  for (const c of cuts) { if (c.at - prev >= minLen && c.at >= edge && n - c.at >= Math.max(minLen, edge)) { shots.push({ i0: prev, i1: c.at, transition: kind }); prev = c.at; kind = c.kind; } }
  shots.push({ i0: prev, i1: n, transition: kind });
  return { shots, diff: S };
}

// ---- palette and background --------------------------------------------------------------------
/** Object colours: k-means over the pixels that are clearly not background (so small
 *  shapes get their own clusters instead of being averaged into the backdrop). */
function shotPalette(F: Frames, s: Shot, bg: Bg) {
  const lut = labLut();
  const pts: number[] = [];
  for (const i of sampleFrames(s, 8)) {
    const fr = F.frames[i];
    for (let y = 0; y < F.h; y += 2) {
      for (let x = (y >> 1) & 1; x < F.w; x += 2) {
        const b = bgAt(bg, x, y, F.w, F.h);
        const p = (y * F.w + x) * 3; const o = lutIndex(fr[p], fr[p + 1], fr[p + 2]) * 3;
        const l: Lab = [lut[o], lut[o + 1], lut[o + 2]];
        if (dE(l, b) > 14) pts.push(l[0], l[1], l[2]);
      }
    }
  }
  const km = kmeans(new Float32Array(pts), 12);
  return km.centers.map((color, k) => ({ color, weight: km.weights[k] })).filter((c) => c.weight > 0.004);
}
const basis = (u: number, v: number) => [1, u, v, u * u, v * v, u * v];
const evalField = (coef: number[][], u: number, v: number): Lab => { const b = basis(u, v); return coef.map((c) => c.reduce((a, k, i) => a + k * b[i], 0)) as Lab; };
export const bgAt = (bg: Bg, x: number, y: number, w: number, h: number): Lab => evalField(bg.coef, x / w - 0.5, y / h - 0.5);
/** Least squares (normal equations, Gaussian elimination) for one channel. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => (Math.abs(r[i]) < 1e-12 ? 0 : r[n] / r[i]));
}
function sampleFrames(s: Shot, k: number): number[] {
  const len = s.i1 - s.i0;
  return [...new Set(Array.from({ length: Math.min(k, len) }, (_, j) => s.i0 + Math.floor(((j + 0.5) * len) / Math.min(k, len))))];
}
/** Backdrop: start from the border colour, fit a smooth surface to the pixels near it,
 *  drop the ones that don't fit (objects), fit again. */
export function shotBackground(F: Frames, s: Shot): Bg {
  const lut = labLut();
  const samples: { u: number; v: number; l: Lab }[] = [];
  const border: Lab[] = [];
  for (const i of sampleFrames(s, 5)) {
    const fr = F.frames[i];
    for (let y = 0; y < F.h; y += 3) for (let x = (y / 3) & 1; x < F.w; x += 3) {
      const p = (y * F.w + x) * 3; const o = lutIndex(fr[p], fr[p + 1], fr[p + 2]) * 3;
      const l: Lab = [lut[o], lut[o + 1], lut[o + 2]];
      samples.push({ u: x / F.w - 0.5, v: y / F.h - 0.5, l });
      if (x < 3 || y < 3 || x >= F.w - 3 || y >= F.h - 3) border.push(l);
    }
  }
  // The backdrop's own colour: the most common colour on the border (big soft glows in a corner
  // shift a median, not the mode).
  const km = kmeans(new Float32Array(border.flat()), 3);
  const ref: Lab = km.centers[0] ?? [50, 0, 0];
  let use = samples.filter((p) => dE(p.l, ref) < 28);
  let coef: number[][] = [[ref[0], 0, 0, 0, 0, 0], [ref[1], 0, 0, 0, 0, 0], [ref[2], 0, 0, 0, 0, 0]];
  for (let it = 0; it < 3 && use.length > 12; it++) {
    const A = Array.from({ length: 6 }, () => new Array(6).fill(0));
    const B = [new Array(6).fill(0), new Array(6).fill(0), new Array(6).fill(0)];
    for (const p of use) { const b = basis(p.u, p.v); for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += b[i] * b[j]; for (let c = 0; c < 3; c++) B[c][i] += b[i] * p.l[c]; } }
    coef = B.map((rhs) => solve(A, rhs));
    use = samples.filter((p) => dE(p.l, evalField(coef, p.u, p.v)) < 7);
  }
  return { kind: 'field', coef, center: evalField(coef, 0, 0), corner: evalField(coef, -0.5, -0.5), top: evalField(coef, 0, -0.5), bottom: evalField(coef, 0, 0.5) };
}

// ---- segmentation and tracking -----------------------------------------------------------------
interface Comp { label: number; box: Box; cx: number; cy: number; area: number; pix: Int32Array }

function components(F: Frames, fr: Uint8Array, pal: Lab[], bg: Bg, minArea: number): Comp[] {
  const { w, h } = F;
  const lut = labLut();
  const lab = new Int8Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bgc = bgAt(bg, x, y, w, h);
      const p = (y * w + x) * 3;
      const o = lutIndex(fr[p], fr[p + 1], fr[p + 2]) * 3;
      const l: Lab = [lut[o], lut[o + 1], lut[o + 2]];
      const db = dE(l, bgc);
      let best = -1, bd = Infinity;
      for (let k = 0; k < pal.length; k++) { const dd = dE(l, pal[k]); if (dd < bd) { bd = dd; best = k; } }
      lab[y * w + x] = db < 13 || db < bd ? -1 : best;
    }
  }
  const seen = new Uint8Array(w * h);
  const out: Comp[] = [];
  const stack = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || lab[s] < 0) continue;
    const label = lab[s];
    let top = 0, area = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    const pix: number[] = [];
    stack[top++] = s; seen[s] = 1;
    while (top) {
      const q = stack[--top];
      const x = q % w, y = (q / w) | 0;
      pix.push(q); area++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const nb = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
      for (const r of nb) if (r >= 0 && !seen[r] && lab[r] === label) { seen[r] = 1; stack[top++] = r; }
    }
    if (area >= minArea) out.push({ label, box: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, cx: sx / area, cy: sy / area, area, pix: Int32Array.from(pix) });
  }
  return out;
}

export const iou = (a: Box, b: Box) => {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const I = ix * iy, U = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - I;
  return U > 0 ? I / U : 0;
};

function maskOf(c: Comp, w: number): Mask {
  const bw = c.box.x1 - c.box.x0, bh = c.box.y1 - c.box.y0;
  const bits = new Uint8Array(bw * bh);
  for (const q of c.pix) { const x = (q % w) - c.box.x0, y = ((q / w) | 0) - c.box.y0; bits[y * bw + x] = 1; }
  return { x0: c.box.x0, y0: c.box.y0, w: bw, h: bh, bits };
}

export function analyzeShot(F: Frames, shot: Shot, o: { maxObjects?: number } = {}): ShotAnalysis {
  const bg = shotBackground(F, shot);
  const palette = shotPalette(F, shot, bg);
  const pal = palette.map((p) => p.color);
  const minArea = Math.max(8, Math.round(F.w * F.h * 0.00022));
  const tracks: Track[] = [];
  let nextId = 0;
  let motion = 0;
  for (let i = shot.i0; i < shot.i1; i++) {
    if (i > shot.i0) motion += pixDiff(F.frames[i], F.frames[i - 1]);
    const comps = components(F, F.frames[i], pal, bg, minArea);
    const live = tracks.filter((t) => i - t.frames[t.frames.length - 1] <= 3);
    const pairs: { t: Track; c: Comp; s: number }[] = [];
    for (const t of live) for (const c of comps) {
      if (c.label !== t.label) continue;
      const lb = t.boxes[t.boxes.length - 1], la = t.area[t.area.length - 1];
      const ar = Math.min(la, c.area) / Math.max(la, c.area);
      const lcx = (lb.x0 + lb.x1) / 2, lcy = (lb.y0 + lb.y1) / 2;
      const dist = Math.hypot((c.box.x0 + c.box.x1) / 2 - lcx, (c.box.y0 + c.box.y1) / 2 - lcy) / F.w;
      const s = 0.55 * iou(lb, c.box) + 0.25 * ar + 0.2 * Math.max(0, 1 - dist / 0.12);
      if (s > 0.3 && ar > 0.25) pairs.push({ t, c, s });
    }
    pairs.sort((a, b) => b.s - a.s);
    const usedT = new Set<Track>(), usedC = new Set<Comp>();
    const add = (t: Track, c: Comp) => {
      t.frames.push(i); t.boxes.push(c.box); t.area.push(c.area);
      if (c.area > t.heroArea) { t.heroArea = c.area; t.heroAt = i; t.hero = maskOf(c, F.w); }
    };
    for (const { t, c } of pairs) { if (usedT.has(t) || usedC.has(c)) continue; usedT.add(t); usedC.add(c); add(t, c); }
    for (const c of comps) if (!usedC.has(c)) {
      const t: Track = { id: nextId++, label: c.label, color: pal[c.label], frames: [], boxes: [], area: [], heroAt: i, hero: maskOf(c, F.w), heroArea: 0, kind: 'path' };
      tracks.push(t); add(t, c);
    }
  }
  const minFrames = Math.max(2, Math.round(F.fps * 0.2));
  let kept = tracks.filter((t) => t.frames.length >= minFrames || t.heroArea > F.w * F.h * 0.01);
  kept = groupText(kept, F);
  for (const t of kept) if (t.kind !== 'text') fitShape(t);
  // Most significant first: big and long-lived.
  // Most significant first: big, long-lived, and any text (it carries the message).
  const weight = (t: Track) => t.heroArea * Math.sqrt(t.frames.length) * (t.kind === 'text' ? 4 : 1);
  kept.sort((a, b) => weight(b) - weight(a));
  kept = kept.slice(0, o.maxObjects ?? 40);
  return { shot, palette, bg, tracks: kept, motion: motion / Math.max(1, shot.i1 - shot.i0 - 1) };
}

/** Rows of small same-coloured glyph-like blobs become one text block (content unknown). */
function groupText(ts: Track[], F: Frames): Track[] {
  // Letters (or letters run together into words) are short, and hollow: a glyph covers well
  // under three quarters of its box, where a solid shape covers most of it.
  const fillOf = (t: Track) => t.heroArea / Math.max(1, t.hero.w * t.hero.h);
  const glyph = (t: Track) => { const h = t.hero.h, w = t.hero.w; return h < F.h * 0.14 && h >= 3 && w < h * 14 && (w < h * 2.2 || fillOf(t) < 0.62); };
  const cand = ts.filter(glyph);
  const used = new Set<Track>();
  const out: Track[] = [];
  for (const t of cand) {
    if (used.has(t)) continue;
    const row = [t];
    let grew = true;
    while (grew) {
      grew = false;
      for (const u of cand) {
        if (used.has(u) || row.includes(u) || u.label !== t.label) continue;
        const hh = Math.max(t.hero.h, u.hero.h);
        const cy = u.hero.y0 + u.hero.h / 2;
        const sameSize = Math.min(t.hero.h, u.hero.h) / hh > 0.45;
        const near = sameSize && row.some((r) => Math.abs(r.hero.y0 + r.hero.h / 2 - cy) < hh * 0.6 && (Math.abs(u.hero.x0 - (r.hero.x0 + r.hero.w)) < hh * 1.9 || Math.abs(r.hero.x0 - (u.hero.x0 + u.hero.w)) < hh * 1.9));
        if (near && Math.abs(u.frames[0] - t.frames[0]) < F.fps * 1.5) { row.push(u); grew = true; }
      }
    }
    const uw = Math.max(...row.map((r) => r.hero.x0 + r.hero.w)) - Math.min(...row.map((r) => r.hero.x0));
    const meanFill = row.reduce((a, r) => a + fillOf(r), 0) / row.length;
    if (row.length < 2 || uw < 2.5 * t.hero.h || meanFill > 0.68 || (row.length < 3 && meanFill > 0.6)) continue;
    // Bits of a bigger shape (a sun's rays, an earth's continents) are not words.
    const ux0 = Math.min(...row.map((r) => r.hero.x0)), uy0 = Math.min(...row.map((r) => r.hero.y0)), uy1 = Math.max(...row.map((r) => r.hero.y0 + r.hero.h));
    const ucx = ux0 + uw / 2, ucy = (uy0 + uy1) / 2;
    if (ts.some((o) => !cand.includes(o) && o.heroArea > uw * (uy1 - uy0) * 1.5 && ucx > o.hero.x0 && ucx < o.hero.x0 + o.hero.w && ucy > o.hero.y0 && ucy < o.hero.y0 + o.hero.h)) continue;
    row.forEach((r) => used.add(r));
    // Union over time: for each frame any member is present, the union of their boxes.
    const byFrame = new Map<number, Box>();
    for (const r of row) r.frames.forEach((f, k) => { const b = r.boxes[k], c = byFrame.get(f); byFrame.set(f, c ? { x0: Math.min(c.x0, b.x0), y0: Math.min(c.y0, b.y0), x1: Math.max(c.x1, b.x1), y1: Math.max(c.y1, b.y1) } : { ...b }); });
    const frames = [...byFrame.keys()].sort((a, b) => a - b);
    const boxes = frames.map((f) => byFrame.get(f)!);
    const area = boxes.map((b) => (b.x1 - b.x0) * (b.y1 - b.y0));
    const k = area.indexOf(Math.max(...area));
    const hb = boxes[k];
    out.push({ id: t.id, label: t.label, color: t.color, frames, boxes, area, heroAt: frames[k], heroArea: area[k], hero: { x0: hb.x0, y0: hb.y0, w: hb.x1 - hb.x0, h: hb.y1 - hb.y0, bits: new Uint8Array(0) }, kind: 'text', members: row.length });
  }
  return [...ts.filter((t) => !used.has(t)), ...out];
}

// ---- shapes --------------------------------------------------------------------------------------
function fitShape(t: Track) {
  const m = t.hero;
  const fill = t.heroArea / (m.w * m.h);
  if (fill > 0.93) { t.kind = 'rect'; return; }
  // Ellipse: overlap with the ellipse inscribed in the box.
  let I = 0, E = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const u = (x + 0.5) / m.w * 2 - 1, v = (y + 0.5) / m.h * 2 - 1;
    const inE = u * u + v * v <= 1;
    if (inE) E++;
    if (inE && m.bits[y * m.w + x]) I++;
  }
  const eIou = I / (E + t.heroArea - I);
  if (eIou > 0.88) { t.kind = 'ellipse'; return; }
  if (fill > 0.84) {
    // Rounded rectangle: the missing area is the four corners, (4 - pi) r^2.
    const r = Math.sqrt(Math.max(0, m.w * m.h - t.heroArea) / (4 - Math.PI));
    if (r < Math.min(m.w, m.h) / 2) { t.kind = 'rect'; t.radius = r; return; }
  }
  t.kind = 'path';
  t.contour = simplify(trace(m), 0.75);
}

/** Moore-neighbour tracing of the mask's outer boundary (pixel centres, mask coordinates). */
export function trace(m: Mask): [number, number][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.bits[y * m.w + x] === 1;
  let sx = -1, sy = -1;
  outer: for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (at(x, y)) { sx = x; sy = y; break outer; }
  if (sx < 0) return [];
  const D: [number, number][] = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const pts: [number, number][] = [[sx, sy]];
  let px = sx, py = sy, back = 0; // backtrack direction: west of the start is outside
  for (let step = 0; step < m.w * m.h * 4; step++) {
    let found = false;
    for (let k = 1; k <= 8; k++) {
      const di = (back + k) % 8;
      const nx = px + D[di][0], ny = py + D[di][1];
      if (at(nx, ny)) {
        const bx = px + D[(back + k - 1) % 8][0], by = py + D[(back + k - 1) % 8][1];
        px = nx; py = ny;
        back = D.findIndex(([dx, dy]) => dx === bx - px && dy === by - py);
        if (back < 0) back = 0;
        found = true;
        break;
      }
    }
    if (!found || (px === sx && py === sy)) break;
    pts.push([px, py]);
  }
  return pts;
}

/** Ramer-Douglas-Peucker on a closed polygon. */
export function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 4) return pts;
  const rdp = (a: number, b: number, keep: Uint8Array) => {
    let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep[mi] = 1; rdp(a, mi, keep); rdp(mi, b, keep); }
  };
  // Split at the point farthest from the start so the closed loop simplifies well.
  let far = 0, fd = 0;
  pts.forEach(([x, y], i) => { const d = Math.hypot(x - pts[0][0], y - pts[0][1]); if (d > fd) { fd = d; far = i; } });
  const keep = new Uint8Array(pts.length);
  keep[0] = 1; keep[far] = 1;
  rdp(0, far, keep);
  const loop = [...pts, pts[0]];
  const keep2 = new Uint8Array(loop.length);
  const sub = (a: number, b: number) => {
    let md = 0, mi = -1;
    const [ax, ay] = loop[a], [bx, by] = loop[b];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - loop[i][1]) - (ax - loop[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep2[mi] = 1; sub(a, mi); sub(mi, b); }
  };
  sub(far, loop.length - 1);
  return pts.filter((_, i) => keep[i] || keep2[i]);
}

// ---- motion ----------------------------------------------------------------------------------------
/** Candidate eases (cubic-bezier) that keyframe segments are snapped to. */
export const EASES: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1], inOut: [0.65, 0, 0.35, 1], out: [0.22, 1, 0.36, 1], in: [0.55, 0, 1, 0.45],
  sine: [0.37, 0, 0.63, 1], outBack: [0.34, 1.56, 0.64, 1], soft: [0.25, 0.46, 0.45, 0.94],
};
const easeFns = Object.fromEntries(Object.entries(EASES).map(([k, v]) => [k, cubicBezier(...v)]));

/** 1-D RDP on (t, v) samples: indices of the keyframes to keep. */
export function reduceKeys(t: number[], v: number[], eps: number): number[] {
  const keep = new Set([0, t.length - 1]);
  const go = (a: number, b: number) => {
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const u = (t[i] - t[a]) / (t[b] - t[a] || 1); const d = Math.abs(v[i] - (v[a] + (v[b] - v[a]) * u)); if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep.add(mi); go(a, mi); go(mi, b); }
  };
  if (t.length > 2) go(0, t.length - 1);
  return [...keep].sort((a, b) => a - b);
}

/** The ease that best explains the samples between two keyframes. */
export function fitEase(t: number[], v: number[], a: number, b: number, o: { spatial?: boolean } = {}): [number, number, number, number] {
  const dv = v[b] - v[a];
  // Moving things never travel at a constant rate in good motion design; for positions
  // the closest curved ease stands in for a measured straight run.
  const fallback = o.spatial ? EASES.sine : EASES.linear;
  if (b - a < 2 || Math.abs(dv) < 1e-6) return fallback;
  let best = o.spatial ? 'sine' : 'linear', be = Infinity;
  for (const [name, fn] of Object.entries(easeFns)) {
    if (o.spatial && name === 'linear') continue;
    let e = 0;
    for (let i = a + 1; i < b; i++) { const u = (t[i] - t[a]) / (t[b] - t[a]); const p = (v[i] - v[a]) / dv; e += (fn(u) - p) ** 2; }
    if (e < be) { be = e; best = name; }
  }
  return EASES[best];
}
