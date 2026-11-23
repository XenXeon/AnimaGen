// Reading a shot the way an editor rebuilding it would: what text is on screen (OCR),
// which things are separate objects (all their colours together, not colour blobs),
// whether each is a simple solid shape or detailed artwork, and how each moves.
// Measurement is done at a small analysis size; artwork and text are read from the
// full-resolution frame where they are largest and sharpest.
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Frames } from './video.js';
import { frameAt } from './video.js';
import { type Shot, type Bg, type Box, type Mask, shotBackground, bgAt, trace, simplify, pixDiff, iou } from './analyze.js';
import { type Lab, dE, labLut, lutIndex, rgbToLab, labToRgb } from './color.js';
import { ocrImages, ocrAvailable, type OcrLine } from './ocr.js';

export interface TextEl { text: string; box: { x: number; y: number; w: number; h: number }; color: Lab; weight: number; first: number; last: number; settled: number; reveal?: { i: number; words: number }[] }
export interface ObjEl {
  id: number; frames: number[]; boxes: Box[]; area: number[]; heroAt: number; heroArea: number;
  look: 'rect' | 'ellipse' | 'path' | 'sprite'; color?: Lab; radius?: number; contour?: [number, number][];
  crop: { x: number; y: number; w: number; h: number }; sprite?: string;
}
export interface ShotRead { shot: Shot; bg: Bg; texts: TextEl[]; objects: ObjEl[]; motion: number; plate?: string }

export interface Hi { w: number; h: number; k: number; get: (i: number) => Promise<Uint8Array> }

/** Full-resolution frames on demand (cached), at up to 1280 px wide. */
export function hiRes(file: string, F: Frames): Hi {
  const w = Math.min(1280, F.probe.width), h = Math.round((w * F.probe.height) / F.probe.width / 2) * 2;
  const cache = new Map<number, Promise<Uint8Array>>();
  return { w, h, k: w / F.w, get: (i) => { let p = cache.get(i); if (!p) { p = frameAt(file, (i + 0.5) / F.fps, w, h); cache.set(i, p); } return p; } };
}

