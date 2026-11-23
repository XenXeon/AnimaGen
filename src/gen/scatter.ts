// Scatter / classification plots: the picture behind machine-learning explainers
// (SVM, logistic regression, k-NN, clustering, kernels). Two classes of points on a
// plane, and the things a model draws over them, each revealed when the narration
// mentions it: candidate lines, a risky line, the best boundary, the margin "street",
// circled support vectors, the normal vector w, a new point being classified,
// rule-breaking points (slack), a curved boundary, and lifting points into a new
// dimension so a flat cut separates them.
//
// The geometry is real: the data is generated (the same points in every scene of a
// video, so the example carries through) and the maximum-margin line is computed by
// sweeping directions, so the support vectors are the actual closest points.
import type { Builder } from './recipes.js';
import { f1 } from './recipes.js';
import { ellipseD } from './diagrams.js';

export interface ScatterSpec {
  /** separable | overlap | outlier | ring | xor | clusters */
  points?: string;
  /** Elements in order of appearance. */
  show?: string[];
  labels?: string[];
  axes?: string[];
  notes?: string[];
}
export const SCATTER_DATA = ['separable', 'overlap', 'outlier', 'ring', 'xor', 'clusters'] as const;
export const SCATTER_SHOW = ['points', 'lines', 'close', 'line', 'margin', 'support', 'w', 'new', 'slack', 'curve', 'lift'] as const;

type P = { x: number; y: number; c: 0 | 1; out?: boolean };

function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return s / 4294967296; }; }
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());

/** The dataset for a pattern (deterministic: every scene of a video shows the same points). */
export function scatterData(kind: string): P[] {
  const r = rng(kind === 'ring' ? 7 : kind === 'xor' ? 11 : 3);
  const pts: P[] = [];
  const blob = (cx: number, cy: number, c: 0 | 1, n: number, s = 0.16, keep?: (x: number, y: number) => boolean) => {
    for (let k = 0, tries = 0; k < n && tries < 500; tries++) {
      const x = cx + gauss(r) * s, y = cy + gauss(r) * s;
      if (Math.abs(x) > 0.9 || Math.abs(y) > 0.9 || (keep && !keep(x, y))) continue;
      if (pts.some((p) => Math.hypot(p.x - x, p.y - y) < 0.075)) continue;
      pts.push({ x, y, c }); k++;
    }
  };
  if (kind === 'ring') {
    blob(0, 0, 0, 10, 0.15, (x, y) => Math.hypot(x, y) < 0.3);
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2 + r() * 0.3, rr = 0.62 + r() * 0.2; pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, c: 1 }); }
  } else if (kind === 'xor') {
    blob(-0.45, 0.45, 0, 6, 0.12); blob(0.45, -0.45, 0, 6, 0.12); blob(0.45, 0.45, 1, 6, 0.12); blob(-0.45, -0.45, 1, 6, 0.12);
  } else {
    // Two classes on either side of a tilted line, with a clear gap (so a margin exists).
    const sep = (x: number, y: number) => 0.55 * x - 0.83 * y;
    blob(-0.42, 0.32, 0, 11, 0.2, (x, y) => sep(x, y) < -0.16);
    blob(0.42, -0.32, 1, 11, 0.2, (x, y) => sep(x, y) > 0.16);
    if (kind === 'overlap' || kind === 'outlier') pts.push({ x: 0.5, y: -0.08, c: 0, out: true });
    if (kind === 'overlap') pts.push({ x: -0.48, y: 0.12, c: 1, out: true });
    if (kind === 'clusters') blob(-0.5, -0.55, 1, 6, 0.1);
  }
  return pts;
}

/** Widest-margin straight line (ignoring outliers): normal (nx, ny), offset c, half-width m. */
export function maxMargin(pts: P[]): { nx: number; ny: number; c: number; m: number; support: P[] } {
  const use = pts.filter((p) => !p.out);
  let best = { nx: 1, ny: 0, c: 0, m: -Infinity };
  for (let a = 0; a < 360; a += 0.25) {
    const nx = Math.cos((a * Math.PI) / 180), ny = Math.sin((a * Math.PI) / 180);
    let maxA = -Infinity, minB = Infinity;
    for (const p of use) { const v = p.x * nx + p.y * ny; if (p.c === 0) maxA = Math.max(maxA, v); else minB = Math.min(minB, v); }
    const m = (minB - maxA) / 2;
    if (m > best.m) best = { nx, ny, c: (minB + maxA) / 2, m };
  }
  const support = use.filter((p) => Math.abs(Math.abs(p.x * best.nx + p.y * best.ny - best.c) - best.m) < 0.012);
  return { ...best, support };
}