function savePng(file: string, rgb: Uint8Array, w: number, h: number) {
  const c = createCanvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { img.data[i * 4] = rgb[i * 3]; img.data[i * 4 + 1] = rgb[i * 3 + 1]; img.data[i * 4 + 2] = rgb[i * 3 + 2]; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  writeFileSync(file, c.toBuffer('image/png'));
}

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const sim = (a: string, b: string) => {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
};

/** Text on screen across the shot: OCR on sampled frames, lines tracked by their words and place. */
async function readTexts(F: Frames, s: Shot, hi: Hi, bg: Bg, tmp: string): Promise<TextEl[]> {
  if (!ocrAvailable()) return [];
  const step = Math.max(1, Math.round(F.fps * 0.4), Math.ceil((s.i1 - s.i0) / 24));
  const idx: number[] = [];
  for (let i = s.i0 + 2; i < s.i1 - 1; i += step) idx.push(i);
  idx.push(Math.max(s.i0, s.i1 - 2));
  const picks = [...new Set(idx)].filter((i) => i < s.i1);
  const files: string[] = [];
  for (const i of picks) { const f = join(tmp, `ocr-${i}.png`); savePng(f, await hi.get(i), hi.w, hi.h); files.push(f); }
  const pages = await ocrImages(files);
  interface T { key: string; text: string; seen: { i: number; line: OcrLine }[]; reveal?: boolean }
  let tracks: T[] = [];
  pages.forEach((pg, k) => {
    for (const line of pg.lines) {
      line.text = line.text.replace(/[\uFFFD\u0000-\u001F]/g, '').replace(/\s{2,}/g, ' ').trim();
      const key = norm(line.text);
      if (key.length < 2 || line.h < 6) continue;
      const cx = line.x + line.w / 2, cy = line.y + line.h / 2;
      const t = tracks.find((x) => { const last = x.seen[x.seen.length - 1].line; return sim(x.key, key) > 0.75 && Math.abs(last.y + last.h / 2 - cy) < Math.max(last.h, line.h) * 0.8 && Math.abs(last.x + last.w / 2 - cx) < Math.max(last.w, line.w) * 0.6; });
      if (t) { t.seen.push({ i: picks[k], line }); if (line.text.length >= t.text.length) { t.text = line.text; t.key = key; } }
      else tracks.push({ key, text: line.text, seen: [{ i: picks[k], line }] });
    }
  });
  // Slots: lines that take turns in the same place (captions, a changing label).
  const boxOf = (t: T) => t.seen[t.seen.length - 1].line;
  const overlap = (a: OcrLine, b: OcrLine) => {
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return ix > -Math.max(a.h, b.h) * 2 && iy > Math.min(a.h, b.h) * 0.4;
  };
  // A line that grows into the next one (words revealed one by one) is one line, revealed word by word.
  tracks.sort((a, b) => a.seen[0].i - b.seen[0].i);
  for (let changed = true; changed;) {
    changed = false;
    for (const a of tracks) for (const b of tracks) {
      if (a === b || !overlap(boxOf(a), boxOf(b))) continue;
      const aEnd = a.seen[a.seen.length - 1].i, bStart = b.seen[0].i;
      if (bStart >= aEnd && bStart - aEnd <= step * 2 && b.key.startsWith(a.key) && b.key.length > a.key.length) {
        b.seen = [...a.seen, ...b.seen]; b.reveal = true;
        tracks = tracks.filter((x) => x !== a); changed = true; break;
      }
    }
  }
  const lut = labLut();
  const out: TextEl[] = [];
  for (const t of tracks) {
    // Settled place: the last sighting (entrances move things into place).
    const set = t.seen[t.seen.length - 1];
    const L = set.line;
    const rgb = await hi.get(set.i);
    const inkD: { l: Lab; d: number }[] = [];
    let n = 0;
    for (let y = L.y; y < L.y + L.h; y++) for (let x = L.x; x < L.x + L.w; x++) {
      if (x < 0 || y < 0 || x >= hi.w || y >= hi.h) continue;
      const p = (y * hi.w + x) * 3, o = lutIndex(rgb[p], rgb[p + 1], rgb[p + 2]) * 3;
      const l: Lab = [lut[o], lut[o + 1], lut[o + 2]];
      n++;
      const d = dE(l, bgAt(bg, x / hi.k, y / hi.k, F.w, F.h));
      if (d > 30) inkD.push({ l, d });
    }
    if (!inkD.length) continue;
    const inks = inkD.map((x) => x.l);
    // The ink's own colour: its purest pixels (anti-aliased edges blend toward the backdrop).
    const dmax = Math.max(...inkD.map((x) => x.d));
    const core = inkD.filter((x) => x.d >= dmax * 0.8).map((x) => x.l);
    const med = (c: number) => core.map((l) => l[c]).sort((a, b) => a - b)[Math.floor(core.length / 2)];
    const fill = inks.length / Math.max(1, n);
    // Its life is bounded by the other lines that use the same place, sampled before and after it.
    const rivals = tracks.filter((o2) => o2 !== t && overlap(boxOf(o2), L)).flatMap((o2) => o2.seen.map((x) => x.i));
    const lo = Math.max(s.i0, ...rivals.filter((i) => i < t.seen[0].i).map((i) => i + 1));
    const hiB = Math.min(s.i1 - 1, ...rivals.filter((i) => i > set.i).map((i) => i - 1));
    // Within those bounds: ink coverage in its box, frame by frame (analysis size).
    const bx0 = Math.floor(L.x / hi.k), by0 = Math.floor(L.y / hi.k), bx1 = Math.ceil((L.x + L.w) / hi.k), by1 = Math.ceil((L.y + L.h) / hi.k);
    const cov = (i: number) => { const fr = F.frames[i]; let c = 0, m = 0; for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) { if (x < 0 || y < 0 || x >= F.w || y >= F.h) continue; const p = (y * F.w + x) * 3, o = lutIndex(fr[p], fr[p + 1], fr[p + 2]) * 3; m++; if (dE([lut[o], lut[o + 1], lut[o + 2]], bgAt(bg, x, y, F.w, F.h)) > 30) c++; } return m ? c / m : 0; };
    const full = cov(set.i) || 1e-6;
    // A word-by-word line starts with its first word; a whole line starts when half its ink is there.
    const startAt = t.reveal ? 0.12 : 0.45;
    let first = t.seen[0].i, last = set.i;
    while (first > lo && cov(first - 1) / full > startAt) first--;
    while (last < hiB && cov(last + 1) / full > 0.45) last++;
    out.push({ text: t.text, box: { x: L.x, y: L.y, w: L.w, h: L.h }, color: [med(0), med(1), med(2)], weight: fill > 0.34 ? 800 : fill > 0.24 ? 700 : 500, first, last, settled: set.i, reveal: t.reveal && t.seen.length > 1 ? t.seen.map((x) => ({ i: x.i, words: x.line.words.length })) : undefined });
  }
  return out;
}