/** A line n·p = c clipped to the square [-1, 1]². */
function clip(nx: number, ny: number, c: number): [number, number, number, number] | null {
  const hits: [number, number][] = [];
  for (const x of [-1, 1]) if (Math.abs(ny) > 1e-6) { const y = (c - nx * x) / ny; if (y >= -1 && y <= 1) hits.push([x, y]); }
  for (const y of [-1, 1]) if (Math.abs(nx) > 1e-6) { const x = (c - ny * y) / nx; if (x >= -1 && x <= 1) hits.push([x, y]); }
  if (hits.length < 2) return null;
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return [hits[0][0], hits[0][1], hits[hits.length - 1][0], hits[hits.length - 1][1]];
}

/** The part of the square between two parallel lines (the margin street), as a polygon. */
function band(nx: number, ny: number, lo: number, hi: number): [number, number][] {
  let poly: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const cut = (keep: (p: [number, number]) => number) => {
    const out: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], fa = keep(a), fb = keep(b);
      if (fa >= 0) out.push(a);
      if (fa * fb < 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    poly = out;
  };
  cut((p) => p[0] * nx + p[1] * ny - lo);
  cut((p) => hi - (p[0] * nx + p[1] * ny));
  return poly;
}

const KEYS: Record<string, string[]> = {
  points: ['point', 'data', 'dot', 'plot', 'email', 'sample', 'example'], lines: ['lines', 'many', 'different', 'several'], close: ['risky', 'close', 'hug', 'near'],
  line: ['line', 'boundary', 'separat', 'split', 'divid', 'hyperplane'], margin: ['margin', 'street', 'gap', 'widest', 'width'], support: ['support'],
  w: ['vector', 'perpendicular', 'direction', 'normal', 'tilt'], new: ['new', 'unseen', 'arriv', 'classify'], slack: ['slack', 'break', 'violat', 'outlier', 'mistake', 'penalt'],
  curve: ['curve', 'circle', 'ring', 'boundary'], lift: ['lift', 'dimension', 'height', 'rise', 'higher'],
};