/** Foreground mask at analysis size: far from the backdrop, outside the text boxes, one pixel dilated. */
function fgMask(F: Frames, fr: Uint8Array, bg: Bg, block: Uint8Array): Uint8Array {
  const lut = labLut(), m = new Uint8Array(F.w * F.h);
  for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) {
    const i = y * F.w + x;
    if (block[i]) continue;
    const p = i * 3, o = lutIndex(fr[p], fr[p + 1], fr[p + 2]) * 3;
    if (dE([lut[o], lut[o + 1], lut[o + 2]], bgAt(bg, x, y, F.w, F.h)) > 15) m[i] = 1;
  }
  const d = m.slice();
  for (let y = 1; y < F.h - 1; y++) for (let x = 1; x < F.w - 1; x++) { const i = y * F.w + x; if (!m[i] && (m[i - 1] || m[i + 1] || m[i - F.w] || m[i + F.w])) d[i] = 1; }
  return d;
}

interface Comp { box: Box; area: number; pix: Int32Array }
function comps(F: Frames, m: Uint8Array, minArea: number): Comp[] {
  const seen = new Uint8Array(m.length), out: Comp[] = [], st = new Int32Array(m.length);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    let top = 0, x0 = F.w, y0 = F.h, x1 = 0, y1 = 0;
    const pix: number[] = [];
    st[top++] = s; seen[s] = 1;
    while (top) {
      const q = st[--top], x = q % F.w, y = (q / F.w) | 0;
      pix.push(q);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const r of [x > 0 ? q - 1 : -1, x < F.w - 1 ? q + 1 : -1, y > 0 ? q - F.w : -1, y < F.h - 1 ? q + F.w : -1]) if (r >= 0 && m[r] && !seen[r]) { seen[r] = 1; st[top++] = r; }
    }
    if (pix.length >= minArea) out.push({ box: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, area: pix.length, pix: Int32Array.from(pix) });
  }
  return out;
}

export async function readShot(F: Frames, s: Shot, hi: Hi, o: { dir: string; tmp: string; name: string; maxObjects?: number }): Promise<ShotRead> {
  const bg = shotBackground(F, s);
  const texts = await readTexts(F, s, hi, bg, o.tmp);
  // Text areas are text's, not objects' (padded a little).
  const blockAt = (i: number) => {
    const b = new Uint8Array(F.w * F.h);
    for (const t of texts) {
      if (i < t.first - 2 || i > t.last + 2) continue;
      const pad = t.box.h * 0.35;
      for (let y = Math.floor((t.box.y - pad) / hi.k); y < Math.ceil((t.box.y + t.box.h + pad) / hi.k); y++) for (let x = Math.floor((t.box.x - pad) / hi.k); x < Math.ceil((t.box.x + t.box.w + pad) / hi.k); x++) if (x >= 0 && y >= 0 && x < F.w && y < F.h) b[y * F.w + x] = 1;
    }
    return b;
  };
  const lut = labLut();
  const N = F.w * F.h;
  const labOf = (fr: Uint8Array, i: number): Lab => { const o2 = lutIndex(fr[i * 3], fr[i * 3 + 1], fr[i * 3 + 2]) * 3; return [lut[o2], lut[o2 + 1], lut[o2 + 2]]; };
  const bgL = new Float32Array(N * 3);
  for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) { const b = bgAt(bg, x, y, F.w, F.h); bgL.set(b, (y * F.w + x) * 3); }
  const isFg = (l: Lab, i: number) => dE(l, [bgL[i * 3], bgL[i * 3 + 1], bgL[i * 3 + 2]]) > 12;

  // ---- 1. The settled plate: what is on screen near the end of the shot and has stopped changing.
  const edge = Math.max(1, Math.round(F.fps * 0.4));
  const settleI = Math.max(s.i0, s.i1 - 1 - edge);
  const settled = F.frames[settleI];
  const finalLab = new Float32Array(N * 3), stableFrom = new Int32Array(N).fill(-1);
  const blockS = blockAt(settleI);
  for (let i = 0; i < N; i++) { const l = labOf(settled, i); finalLab.set(l, i * 3); if (!blockS[i] && isFg(l, i)) stableFrom[i] = settleI; }
  // Walk back in time while each pixel keeps its settled colour: that's when it arrived and stayed.
  const open = new Uint8Array(N); for (let i = 0; i < N; i++) open[i] = stableFrom[i] >= 0 ? 1 : 0;
  for (let t = settleI - 1; t >= s.i0; t--) {
    const fr = F.frames[t];
    let any = false;
    for (let i = 0; i < N; i++) { if (!open[i]) continue; const l = labOf(fr, i); if (dE(l, [finalLab[i * 3], finalLab[i * 3 + 1], finalLab[i * 3 + 2]]) < 10) { stableFrom[i] = t; any = true; } else open[i] = 0; }
    if (!any) break;
  }
  // Static pixels must hold for a moment before the settle frame (not just pass through it).
  const holdMin = Math.round(F.fps * 0.3);
  const isStatic = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (stableFrom[i] >= 0 && settleI - stableFrom[i] >= holdMin) isStatic[i] = 1;
  const minArea = Math.max(6, Math.round(N * 0.0004));

  // ---- 2. Moving things: foreground that isn't (yet) the settled plate, tracked across frames.
  interface Tr { id: number; frames: number[]; boxes: Box[]; area: number[]; comps: Comp[]; heroAt: number; heroArea: number; hero: Comp }
  const tracks: Tr[] = [];
  let next = 1000, motion = 0;
  for (let i = s.i0; i < s.i1; i++) {
    if (i > s.i0) motion += pixDiff(F.frames[i], F.frames[i - 1]);
    const fr = F.frames[i], block = blockAt(i), m = new Uint8Array(N);
    for (let q = 0; q < N; q++) { if (block[q] || (isStatic[q] && stableFrom[q] <= i)) continue; const l = labOf(fr, q); if (isFg(l, q)) m[q] = 1; }
    const cs = comps(F, m, minArea);
    const live = tracks.filter((t) => i - t.frames[t.frames.length - 1] <= 3);
    const pairs: { t: Tr; c: Comp; sc: number }[] = [];
    for (const t of live) for (const c of cs) {
      const lb = t.boxes[t.boxes.length - 1], la = t.area[t.area.length - 1];
      const ar = Math.min(la, c.area) / Math.max(la, c.area);
      const dist = Math.hypot((c.box.x0 + c.box.x1 - lb.x0 - lb.x1) / 2, (c.box.y0 + c.box.y1 - lb.y0 - lb.y1) / 2) / F.w;
      const sc = 0.55 * iou(lb, c.box) + 0.25 * ar + 0.2 * Math.max(0, 1 - dist / 0.15);
      if (sc > 0.28 && ar > 0.2) pairs.push({ t, c, sc });
    }
    pairs.sort((a, b) => b.sc - a.sc);
    const ut = new Set<Tr>(), uc = new Set<Comp>();
    const add = (t: Tr, c: Comp) => { t.frames.push(i); t.boxes.push(c.box); t.area.push(c.area); t.comps.push(c); if (c.area > t.heroArea) { t.heroArea = c.area; t.heroAt = i; t.hero = c; } };
    for (const { t, c } of pairs) { if (ut.has(t) || uc.has(c)) continue; ut.add(t); uc.add(c); add(t, c); }
    for (const c of cs) if (!uc.has(c)) { const t: Tr = { id: next++, frames: [], boxes: [], area: [], comps: [], heroAt: i, heroArea: 0, hero: c }; tracks.push(t); add(t, c); }
  }
  // Text that OCR missed at some moments is still text: anything mostly inside a text area is dropped.
  const tboxes = texts.map((t) => ({ x0: (t.box.x - t.box.h * 0.3) / hi.k, y0: (t.box.y - t.box.h * 0.3) / hi.k, x1: (t.box.x + t.box.w + t.box.h * 0.3) / hi.k, y1: (t.box.y + t.box.h * 1.3) / hi.k }));
  const inText = (b: Box) => { const a = (b.x1 - b.x0) * (b.y1 - b.y0); let cov = 0; for (const t of tboxes) cov += Math.max(0, Math.min(b.x1, t.x1) - Math.max(b.x0, t.x0)) * Math.max(0, Math.min(b.y1, t.y1) - Math.max(b.y0, t.y0)); return cov / Math.max(1, a) > 0.5; };
  // Each moving thing is cut from a settled moment of its life (near full size, mid-life, away from the shot's edges).
  for (const t of tracks) {
    const big = t.frames.map((_, j) => j).filter((j) => t.area[j] >= t.heroArea * 0.85);
    const inner = big.filter((j) => t.frames[j] >= s.i0 + edge && t.frames[j] < s.i1 - edge);
    const pool = inner.length ? inner : big;
    const mid = t.frames[Math.floor(t.frames.length / 2)];
    const j = pool.sort((a, b) => Math.abs(t.frames[a] - mid) - Math.abs(t.frames[b] - mid))[0];
    if (j !== undefined) { t.heroAt = t.frames[j]; t.hero = t.comps[j]; t.heroArea = t.area[j]; }
  }
  const minFrames = Math.max(2, Math.round(F.fps * 0.25));
  // Only things that really travel or change size count as moving (a floating object's edge slivers don't).
  const travels = (t: Tr) => { const cx = t.boxes.map((b) => (b.x0 + b.x1) / 2), cy = t.boxes.map((b) => (b.y0 + b.y1) / 2); const disp = Math.hypot(Math.max(...cx) - Math.min(...cx), Math.max(...cy) - Math.min(...cy)); return disp >= F.w * 0.03 || Math.max(...t.area) / Math.max(1, Math.min(...t.area)) >= 1.8; };
  const moving = tracks.filter((t) => (t.frames.length >= minFrames || t.heroArea > N * 0.01) && !inText(t.hero.box) && travels(t) && t.heroArea >= minArea * 2)
    .sort((a, b) => b.heroArea * Math.sqrt(b.frames.length) - a.heroArea * Math.sqrt(a.frames.length)).slice(0, o.maxObjects ?? 30);

  // ---- 3. Look at each piece at full resolution and decide: plain shape, or artwork cut out as drawn.
  mkdirSync(join(o.dir, 'assets', 'reverse'), { recursive: true });
  const objects: ObjEl[] = [];
  const cutOut = async (id: number, pix: ArrayLike<number>, box: Box, at: number, base: Omit<ObjEl, 'look' | 'crop' | 'id'>): Promise<ObjEl | null> => {
    const rgb = await hi.get(at);
    const k = hi.k, margin = 2;
    const cx0 = Math.max(0, Math.floor((box.x0 - margin) * k)), cy0 = Math.max(0, Math.floor((box.y0 - margin) * k));
    const cx1 = Math.min(hi.w, Math.ceil((box.x1 + margin) * k)), cy1 = Math.min(hi.h, Math.ceil((box.y1 + margin) * k));
    const cw = cx1 - cx0, ch = cy1 - cy0;
    if (cw < 2 || ch < 2) return null;
    const own = new Uint8Array(N);
    for (let q = 0; q < pix.length; q++) own[pix[q]] = 1;
    const grown = own.slice();
    for (let r = 0; r < 2; r++) { const g2 = grown.slice(); for (let y = 1; y < F.h - 1; y++) for (let x = 1; x < F.w - 1; x++) { const i = y * F.w + x; if (!grown[i] && (grown[i - 1] || grown[i + 1] || grown[i - F.w] || grown[i + F.w])) g2[i] = 1; } grown.set(g2); }
    const alpha = new Float32Array(cw * ch), labs: Lab[] = [];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const X = cx0 + x, Y = cy0 + y;
      const ax = Math.min(F.w - 1, Math.floor(X / k)), ay = Math.min(F.h - 1, Math.floor(Y / k));
      if (!grown[ay * F.w + ax]) continue;
      const p = (Y * hi.w + X) * 3, oo = lutIndex(rgb[p], rgb[p + 1], rgb[p + 2]) * 3;
      const l: Lab = [lut[oo], lut[oo + 1], lut[oo + 2]];
      const a = Math.max(0, Math.min(1, (dE(l, bgAt(bg, X / k, Y / k, F.w, F.h)) - 7) / 16));
      alpha[y * cw + x] = a;
      if (a > 0.95) labs.push(l);
    }
    if (labs.length < 4) return null;
    const med = (c: number) => labs.map((l) => l[c]).sort((a2, b2) => a2 - b2)[Math.floor(labs.length / 2)];
    const mc: Lab = [med(0), med(1), med(2)];
    const solid = labs.filter((l) => dE(l, mc) < 8).length / labs.length > 0.9;
    const el: ObjEl = { ...base, id, look: 'sprite', crop: { x: cx0, y: cy0, w: cw, h: ch } };
    if (solid) {
      const bits = new Uint8Array(cw * ch);
      let area = 0, mx0 = cw, my0 = ch, mx1 = 0, my1 = 0;
      for (let i = 0; i < cw * ch; i++) if (alpha[i] > 0.5) { bits[i] = 1; area++; const x = i % cw, y = (i / cw) | 0; if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y; }
      const bw = mx1 - mx0 + 1, bh = my1 - my0 + 1, fill = area / Math.max(1, bw * bh);
      let I = 0, E = 0;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const u = (x + 0.5) / bw * 2 - 1, v = (y + 0.5) / bh * 2 - 1, inE = u * u + v * v <= 1; if (inE) E++; if (inE && bits[(y + my0) * cw + x + mx0]) I++; }
      el.color = mc;
      el.crop = { x: cx0 + mx0, y: cy0 + my0, w: bw, h: bh };
      if (fill > 0.94) el.look = 'rect';
      else if (I / (E + area - I) > 0.9) el.look = 'ellipse';
      else if (fill > 0.84) { el.look = 'rect'; el.radius = Math.sqrt(Math.max(0, bw * bh - area) / (4 - Math.PI)); }
      else if (fill > 0.25) {
        el.look = 'path';
        el.contour = simplify(trace({ x0: 0, y0: 0, w: cw, h: ch, bits }), 1.1).map(([x, y]) => [x - mx0, y - my0]);
        if (el.contour.length < 3) { el.look = 'sprite'; el.crop = { x: cx0, y: cy0, w: cw, h: ch }; }
      } else { el.look = 'sprite'; el.crop = { x: cx0, y: cy0, w: cw, h: ch }; } // thin lines and rings: keep as drawn
    }
    if (el.look === 'sprite') {
      const c = createCanvas(cw, ch), g = c.getContext('2d'), img = g.createImageData(cw, ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, p = ((cy0 + y) * hi.w + cx0 + x) * 3; img.data[i * 4] = rgb[p]; img.data[i * 4 + 1] = rgb[p + 1]; img.data[i * 4 + 2] = rgb[p + 2]; img.data[i * 4 + 3] = Math.round(alpha[i] * 255); }
      g.putImageData(img, 0, 0);
      el.sprite = `assets/reverse/${o.name}-${id}.png`;
      writeFileSync(join(o.dir, el.sprite), c.toBuffer('image/png'));
    }
    return el;
  };
  // Static pieces: whole objects on the settled frame (all their colours together), minus anything
  // that moves; they appear when most of their pixels arrived and stay to the end of the shot.
  const movingNow = new Uint8Array(N);
  // Only what is still moving at the settle frame is carved out of the plate (a thing that has
  // arrived and stopped belongs to it).
  const stillMoving = (t: Tr) => { const js = t.frames.map((f2, j) => j).filter((j) => t.frames[j] >= settleI - edge && t.frames[j] <= settleI); if (js.length < 2) return false; const a = t.boxes[js[0]], b = t.boxes[js[js.length - 1]]; return Math.hypot((a.x0 + a.x1 - b.x0 - b.x1) / 2, (a.y0 + a.y1 - b.y0 - b.y1) / 2) > F.w * 0.006 || Math.abs(t.area[js[0]] - t.area[js[js.length - 1]]) > t.area[js[js.length - 1]] * 0.08; };
  const displaced = (t: Tr) => { const cx = t.boxes.map((b) => (b.x0 + b.x1) / 2), cy = t.boxes.map((b) => (b.y0 + b.y1) / 2); return Math.hypot(Math.max(...cx) - Math.min(...cx), Math.max(...cy) - Math.min(...cy)) >= F.w * 0.03; };
  for (const t of moving) { if (!stillMoving(t) || !displaced(t) || t.heroArea < minArea * 6) continue; const j = t.frames.indexOf(settleI); const c = j >= 0 ? t.comps[j] : null; if (c) for (const q of c.pix) movingNow[q] = 1; }
  const settledMask = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (stableFrom[i] >= 0 && !movingNow[i]) settledMask[i] = 1;
  // How much of the smaller box lies inside the other (a growing pop-in fails IoU but not this).
  const contain = (a: Box, b: Box) => { const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)); return (ix * iy) / Math.max(1, Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0))); };
  const staticBoxes: Box[] = [];
  let gi = 1;
  const adopted = new Set<Tr>();
  for (const c of comps(F, settledMask, minArea).filter((x) => !inText(x.box)).sort((a, b) => b.area - a.area).slice(0, 40)) {
    const st = Array.from(c.pix).filter((q) => isStatic[q]);
    if (st.length < c.pix.length * 0.5) continue; // mostly still changing at the end: not a settled thing
    const arrivals = st.map((q) => stableFrom[q]).sort((a, b) => a - b);
    const from = arrivals[Math.floor(arrivals.length * 0.5)];
    // Did it arrive moving (a pop-in, a slide)? A moving track that ends up on top of it is its entrance:
    // adopt that track's measured path up to the moment it settled.
    let frames = [from, s.i1 - 1], boxes = [c.box, c.box], area = [c.area, c.area];
    const entry = moving.filter((t) => !adopted.has(t) && contain(t.boxes[t.boxes.length - 1], c.box) > 0.6).sort((a, b) => b.frames.length - a.frames.length)[0];
    if (entry) {
      adopted.add(entry);
      // Only the moments just before it settled, where the moving blob is this object alone (no bigger, inside it).
      const before = entry.frames.map((fi, j) => j).filter((j) => entry.frames[j] < from && from - entry.frames[j] <= F.fps * 1.5 && entry.area[j] <= c.area * 1.15 && contain(entry.boxes[j], c.box) > 0.6);
      if (before.length >= 2) {
        // Scale the moving boxes to the settled object's frame of reference.
        frames = [...before.map((j) => entry.frames[j]), from, s.i1 - 1];
        boxes = [...before.map((j) => entry.boxes[j]), c.box, c.box];
        area = [...before.map((j) => Math.min(c.area * 1.15, entry.area[j])), c.area, c.area];
      }
    }
    const el = await cutOut(gi++, c.pix, c.box, settleI, { frames, boxes, area, heroAt: settleI, heroArea: c.area });
    if (el) { objects.push(el); staticBoxes.push(c.box); }
  }
  // Moving pieces (that didn't turn out to be a static thing's entrance): their own settled moment and path.
  for (const t of moving) {
    if (adopted.has(t)) continue;
    // Its settled form is already a static piece: this was that piece arriving, not a second thing.
    if (staticBoxes.some((b) => contain(t.hero.box, b) > 0.7 && t.frames[t.frames.length - 1] >= settleI - edge)) continue;
    const el = await cutOut(t.id, t.hero.pix, t.hero.box, t.heroAt, { frames: t.frames, boxes: t.boxes, area: t.area, heroAt: t.heroAt, heroArea: t.heroArea });
    if (el) objects.push(el);
  }
  // The backdrop as it really looks (soft glows, vignettes, textures): the settled frame with every
  // foreground pixel filled in from the fitted backdrop surface.
  const hs = await hi.get(settleI);
  const pc = createCanvas(hi.w, hi.h), pg = pc.getContext('2d'), pimg = pg.createImageData(hi.w, hi.h);
  for (let y = 0; y < hi.h; y++) for (let x = 0; x < hi.w; x++) {
    const i = y * hi.w + x, p = i * 3, oo = lutIndex(hs[p], hs[p + 1], hs[p + 2]) * 3;
    const fbg = bgAt(bg, x / hi.k, y / hi.k, F.w, F.h);
    const keep = dE([lut[oo], lut[oo + 1], lut[oo + 2]], fbg) < 13;
    const [r, g, b] = keep ? [hs[p], hs[p + 1], hs[p + 2]] : labToRgb(fbg);
    pimg.data[i * 4] = r; pimg.data[i * 4 + 1] = g; pimg.data[i * 4 + 2] = b; pimg.data[i * 4 + 3] = 255;
  }
  pg.putImageData(pimg, 0, 0);
  const plate = `assets/reverse/${o.name}-plate.jpg`;
  writeFileSync(join(o.dir, plate), pc.toBuffer('image/jpeg', 88));
  return { shot: s, bg, texts, objects, motion: motion / Math.max(1, s.i1 - s.i0 - 1), plate };
}

export const labOfRgb = (r: number, g: number, b: number) => rgbToLab(r, g, b);