export function scatter(b: Builder, d: ScatterSpec) {
  b.headline();
  const [top, bot] = b.band();
  const kind = (SCATTER_DATA as readonly string[]).includes(String(d.points)) ? String(d.points) : 'separable';
  const pts = scatterData(kind);
  const show = (d.show?.length ? d.show : ['points', 'line', 'margin', 'support']).filter((s) => (SCATTER_SHOW as readonly string[]).includes(s));
  if (!show.includes('points')) show.unshift('points');
  const S = Math.min((bot - top) * 0.9, b.cw * (b.portrait ? 0.86 : 0.6));
  const cx = 0, cy = (top + bot) / 2 + (bot - top) * 0.02;
  const X = (x: number) => cx + (x * S) / 2, Y = (y: number) => cy - (y * S) / 2;
  const U = b.U;
  const note = (k: string) => (d.notes ?? []).map((n) => /^([a-z]+)\s*:\s*(.+)$/i.exec(n)).find((m) => m && m[1].toLowerCase() === k)?.[2];
  // When each element appears: the first narration word about it, in order.
  const words = b.c.words.map((w) => w.text.toLowerCase().replace(/[^a-z0-9]/g, ''));
  let prev = 2;
  const at: Record<string, number> = {};
  show.forEach((s, i) => {
    // The data is the stage: it is there from the start (the story continues from the last scene).
    if (s === 'points') { at.points = 3; prev = 3; return; }
    const wi = words.findIndex((w, k) => (KEYS[s] ?? []).some((key) => w.startsWith(key)) && b.c.words[k].f0 >= prev);
    const t = wi >= 0 ? Math.max(prev + 8, b.at(b.c.words[wi].text, 0.2)) : Math.max(prev + 8, Math.round(b.c.dur * (0.1 + (0.6 * i) / Math.max(1, show.length - 1))));
    at[s] = Math.min(t, Math.round(b.c.dur * 0.8));
    prev = at[s];
  });
  // Plot frame and axes.
  const ax = b.line('sax', `M${f1(X(-1))},${f1(Y(1))} L${f1(X(-1))},${f1(Y(-1))} L${f1(X(1))},${f1(Y(-1))}`, { stroke: '{color.muted}', width: Math.max(3, Math.round(U * 0.0035)) });
  b.drawOn(ax, 2, 14);
  if (d.axes?.[0]) { const t = b.text('sxn', d.axes[0], X(1), Y(-1) - U * 0.022, U * 0.03, { weight: 600, color: '{color.muted}', align: 'right' }); b.fadeIn(t, 10); }
  if (d.axes?.[1]) { const t = b.text('syn', d.axes[1], X(-1) + U * 0.018, Y(1) + U * 0.012, U * 0.03, { weight: 600, color: '{color.muted}', align: 'left' }); b.fadeIn(t, 10); }
  // Legend.
  const names = d.labels?.length ? d.labels : ['Class A', 'Class B'];
  const COL = ['{color.accent3}', '{color.accent}'];
  const r = Math.round(U * 0.016);
  names.slice(0, 2).forEach((n, k) => {
    const lx = X(1) + U * (b.portrait ? -0.3 : 0.05), ly = Y(1) + U * 0.02 + k * U * 0.05;
    const sw = b.id(`slg${k}`);
    b.layers.push(k === 0 ? { id: sw, type: 'ellipse', anchor: 'center', props: { x: Math.round(lx), y: Math.round(ly), w: r * 2, h: r * 2, fill: COL[0] } } : { id: sw, type: 'rect', anchor: 'center', props: { x: Math.round(lx), y: Math.round(ly), w: Math.round(r * 1.7), h: Math.round(r * 1.7), rotation: 45, fill: COL[1] } });
    b.motion('enter.popIn', sw, at.points + k * 4);
    const t = b.text(`slt${k}`, n, lx + U * 0.028, ly, U * 0.03, { weight: 650, align: 'left', maxWidth: b.cw * 0.2 });
    b.fadeIn(t, at.points + 2 + k * 4);
  });
  // The points pop in, one class after the other.
  const mm = maxMargin(pts);
  // Ring (and xor) data has no straight separating line: straight-line elements are left out,
  // and support vectors / new points follow the circular boundary instead.
  const ringy = kind === 'ring' || kind === 'xor';
  if (ringy) for (const k of ['lines', 'close', 'line', 'margin', 'w']) delete at[k];
  const rad = (p: P) => Math.hypot(p.x, p.y);
  const rIn = Math.max(...pts.filter((p) => p.c === 0).map(rad)), rOut = Math.min(...pts.filter((p) => p.c === 1).map(rad)), rMid = (rIn + rOut) / 2;
  const supports = ringy ? [...pts.filter((p) => p.c === 0).sort((a, c) => rad(c) - rad(a)).slice(0, 3), ...pts.filter((p) => p.c === 1).sort((a, c) => rad(a) - rad(c)).slice(0, 3)] : mm.support;
  const ids: string[] = [];
  pts.forEach((p, i) => {
    const id = b.id(`sp${i}`);
    const t = at.points + (p.c ? 10 : 0) + (i % 11) * 1.4;
    if (p.c === 0) b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(X(p.x)), y: Math.round(Y(p.y)), w: r * 2, h: r * 2, fill: COL[0], stroke: '{color.ink}', strokeWidth: 2 } });
    else b.layers.push({ id, type: 'rect', anchor: 'center', props: { x: Math.round(X(p.x)), y: Math.round(Y(p.y)), w: Math.round(r * 1.7), h: Math.round(r * 1.7), rotation: 45, fill: COL[1], stroke: '{color.ink}', strokeWidth: 2 } });
    b.motion('enter.popIn', id, Math.round(t));
    ids.push(id);
  });
  const seg = (key: string, nx: number, ny: number, c: number, o: { stroke: string; width: number; dash?: number; opacity?: number }) => {
    const L = clip(nx, ny, c);
    return L ? b.line(key, `M${f1(X(L[0]))},${f1(Y(L[1]))} L${f1(X(L[2]))},${f1(Y(L[3]))}`, o) : null;
  };
  const thick = Math.max(4, Math.round(U * 0.006));
  const ang = Math.atan2(mm.ny, mm.nx);
  // Several lines that all separate the classes (none of them obviously best).
  if (at.lines !== undefined) {
    [-0.32, 0.28, 0.55].forEach((da, k) => {
      const nx = Math.cos(ang + da), ny = Math.sin(ang + da);
      const proj = pts.filter((p) => !p.out).map((p) => ({ v: p.x * nx + p.y * ny, c: p.c }));
      const maxA = Math.max(...proj.filter((q) => q.c === 0).map((q) => q.v)), minB = Math.min(...proj.filter((q) => q.c === 1).map((q) => q.v));
      if (!(minB > maxA)) return;
      const id = seg(`scl${k}`, nx, ny, maxA + (minB - maxA) * (0.3 + k * 0.2), { stroke: '{color.fg}', width: Math.max(3, thick - 2), opacity: 0.85 });
      if (!id) return;
      b.drawOn(id, at.lines + k * 9, 12);
      if (at.line !== undefined) b.track(id, 'opacity', [[at.line - 2, 0.85], [at.line + 8, 0.18]], 'linear');
    });
  }
  // A line that separates, but hugs one class: risky.
  if (at.close !== undefined) {
    const nx = Math.cos(ang + 0.18), ny = Math.sin(ang + 0.18);
    const maxA = Math.max(...pts.filter((p) => !p.out && p.c === 0).map((p) => p.x * nx + p.y * ny));
    const id = seg('sclose', nx, ny, maxA + 0.035, { stroke: '{color.accent}', width: thick, dash: 14 });
    if (id) { b.drawOn(id, at.close, 14); if (at.line !== undefined) b.track(id, 'opacity', [[at.line - 2, 1], [at.line + 8, 0.15]], 'linear'); }
    const t = b.text('sclt', note('close') ?? 'Too close!', X(0.35), Y(0.85), U * 0.032, { weight: 700, color: '{color.accent}' });
    b.fadeIn(t, at.close + 10);
  }
  // The margin street (behind the boundary): a band that opens, with dashed edges.
  if (at.margin !== undefined) {
    const poly = band(mm.nx, mm.ny, mm.c - mm.m, mm.c + mm.m);
    if (poly.length >= 3) {
      // Behind the points, so they stay readable on the street.
      const id = b.id('sband');
      const k = b.layers.findIndex((l) => l.id === ids[0]);
      b.layers.splice(k < 0 ? b.layers.length : k, 0, { id, type: 'path', anchor: 'center', props: { x: 0, y: 0, d: poly.map((p, i) => `${i ? 'L' : 'M'}${f1(X(p[0]))},${f1(Y(p[1]))}`).join(' ') + ' Z', fill: '{color.accent2}', opacity: 0 } });
      b.track(id, 'opacity', [[at.margin, 0], [at.margin + 14, 0.16]], '{motion.ease.enter}');
    }
    for (const [k, c] of [[0, mm.c - mm.m], [1, mm.c + mm.m]] as const) {
      const id = seg(`sme${k}`, mm.nx, mm.ny, c, { stroke: '{color.accent2}', width: Math.max(2, thick - 3), dash: 12 });
      if (id) b.drawOn(id, at.margin + 4, 16);
    }
    // A double arrow across the street, labelled.
    const L = clip(mm.nx, mm.ny, mm.c);
    if (L) {
      const mx = (L[0] + L[2]) / 2 + mm.nx * 0, my = (L[1] + L[3]) / 2;
      const ax0 = [mx - mm.nx * mm.m, my - mm.ny * mm.m], ax1 = [mx + mm.nx * mm.m, my + mm.ny * mm.m];
      const id = b.line('smw', `M${f1(X(ax0[0]))},${f1(Y(ax0[1]))} L${f1(X(ax1[0]))},${f1(Y(ax1[1]))}`, { stroke: '{color.fg}', width: 3 });
      b.drawOn(id, at.margin + 14, 10);
      // The label sits in the street itself, beside the arrow (never on top of a point).
      const lx = mx - mm.ny * 0.16, ly = my + mm.nx * 0.16;
      const t = b.text('smt', note('margin') ?? 'margin', X(lx), Y(ly), U * 0.034, { weight: 800, color: '{color.accent2}' });
      b.fadeIn(t, at.margin + 18);
    }
  }
  // The best boundary.
  if (at.line !== undefined) {
    const id = seg('sbest', mm.nx, mm.ny, mm.c, { stroke: '{color.accent2}', width: thick + 1 });
    if (id) b.drawOn(id, at.line, 18);
    const L = clip(mm.nx, mm.ny, mm.c);
    const lab = note('line');
    if (L && lab) { const t = b.text('sbt', lab, X(L[2]) - U * 0.02, Y(L[3]) + U * 0.04, U * 0.032, { weight: 700, color: '{color.accent2}', align: 'right' }); b.fadeIn(t, at.line + 14); }
  }
  // Support vectors: the points on the edges of the street, circled.
  if (at.support !== undefined) {
    supports.forEach((p, k) => {
      const id = b.id(`ssv${k}`);
      b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(X(p.x)), y: Math.round(Y(p.y)), w: r * 4.2, h: r * 4.2, fill: 'none', stroke: '{color.fg}', strokeWidth: 3 } });
      b.motion('enter.popIn', id, at.support + k * 5);
      b.motion('accent.pop', ids[pts.indexOf(p)], at.support + k * 5 + 2);
    });
    const p = supports[0];
    if (p) { const t = b.text('sst', note('support') ?? 'support vectors', X(p.x) + U * (p.x > 0 ? -0.03 : 0.03), Y(p.y) - U * 0.05, U * 0.032, { weight: 700, align: p.x > 0 ? 'right' : 'left' }); b.fadeIn(t, at.support + 6); }
  }
  // The normal vector w: perpendicular to the line.
  if (at.w !== undefined) {
    const L = clip(mm.nx, mm.ny, mm.c);
    if (L) {
      const mx = (L[0] + L[2]) / 2 * 0.6, my = (mm.c - mm.nx * mx) / (Math.abs(mm.ny) > 1e-6 ? mm.ny : 1);
      const len = 0.42, ex = mx + mm.nx * len, ey = my + mm.ny * len;
      b.arrow('swv', X(mx), Y(my), X(ex), Y(ey), at.w, { stroke: '{color.fg}', width: Math.max(4, thick - 1) });
      const t = b.text('swt', note('w') ?? 'w', X(ex) + U * 0.02, Y(ey) - U * 0.02, U * 0.045, { weight: 800, align: 'left' });
      b.fadeIn(t, at.w + 12);
    }
  }
  // A new point arrives with a question mark, then takes the colour of its side.
  if (at.new !== undefined) {
    const np = ringy ? { x: Math.cos(0.7) * rMid * 1.22, y: Math.sin(0.7) * rMid * 1.22 } : { x: mm.nx * (mm.c + mm.m * 1.7) - mm.ny * 0.25, y: mm.ny * (mm.c + mm.m * 1.7) + mm.nx * 0.25 };
    const side = ringy ? (rad(np as P) > rMid ? 1 : 0) : np.x * mm.nx + np.y * mm.ny > mm.c ? 1 : 0;
    const id = b.id('snew');
    b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(X(np.x)), y: Math.round(Y(np.y)), w: Math.round(r * 2.6), h: Math.round(r * 2.6), fill: '#ffffff', stroke: '{color.ink}', strokeWidth: 3 } });
    b.motion('enter.drop', id, at.new);
    // White while undecided, then the colour of the side it falls on.
    b.tracks[`${id}.fill`] = [{ f: at.new + 22, v: '#ffffff', ease: 'linear' }, { f: at.new + 30, v: COL[side] }];
    const q = b.text('snq', '?', X(np.x) + U * 0.03, Y(np.y) - U * 0.035, U * 0.05, { weight: 800 });
    b.fadeIn(q, at.new + 8);
    b.track(q, 'opacity', [[at.new + 24, 1], [at.new + 30, 0]], 'linear');
    const t = b.text('snt', note('new') ?? `→ ${names[side] ?? (side ? 'B' : 'A')}`, X(np.x) + U * 0.03, Y(np.y) + U * 0.045, U * 0.032, { weight: 700, align: 'left', maxWidth: b.cw * 0.3 });
    b.fadeIn(t, at.new + 30);
  }
  // Slack: the rule-breakers, ringed in red with their distance to the right edge.
  if (at.slack !== undefined) {
    pts.filter((p) => p.out).forEach((p, k) => {
      const id = b.id(`ssk${k}`);
      b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(X(p.x)), y: Math.round(Y(p.y)), w: r * 4.4, h: r * 4.4, fill: 'none', stroke: '#ff4d4d', strokeWidth: 4 } });
      b.motion('enter.popIn', id, at.slack + k * 6);
      const edge = p.c === 0 ? mm.c - mm.m : mm.c + mm.m;
      const v = p.x * mm.nx + p.y * mm.ny, dlt = edge - v;
      const qx = p.x + mm.nx * dlt, qy = p.y + mm.ny * dlt;
      const ln = b.line(`ssl${k}`, `M${f1(X(p.x))},${f1(Y(p.y))} L${f1(X(qx))},${f1(Y(qy))}`, { stroke: '#ff4d4d', width: 3, dash: 8 });
      b.drawOn(ln, at.slack + 8 + k * 6, 10);
      const t = b.text(`sst${k}`, note('slack') ?? 'ξ', (X(p.x) + X(qx)) / 2 + U * 0.02, (Y(p.y) + Y(qy)) / 2, U * 0.04, { weight: 800, color: '#ff4d4d', align: 'left' });
      b.fadeIn(t, at.slack + 12 + k * 6);
    });
  }
  // A curved boundary (ring data): the circle between the classes draws itself.
  if (at.curve !== undefined) {
    const inner = Math.max(...pts.filter((p) => p.c === 0).map((p) => Math.hypot(p.x, p.y)));
    const outer = Math.min(...pts.filter((p) => p.c === 1).map((p) => Math.hypot(p.x, p.y)));
    const rr = ((inner + outer) / 2) * (S / 2);
    const id = b.line('scurve', ellipseD(cx, cy, rr, rr, -90), { stroke: '{color.accent2}', width: thick + 1 });
    b.drawOn(id, at.curve, 24);
    const lab = note('curve');
    if (lab) { const t = b.text('scvt', lab, cx + rr * 0.75, cy - rr * 0.95, U * 0.032, { weight: 700, color: '{color.accent2}', align: 'left' }); b.fadeIn(t, at.curve + 16); }
  }
  // Lift: each point rises by its squared distance from the centre; then one flat cut separates them.
  if (at.lift !== undefined) {
    const maxR2 = Math.max(...pts.map((p) => p.x * p.x + p.y * p.y));
    const dur = Math.round(b.c.fps * 1.2);
    pts.forEach((p, i) => {
      const h = -0.9 + 1.75 * ((p.x * p.x + p.y * p.y) / maxR2);
      b.track(ids[i], 'y', [[at.lift + (i % 6), Y(p.y)], [at.lift + (i % 6) + dur, Y(h)]], '{motion.ease.move}');
    });
    const cutAt = at.lift + dur + 10;
    const inner = Math.max(...pts.filter((p) => p.c === 0).map((p) => p.x * p.x + p.y * p.y)), outer = Math.min(...pts.filter((p) => p.c === 1).map((p) => p.x * p.x + p.y * p.y));
    const hc = -0.9 + 1.75 * (((inner + outer) / 2) / maxR2);
    const id = b.line('scut', `M${f1(X(-1))},${f1(Y(hc))} L${f1(X(1))},${f1(Y(hc))}`, { stroke: '{color.accent2}', width: thick + 1 });
    b.drawOn(id, cutAt, 16);
    const t = b.text('slt2', note('lift') ?? 'height = x² + y²', X(-0.95), Y(0.92), U * 0.032, { weight: 700, align: 'left', color: '{color.muted}' });
    b.fadeIn(t, at.lift);
  }
}
