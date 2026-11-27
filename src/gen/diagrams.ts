// Informative diagrams: the explainer elements a scene needs beyond icons.
// Each is generated from a few typed parameters in the plan (so any brain can
// ask for one in a line of JSON) and choreographed here: things draw on, rotate,
// count, travel and get annotated in step with the narration.
import type { Layer } from '../schema/types.js';
import { Builder, f1 } from './recipes.js';
import { makeGraphic } from './graphics.js';
import { evalExpr } from './mathexpr.js';
import { layoutTex, type TexBox } from './tex.js';
import { tokenizeCode } from './code.js';
import { scatter } from './scatter.js';
import { screen } from './screen.js';

export const DIAGRAMS = ['orbit', 'angle', 'rays', 'wave', 'forces', 'annotate', 'body', 'meter', 'signal', 'chart', 'graph', 'equation', 'code', 'flow', 'timeline', 'counter', 'scatter'] as const;
export type DiagramType = typeof DIAGRAMS[number];

/** Flat, forgiving diagram spec (easy for small models to fill). */
export interface Diagram {
  type: DiagramType;
  title?: string;
  labels?: string[];
  values?: number[];
  unit?: string;
  degrees?: number;
  chart?: 'bar' | 'line' | 'pie';
  expr?: string;
  range?: number[];
  axes?: string[];
  tex?: string;
  code?: string;
  language?: string;
  output?: string;
  steps?: string[];
  links?: string[];
  notes?: string[];
  /** scatter: the data pattern and what is drawn over it, in order. */
  points?: string;
  show?: string[];
  /** screen: a screenshot (asset id once built), its pixel size, and the region to zoom to. */
  image?: string;
  size?: number[];
  focus?: number[];
}

export const DIAGRAM_INFO: Record<DiagramType, { use: string; example: string }> = {
  orbit: { use: 'something orbiting something (items: [orbiting body, centre body]); labels mark closest/farthest points; steps = named positions around the orbit; degrees = axial tilt drawn on the body', example: '{"type":"orbit","labels":["Closest: January","Farthest: July"],"degrees":23.5}' },
  angle: { use: 'a tilt or angle on an object (items: [object]): axis line rotates from vertical to `degrees`, arc + counting degree label', example: '{"type":"angle","degrees":23.5,"labels":["Spin axis","Vertical"]}' },
  rays: { use: 'light/energy hitting a surface straight vs at a slant, showing concentrated vs spread out (items: [source])', example: '{"type":"rays","degrees":30,"labels":["Direct: concentrated","Slanted: spread out"]}' },
  wave: { use: 'waves with different wavelengths (sound, light, radio); labels = names, values = relative wavelengths', example: '{"type":"wave","labels":["Blue light","Red light"],"values":[1,1.8]}' },
  forces: { use: 'force/vector arrows acting on an object (items: [object]); steps = "direction: label" with up/down/left/right or degrees; values = relative sizes', example: '{"type":"forces","steps":["up: Lift","down: Weight","right: Thrust","left: Drag"]}' },
  annotate: { use: 'label the parts of one thing with callout lines (items: [object]); notes = "position: label" with top/bottom/left/right/top-left/...', example: '{"type":"annotate","notes":["top: Spike protein","left: Membrane","right: Genetic code"]}' },
  body: { use: 'a human body with regions highlighted and labelled (symptoms, where something happens, anatomy); notes = "region: label" with regions like head, neck, shoulders, chest, stomach, lower back, hips, arms, hands, knees, legs, feet, muscles, joints, nerves', example: '{"type":"body","notes":["neck: Stiffness","shoulders: Tender points","lower back: Aching","knees: Sore joints"]}' },
  meter: { use: 'a gauge/scale whose needle swings to a value: pain level, risk, speed, satisfaction; values = [value] or [a, b] to compare, labels = names, range = [min, max] (default 0-10), unit', example: '{"type":"meter","values":[3,7],"labels":["Typical pain","With fibromyalgia"],"range":[0,10]}' },
  signal: { use: 'a pathway where pulses travel stage to stage (nerve signals, data packets, supply chains, messages); steps = stages in order, values = amplification at each stage (1 = unchanged, 2 = doubled, 0.5 = halved)', example: '{"type":"signal","steps":["Skin","Nerves","Spinal cord","Brain"],"values":[1,1.5,2,2.5]}' },
  scatter: { use: 'two classes of data points on a plane and how a model separates them: classification, SVM (lines, margin, support vectors, kernels), logistic regression, k-NN, clustering, decision boundaries. points = separable | outlier | overlap | ring | xor | clusters (the same points appear in every scene, so build the story up scene by scene); show = what appears, in order: points, lines (several possible lines), close (a risky line hugging one class), line (the best boundary), margin (the street between classes), support (the support vectors circled), w (the normal vector), new (a new point being classified), slack (points that break the rule), curve (a curved boundary for ring data), lift (lift points into a new dimension, then a flat cut); labels = [class A, class B]; axes = [x name, y name]; notes = "element: label"', example: '{"type":"scatter","points":"separable","show":["points","line","margin","support"],"labels":["Not spam","Spam"],"axes":["Links","Exclamation marks"],"notes":["margin: The street"]}' },
  chart: { use: 'data: bar (compare amounts), line (change over time) or pie (shares); labels = categories, values = numbers, unit, axes = [x name, y name]', example: '{"type":"chart","chart":"bar","labels":["1990","2000","2010","2020"],"values":[12,25,48,90],"unit":"%"}' },
  graph: { use: 'plot a function y = f(x) on axes (expr in x: + - * / ^ sqrt sin cos exp log), range = [xmin, xmax], axes = [x name, y name], notes = "x=3: label" markers', example: '{"type":"graph","expr":"1000*1.07^x","range":[0,30],"axes":["Years","Balance ($)"],"notes":["x=10: doubles"]}' },
  equation: { use: 'a formula, written in simple TeX (^ _ \\frac{}{} \\sqrt{} \\cdot \\times greek); steps = successive forms; notes = "symbol: meaning"', example: '{"type":"equation","tex":"E = mc^2","notes":["E: energy","m: mass","c: speed of light"]}' },
  code: { use: 'a code snippet (code with \\n line breaks, language); notes = "line: what it does" highlights lines in order; output = what it prints', example: '{"type":"code","language":"python","code":"total = 0\\nfor n in [1, 2, 3]:\\n    total += n\\nprint(total)","notes":["2: loop over each number","3: add it to the total"],"output":"6"}' },
  flow: { use: 'a flowchart / algorithm / pipeline: steps = node labels (start a label with "?" for a yes/no decision), links = "1>2", "2>3 yes", "2>4 no" (1-based); omit links for a simple chain', example: '{"type":"flow","steps":["Start","? Is n even?","Divide by 2","Multiply by 3, add 1"],"links":["1>2","2>3 yes","2>4 no","3>2","4>2"]}' },
  timeline: { use: 'events in time order; steps = "when: what"', example: '{"type":"timeline","steps":["1796: First vaccine","1885: Rabies vaccine","1955: Polio vaccine","2020: mRNA vaccines"]}' },
  counter: { use: 'a single striking number that counts up; values = [number], unit = text after it, labels = [what it measures]', example: '{"type":"counter","values":[37],"unit":" trillion","labels":["cells in your body"]}' },
};

const NL = String.fromCharCode(10);
const COLORS = ['{color.accent3}', '{color.accent2}', '{color.accent}', '{color.accent4}', '{color.accent5}'];
const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => [cx + Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r];

/** Circular arc as cubic segments (angles in degrees, 0 = right, clockwise in screen space). */
export function arcD(cx: number, cy: number, r: number, a0: number, a1: number, move = true): string {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 90));
  const step = (a1 - a0) / n;
  let d = '';
  for (let i = 0; i < n; i++) {
    const s = ((a0 + i * step) * Math.PI) / 180, e = ((a0 + (i + 1) * step) * Math.PI) / 180;
    const k = (4 / 3) * Math.tan((e - s) / 4);
    const [x0, y0] = [cx + Math.cos(s) * r, cy + Math.sin(s) * r], [x1, y1] = [cx + Math.cos(e) * r, cy + Math.sin(e) * r];
    if (i === 0) d += `${move ? 'M' : 'L'}${f1(x0)},${f1(y0)}`;
    d += ` C${f1(x0 - Math.sin(s) * r * k)},${f1(y0 + Math.cos(s) * r * k)} ${f1(x1 + Math.sin(e) * r * k)},${f1(y1 - Math.cos(e) * r * k)} ${f1(x1)},${f1(y1)}`;
  }
  return d;
}
/** Ellipse path starting at angle `start` (degrees), as cubic segments. */
export function ellipseD(cx: number, cy: number, rx: number, ry: number, start = 0): string {
  let d = '';
  const k = 0.5523;
  for (let i = 0; i < 4; i++) {
    const a = ((start + i * 90) * Math.PI) / 180, b = ((start + (i + 1) * 90) * Math.PI) / 180;
    const p0 = [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry], p1 = [cx + Math.cos(b) * rx, cy + Math.sin(b) * ry];
    const t0 = [-Math.sin(a) * rx * k, Math.cos(a) * ry * k], t1 = [-Math.sin(b) * rx * k, Math.cos(b) * ry * k];
    if (i === 0) d += `M${f1(p0[0])},${f1(p0[1])}`;
    d += ` C${f1(p0[0] + t0[0])},${f1(p0[1] + t0[1])} ${f1(p1[0] - t1[0])},${f1(p1[1] - t1[1])} ${f1(p1[0])},${f1(p1[1])}`;
  }
  return d;
}

/** Spread n beats over [a, b] of the scene, synced to the narration words in `words` when spoken. */
function beats(b: Builder, n: number, words: (string | undefined)[], a = 0.15, z = 0.7): number[] {
  const out: number[] = [];
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.max(prev + 6, b.at(words[i], a + ((z - a) * i) / Math.max(1, n - 1)));
    out.push(t); prev = t;
  }
  return out;
}
const firstWord = (s?: string) => s?.replace(/^[^:]*:\s*/, '').split(/\s+/)[0];

// ---- orbit -------------------------------------------------------------------------------
function orbit(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2 + (bot - top) * 0.02;
  const rx = Math.min(b.cw * 0.36, (bot - top) * 0.95);
  // Named positions carry labels above/below the orbit: keep them inside the band.
  const ry = Math.min(rx * 0.42, d.steps?.length ? ((bot - top) / 2 - b.U * 0.07) / 1.62 : (bot - top) * 0.36);
  const nearFar = (d.labels?.length ?? 0) >= 2 && !d.steps?.length;
  const focus = nearFar ? rx * 0.22 : 0;
  // Orbit line.
  const path = ellipseD(0, cy, rx, ry, 180);
  const o = b.line('orb', path, { stroke: '{color.muted}', width: Math.max(2, Math.round(b.U * 0.003)), opacity: 0.8 });
  b.drawOn(o, 4, Math.round(b.c.fps * 1.2));
  // Centre body (item 1) at the focus.
  const sunSize = ry * 0.95;
  const sun = b.graphic(1, -focus, cy, sunSize, 'ctr');
  const sl = b.layers.find((l) => l.id === sun)!;
  sl.effects = { glow: { color: '{color.accent2}', blur: 60, opacity: 0.55, passes: 2 } };
  b.motion('enter.land', sun, 2, { fromScale: 0.5 });
  const bodySize = Math.max(b.U * 0.07, ry * 0.42);
  const tilt = (layer: string) => {
    if (d.degrees === undefined) return;
    const g = b.layers.find((l) => l.id === layer)!;
    const L = bodySize * 1.5;
    g.children!.push({ id: `${layer}_ax`, type: 'rect', props: { x: 0, y: 0, w: 5 * (200 / bodySize), h: L * (200 / bodySize), radius: 2, fill: '{color.fg}', rotation: d.degrees } } as Layer);
  };
  if (d.steps?.length) {
    // Named positions around the orbit (e.g. the four seasons), each with the same fixed tilt.
    const n = Math.min(4, d.steps.length);
    // First position on the left: a tilt leaning right then points the north pole at the centre body (e.g. June).
    const angs = [180, 90, 0, 270].slice(0, n);
    const ts = beats(b, n, d.steps.map(firstWord), 0.2, 0.7);
    angs.forEach((ang, i) => {
      const [x, y] = [Math.cos((ang * Math.PI) / 180) * rx, cy + Math.sin((ang * Math.PI) / 180) * ry];
      const e = b.graphic(0, x, y, bodySize, `pos${i}`);
      tilt(e);
      b.motion('enter.land', e, ts[i]);
      const lab = b.text(`pl${i}`, d.steps![i].replace(/\s*:\s*/, ': '), x, y + (ang === 270 ? -bodySize * 0.95 : bodySize * 0.95), b.U * 0.032, { weight: 650, maxWidth: b.cw * 0.28 });
      b.motion('enter.perWord', lab, ts[i] + 4);
    });
  } else {
    // One body travelling the orbit.
    const e = b.graphic(0, -rx, cy, bodySize, 'body');
    tilt(e);
    b.motion('enter.land', e, 10);
    const startU = 0;
    b.motion('move.along', e, 14, { path: ellipseD(0, cy, rx, ry, 180), dur: Math.max(b.c.fps * 3, Math.round(b.c.dur * 0.82) - 14), laps: 1, from: startU, ease: 'linear' });
  }
  if (nearFar) {
    // Closest / farthest: distance lines from the centre body with labels.
    const near: [number, number] = [-rx, cy], far: [number, number] = [rx, cy];
    const [t1, t2] = beats(b, 2, [firstWord(d.labels![0]), firstWord(d.labels![1])], 0.3, 0.6);
    for (const [i, [px, py], t] of [[0, near, t1], [1, far, t2]] as const) {
      const sx = -focus + (px < -focus ? -sunSize * 0.5 : sunSize * 0.5);
      const dl = b.line(`dl${i}`, `M${f1(sx)},${f1(cy)} L${f1(px + (px < 0 ? bodySize * 0.5 : -bodySize * 0.5))},${f1(py)}`, { stroke: i === 0 ? '{color.accent3}' : '{color.accent}', width: Math.max(3, Math.round(b.U * 0.004)), dash: 10 });
      b.fadeIn(dl, t, 10);
      const lab = b.text(`dt${i}`, d.labels![i], (sx + px) / 2, cy - b.U * 0.045, b.U * 0.034, { weight: 650, color: i === 0 ? '{color.accent3}' : '{color.accent}', maxWidth: b.cw * 0.3 });
      b.motion('enter.perWord', lab, t + 4);
    }
  }
}

// ---- angle / tilt --------------------------------------------------------------------------
function angle(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = Math.min((bot - top) * 0.46, b.cw * 0.34);
  const deg = Math.max(-80, Math.min(80, d.degrees ?? 23.5));
  const L = Math.min(size * 0.82, (bot - top) * 0.5 - b.U * 0.05);
  const t0 = b.at(firstWord(d.labels?.[1]), 0.12);
  const tRot = Math.max(t0 + 20, b.at(String(Math.round(Math.abs(deg))), 0.42) - 6);
  const rotDur = Math.round(b.c.fps * 1.3);
  // Orbit plane (horizontal) and the vertical reference.
  const plane = b.line('pl', `M${f1(-size * 0.95)},${f1(cy)} L${f1(size * 0.95)},${f1(cy)}`, { stroke: '{color.muted}', width: 2, opacity: 0.6 });
  b.drawOn(plane, 4, 16);
  const ref = b.line('ref', `M0,${f1(cy - L)} L0,${f1(cy + L)}`, { stroke: '{color.muted}', width: Math.max(3, Math.round(b.U * 0.004)), dash: 12 });
  b.fadeIn(ref, t0, 10);
  const refLab = d.labels?.[1] ?? 'Vertical';
  const rl = b.text('rlb', refLab, 0, cy - L - b.U * 0.035, b.U * 0.032, { weight: 600, color: '{color.muted}' });
  b.motion('enter.perWord', rl, t0 + 4);
  // The object, which tilts with its axis.
  const g = b.graphic(0, 0, cy, size, 'obj');
  b.motion('enter.land', g, 2, { fromScale: 0.6 });
  b.track(g, 'rotation', [[tRot, 0], [tRot + rotDur, deg]]);
  // Axis line through the object (rotates around the centre).
  const ax = b.id('axis');
  b.layers.push({ id: ax, type: 'group', anchor: 'center', props: { x: 0, y: Math.round(cy), rotation: 0 }, children: [
    { id: `${ax}_l`, type: 'rect', props: { x: 0, y: 0, w: Math.max(5, Math.round(b.U * 0.006)), h: Math.round(L * 2), radius: 3, fill: '{color.accent2}' } },
    { id: `${ax}_n`, type: 'path', props: { x: 0, y: Math.round(-L - 14), d: 'M0,-16 L12,6 L-12,6 Z', fill: '{color.accent2}' } },
  ] } as Layer);
  b.fadeIn(ax, t0 + 8, 10);
  b.track(ax, 'rotation', [[tRot, 0], [tRot + rotDur, deg]]);
  const al = b.text('alb', d.labels?.[0] ?? 'Axis', 0, 0, b.U * 0.034, { weight: 650, color: '{color.accent2}' });
  const [lx, ly] = polar(0, cy, L + b.U * 0.07, -90 + deg);
  Object.assign(b.layers.find((l) => l.id === al)!.props, { x: Math.round(lx + (deg >= 0 ? b.U * 0.06 : -b.U * 0.06)), y: Math.round(ly) });
  b.fadeIn(al, tRot + rotDur, 10);
  // Arc from vertical to the axis, drawn as it rotates, with a counting degree label.
  const r = L * 0.62;
  const arc = b.line('arc', arcD(0, cy, r, -90, -90 + deg), { stroke: '{color.accent}', width: Math.max(4, Math.round(b.U * 0.005)) });
  b.drawOn(arc, tRot, rotDur);
  // Degree label beside the arc, clear of both lines.
  const [mx, my] = polar(0, cy, r, -90 + deg / 2);
  const dec = Math.abs(deg % 1) > 0.01 ? 1 : 0;
  const side = deg >= 0 ? 1 : -1;
  b.counter('deg', 0, Math.abs(deg), '[n]°', mx + side * b.U * 0.13, my - b.U * 0.02, b.U * 0.06, tRot, { color: '{color.fg}', decimals: dec, dur: rotDur });
}

// ---- rays: direct vs slanted --------------------------------------------------------------------
function rays(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const slant = Math.max(12, Math.min(70, d.degrees ?? 30));
  const panels = b.portrait ? [[0, top + (bot - top) * 0.24], [0, top + (bot - top) * 0.72]] : [[-b.cw * 0.24, (top + bot) / 2], [b.cw * 0.24, (top + bot) / 2]];
  const pw = b.portrait ? b.cw * 0.8 : b.cw * 0.42, ph = b.portrait ? (bot - top) * 0.44 : (bot - top) * 0.8;
  const labels = d.labels?.length ? d.labels : ['Direct: concentrated', 'Slanted: spread out'];
  const ts = beats(b, 2, [firstWord(labels[0]), firstWord(labels[1])], 0.15, 0.5);
  panels.forEach(([px, py], i) => {
    const ang = i === 0 ? 90 : slant;
    const groundY = py + ph * 0.3;
    const gw = pw * 0.86;
    const ground = b.id(`gr${i}`);
    b.layers.push({ id: ground, type: 'rect', anchor: 'center', props: { x: Math.round(px), y: Math.round(groundY + ph * 0.06), w: Math.round(gw), h: Math.round(ph * 0.12), radius: 8, fill: '{color.accent5}', opacity: 0.85 } });
    b.motion('enter.slide', ground, ts[i] - 8, { from: 'down', distance: 30 });
    // Beam: three parallel rays, same width of light.
    const beam = pw * 0.22;
    const dx = Math.cos((ang * Math.PI) / 180), dy = Math.sin((ang * Math.PI) / 180);
    const len = ph * 0.62;
    const hitW = beam / Math.sin((ang * Math.PI) / 180);
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * (hitW / 2.2);
      const hx = px + off, hy = groundY;
      b.arrow(`ry${i}_${k}`, hx - dx * len * (ang === 90 ? 0 : 1), hy - dy * len, hx, hy - 4, ts[i] + k * 4, { stroke: '{color.accent2}', width: Math.max(4, Math.round(b.U * 0.005)) });
    }
    // Lit patch: same light over a bigger area = dimmer.
    const patch = b.id(`pt${i}`);
    const pwid = Math.min(gw * 0.95, hitW * 1.15);
    b.layers.push({ id: patch, type: 'rect', anchor: 'center', props: { x: Math.round(px), y: Math.round(groundY + ph * 0.01), w: Math.round(pwid), h: Math.round(ph * 0.05), radius: 6, fill: '{color.accent2}', opacity: 0 }, effects: { glow: { color: '{color.accent2}', blur: 30, opacity: 0.6, passes: 1 } } });
    b.track(patch, 'opacity', [[ts[i] + 18, 0], [ts[i] + 30, i === 0 ? 0.95 : Math.max(0.35, Math.sin((slant * Math.PI) / 180))]], 'linear');
    const src = b.graphic(0, px - dx * len * (ang === 90 ? 0 : 1.05), groundY - dy * len - b.U * 0.07, b.U * 0.1, `src${i}`);
    b.motion('enter.land', src, ts[i] - 6);
    const lab = b.text(`lb${i}`, labels[i] ?? '', px, groundY + ph * (b.portrait ? 0.17 : 0.22), b.U * 0.036, { weight: 650, maxWidth: pw * 0.95 });
    b.motion('enter.perWord', lab, ts[i] + 22);
  });
}

// ---- wave -------------------------------------------------------------------------------------
const NAMED: Record<string, string> = { red: '#ff5a6e', orange: '#ff9f43', yellow: '#ffd23f', green: '#7ddc5b', blue: '#4fb3ff', violet: '#9d7bff', purple: '#9d7bff', radio: '{color.accent4}', sound: '{color.accent3}' };
function wave(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const n = Math.max(1, Math.min(3, d.labels?.length ?? d.values?.length ?? 1));
  const vals = Array.from({ length: n }, (_, i) => d.values?.[i] ?? 1 + i * 0.8);
  const vmax = Math.max(...vals);
  const W = b.cw * (b.portrait ? 0.86 : 0.62), x0 = -W / 2 + (b.portrait ? 0 : b.cw * 0.08);
  const rowH = Math.min((bot - top) / n, b.U * 0.28);
  const ts = beats(b, n, (d.labels ?? []).map(firstWord), 0.1, 0.5);
  for (let i = 0; i < n; i++) {
    const cy = (top + bot) / 2 + (i - (n - 1) / 2) * rowH;
    const lambda = (W / 3.2) * (vals[i] / vmax) * (vmax > 1.5 ? 1 : 1.4);
    const amp = rowH * 0.24;
    const lab = d.labels?.[i] ?? '';
    const color = Object.entries(NAMED).find(([k]) => lab.toLowerCase().includes(k))?.[1] ?? COLORS[i % COLORS.length];
    // Clip window so the wave can flow sideways forever.
    const gid = b.id(`wv${i}`);
    let pd = '';
    const steps = 160, extra = lambda * 2;
    for (let s = 0; s <= steps; s++) { const x = x0 - extra + ((W + extra) * s) / steps; const y = cy + Math.sin(((x - x0) / lambda) * Math.PI * 2) * amp; pd += `${s ? 'L' : 'M'}${f1(x)},${f1(y)}`; }
    b.layers.push({ id: gid, type: 'group', anchor: 'center', clip: true, props: { x: 0, y: 0 }, children: [
      { id: `${gid}_m`, type: 'rect', props: { x: Math.round(x0 + W / 2), y: Math.round(cy), w: Math.round(W), h: Math.round(amp * 3), fill: '#000' } },
      { id: `${gid}_w`, type: 'path', props: { x: 0, y: 0, d: pd, fill: 'none', stroke: color, strokeWidth: Math.max(5, Math.round(b.U * 0.007)), lineCap: 'round', trim: 0 } },
    ] } as Layer);
    b.track(`${gid}_w`, 'trim', [[ts[i], 0], [ts[i] + 24, 1]]);
    b.motion('ambient.push', `${gid}_w`, ts[i] + 24, { zoomTo: 1, dx: Math.round(lambda * 2) });
    // Labels sit left of the wave, or above it on narrow (vertical) frames.
    if (lab) { const l = b.portrait ? b.text(`wl${i}`, lab, x0, cy - amp - b.U * 0.05, b.U * 0.036, { weight: 650, color, align: 'left', maxWidth: W }) : b.text(`wl${i}`, lab, x0 - b.U * 0.02, cy, b.U * 0.036, { weight: 650, color, align: 'right', maxWidth: b.cw * 0.22 }); b.motion('enter.perWord', l, ts[i]); }
    if (i === 0) {
      // Wavelength bracket between two crests.
      const c1 = x0 + lambda * 0.25, c2 = c1 + lambda, by = cy - amp - b.U * 0.03;
      const br = b.line('br', `M${f1(c1)},${f1(by + 10)} L${f1(c1)},${f1(by)} L${f1(c2)},${f1(by)} L${f1(c2)},${f1(by + 10)}`, { stroke: '{color.fg}', width: 3 });
      b.drawOn(br, ts[0] + 28, 14);
      const t = b.text('lam', 'λ  wavelength', (c1 + c2) / 2, by - b.U * 0.03, b.U * 0.03, { weight: 600 });
      b.fadeIn(t, ts[0] + 36);
    }
  }
}

// ---- forces ---------------------------------------------------------------------------------
const DIRS: Record<string, number> = { up: -90, down: 90, left: 180, right: 0, 'up-right': -45, 'up-left': -135, 'down-right': 45, 'down-left': 135 };
function forces(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = Math.min((bot - top) * 0.3, b.cw * 0.22);
  const g = b.graphic(0, 0, cy, size, 'obj');
  b.motion('enter.land', g, 4, { fromScale: 0.5 });
  // Longest arrow that still leaves room for its label inside the band.
  const room = (dir: number) => {
    const dy = Math.sin((dir * Math.PI) / 180), dx = Math.cos((dir * Math.PI) / 180);
    const vy = Math.abs(dy) > 0.01 ? ((dy < 0 ? cy - top : bot - cy) - b.U * 0.09) / Math.abs(dy) : Infinity;
    const vx = Math.abs(dx) > 0.01 ? (b.cw / 2 - b.U * 0.2) / Math.abs(dx) : Infinity;
    return Math.max(size * 0.3, Math.min(vx, vy) - size * 0.52);
  };
  const fs = (d.steps ?? []).slice(0, 6).map((s, i) => {
    const m = /^\s*([\w-]+|-?\d+)\s*:\s*(.+)$/.exec(s);
    const dir = m ? (DIRS[m[1].toLowerCase()] ?? (isFinite(Number(m[1])) ? Number(m[1]) : 0)) : [-90, 90, 0, 180][i % 4];
    return { dir, label: m ? m[2] : s, mag: d.values?.[i] ?? 1 };
  });
  const maxMag = Math.max(1, ...fs.map((f) => f.mag));
  const ts = beats(b, fs.length, fs.map((f) => f.label.split(/\s+/)[0]), 0.15, 0.7);
  fs.forEach((f, i) => {
    const len = Math.min(room(f.dir), size * (0.55 + 0.55 * (f.mag / maxMag)));
    const [sx, sy] = polar(0, cy, size * 0.52, f.dir), [ex, ey] = polar(0, cy, size * 0.52 + len, f.dir);
    const col = COLORS[i % COLORS.length];
    b.arrow(`f${i}`, sx, sy, ex, ey, ts[i], { stroke: col, width: Math.max(6, Math.round(b.U * 0.008)), dur: 12 });
    const [lx, ly] = polar(0, cy, size * 0.52 + len + b.U * 0.055, f.dir);
    const l = b.text(`fl${i}`, f.label, lx, ly, b.U * 0.036, { weight: 700, color: col, maxWidth: b.cw * 0.25 });
    b.motion('enter.perWord', l, ts[i] + 10);
  });
}

// ---- annotate (callouts) ----------------------------------------------------------------------
const SPOTS: Record<string, [number, number]> = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0], 'top-left': [-0.75, -0.75], 'top-right': [0.75, -0.75], 'bottom-left': [-0.75, 0.75], 'bottom-right': [0.75, 0.75] };
function annotate(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = Math.min((bot - top) * 0.62, b.cw * (b.portrait ? 0.34 : 0.4));
  const g = b.graphic(0, 0, cy, size, 'obj');
  b.motion('enter.land', g, 4, { fromScale: 0.5 });
  const order = ['top-right', 'bottom-left', 'top-left', 'bottom-right', 'right', 'left', 'top', 'bottom'];
  const notes = (d.notes ?? []).slice(0, 6).map((s, i) => {
    const m = /^\s*([a-z-]+)\s*:\s*(.+)$/i.exec(s);
    const spot = m && SPOTS[m[1].toLowerCase()] ? m[1].toLowerCase() : order[i % order.length];
    return { spot, label: m && SPOTS[m[1].toLowerCase()] ? m[2] : s.replace(/^[^:]*:\s*/, '') };
  });
  const ts = beats(b, notes.length, notes.map((n) => n.label.split(/\s+/)[0]), 0.2, 0.72);
  if (b.portrait) return annotateTall(b, g, cy, top, bot, notes, ts);
  notes.forEach((n, i) => {
    const [ux, uy] = SPOTS[n.spot];
    const ax = ux * size * 0.38, ay = cy + uy * size * 0.38;
    const side = ux === 0 ? (i % 2 ? 1 : -1) : Math.sign(ux);
    const ex = side * (size * 0.5 + b.U * (b.portrait ? 0.06 : 0.12)), ey = cy + (uy === 0 ? (i % 2 ? 1 : -1) * size * 0.1 : uy * size * 0.48);
    const dot = b.id(`ad${i}`);
    b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(ax), y: Math.round(ay), w: Math.round(b.U * 0.016), h: Math.round(b.U * 0.016), fill: '{color.fg}', stroke: '{color.ink}', strokeWidth: 3 } });
    b.motion('enter.land', dot, ts[i]);
    const ln = b.line(`al${i}`, `M${f1(ax)},${f1(ay)} L${f1(ex - side * b.U * 0.04)},${f1(ey)} L${f1(ex)},${f1(ey)}`, { stroke: '{color.fg}', width: 3 });
    b.drawOn(ln, ts[i] + 3, 12);
    const l = b.text(`at${i}`, n.label, ex + side * b.U * 0.012, ey, b.U * (b.portrait ? 0.032 : 0.036), { weight: 650, align: side > 0 ? 'left' : 'right', maxWidth: Math.max(b.U * 0.16, Math.min(b.cw * 0.26, b.cw / 2 - Math.abs(ex) - b.U * 0.03)) });
    b.motion('enter.perWord', l, ts[i] + 12);
  });
}

/** Vertical frames: a big illustration, labels in a row above and a row below
 *  (the sides are too narrow for text), each joined to its spot by an elbow leader. */
function annotateTall(b: Builder, g: string, cy: number, top: number, bot: number, notes: { spot: string; label: string }[], ts: number[]) {
  const size = Math.min((bot - top) * 0.46, b.cw * 0.62);
  const gl = b.layers.find((l) => l.id === g);
  if (gl) gl.props.scale = +(size / 200).toFixed(3);
  const fs = b.U * 0.036;
  const rows: Record<'up' | 'down', { n: typeof notes[number]; i: number; ax: number; ay: number }[]> = { up: [], down: [] };
  notes.forEach((n, i) => {
    const [ux, uy] = SPOTS[n.spot];
    const ax = ux * size * 0.36, ay = cy + uy * size * 0.36;
    rows[uy < 0 || (uy === 0 && rows.up.length <= rows.down.length) ? 'up' : 'down'].push({ n, i, ax, ay });
  });
  (['up', 'down'] as const).forEach((dir) => {
    const row = rows[dir].sort((p, q) => p.ax - q.ax);
    const k = row.length, colW = b.cw / Math.max(1, k);
    const sgn = dir === 'up' ? -1 : 1;
    const ly = cy + sgn * (size * 0.5 + b.U * 0.1);
    row.forEach(({ n, i, ax, ay }, j) => {
      const lx = -b.cw / 2 + colW * (j + 0.5);
      const dot = b.id(`ad${i}`);
      b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(ax), y: Math.round(ay), w: Math.round(b.U * 0.018), h: Math.round(b.U * 0.018), fill: '{color.fg}', stroke: '{color.ink}', strokeWidth: 3 } });
      b.motion('enter.land', dot, ts[i]);
      const ey = ly - sgn * b.U * 0.035, my = (cy + sgn * size * 0.5 + ey) / 2;
      // Side spots step out past the artwork first, so leaders never cross it.
      const sx = Math.abs(ay - cy) < 1 && ax !== 0 ? Math.sign(ax) * size * 0.56 : ax;
      const ln = b.line(`al${i}`, `M${f1(ax)},${f1(ay)} L${f1(sx)},${f1(ay)} L${f1(sx)},${f1(my)} L${f1(lx)},${f1(my)} L${f1(lx)},${f1(ey)}`, { stroke: '{color.fg}', width: 3 });
      b.drawOn(ln, ts[i] + 3, 12);
      const l = b.text(`at${i}`, n.label, lx, ly + sgn * fs * 0.3, fs, { weight: 650, maxWidth: colW * 0.9 });
      b.motion('enter.perWord', l, ts[i] + 12);
    });
  });
}

// ---- chart ------------------------------------------------------------------------------------
function niceMax(v: number) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, v)))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p; return 10 * p; }
const fmtNum = (v: number) => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) < 10 ? 1 : 0));
function axes(b: Builder, x0: number, y0: number, W: number, H: number, ymax: number, at: number, o: { unit?: string; xName?: string; yName?: string; ticks?: number }) {
  const ax = b.line('ax', `M${f1(x0)},${f1(y0 - H)} L${f1(x0)},${f1(y0)} L${f1(x0 + W)},${f1(y0)}`, { stroke: '{color.muted}', width: Math.max(3, Math.round(b.U * 0.0035)) });
  b.drawOn(ax, at, 16);
  const n = o.ticks ?? 4;
  for (let i = 1; i <= n; i++) {
    const y = y0 - (H * i) / n;
    const g = b.line(`gd${i}`, `M${f1(x0)},${f1(y)} L${f1(x0 + W)},${f1(y)}`, { stroke: '{color.muted}', width: 1, opacity: 0.25 });
    b.fadeIn(g, at + 8 + i * 2);
    const t = b.text(`tk${i}`, `${fmtNum((ymax * i) / n)}${o.unit && o.unit.length <= 2 ? o.unit : ''}`, x0 - b.U * 0.015, y, b.U * 0.026, { weight: 500, color: '{color.muted}', align: 'right' });
    b.fadeIn(t, at + 10 + i * 2);
  }
  if (o.yName) { const t = b.text('yn', o.yName, x0, y0 - H - b.U * 0.04, b.U * 0.03, { weight: 600, color: '{color.muted}', align: 'left' }); b.fadeIn(t, at + 12); }
  if (o.xName) { const t = b.text('xn', o.xName, x0 + W, y0 + b.U * 0.075, b.U * 0.03, { weight: 600, color: '{color.muted}', align: 'right' }); b.fadeIn(t, at + 12); }
}
function chart(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const vals = (d.values ?? []).slice(0, 10).map(Number).filter((v) => isFinite(v));
  if (!vals.length) vals.push(1, 2, 3);
  const labels = (d.labels ?? []).slice(0, vals.length);
  const kind = d.chart ?? (labels.every((l) => /^\d{3,4}$/.test(l)) && vals.length > 3 ? 'line' : 'bar');
  const unit = d.unit ?? '';
  const t0 = 6;
  if (kind === 'pie') {
    const total = vals.reduce((a, v) => a + Math.max(0, v), 0) || 1;
    const cy = (top + bot) / 2, R = Math.min((bot - top) * 0.36, b.cw * 0.22), cx = b.portrait ? 0 : -b.cw * 0.14;
    let a0 = -90;
    const ts = beats(b, vals.length, labels.map((l) => l.split(/\s+/)[0]), 0.12, 0.6);
    vals.forEach((v, i) => {
      const sweep = (Math.max(0, v) / total) * 360;
      const col = COLORS[i % COLORS.length];
      const seg = b.line(`pie${i}`, arcD(cx, cy, R, a0 + 1, a0 + sweep - 1), { stroke: col, width: Math.round(R * 0.55), cap: 'butt' });
      b.drawOn(seg, ts[i], 16);
      const lx = b.portrait ? -b.cw * 0.3 + (i % 2) * b.cw * 0.4 : b.cw * 0.12, ly = b.portrait ? cy + R * 1.55 + Math.floor(i / 2) * b.U * 0.07 : cy - (vals.length - 1) * b.U * 0.04 + i * b.U * 0.08;
      const sw = b.id(`ps${i}`);
      b.layers.push({ id: sw, type: 'rect', anchor: 'center', props: { x: Math.round(lx), y: Math.round(ly), w: Math.round(b.U * 0.03), h: Math.round(b.U * 0.03), radius: 5, fill: col } });
      b.motion('enter.land', sw, ts[i]);
      const pct = Math.round((Math.max(0, v) / total) * 100);
      const t = b.text(`pl${i}`, `${labels[i] ?? ''}  ${pct}%`, lx + b.U * 0.03, ly, b.U * 0.034, { weight: 600, align: 'left', maxWidth: b.cw * 0.36 });
      b.motion('enter.perWord', t, ts[i] + 4);
      a0 += sweep;
    });
    return;
  }
  const W = b.cw * (b.portrait ? 0.78 : 0.66), H = (bot - top) * 0.7;
  const x0 = -W / 2 + b.U * 0.03, y0 = bot - (bot - top) * 0.15;
  const ymax = niceMax(Math.max(...vals) * 1.05);
  axes(b, x0, y0, W, H, ymax, t0, { unit, xName: d.axes?.[0], yName: d.axes?.[1] });
  const n = vals.length;
  if (kind === 'line') {
    const pts = vals.map((v, i) => [x0 + (W * (i + 0.5)) / n, y0 - (H * v) / ymax] as [number, number]);
    const tLine = b.at(firstWord(labels[0]), 0.2) + 10, dur = Math.round(b.c.fps * Math.min(3, 0.4 * n + 1));
    const ln = b.line('ln', pts.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])},${f1(p[1])}`).join(' '), { stroke: '{color.accent2}', width: Math.max(5, Math.round(b.U * 0.006)) });
    b.drawOn(ln, tLine, dur);
    pts.forEach(([x, y], i) => {
      const t = tLine + (dur * i) / Math.max(1, n - 1);
      const dot = b.id(`pd${i}`);
      b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(x), y: Math.round(y), w: Math.round(b.U * 0.02), h: Math.round(b.U * 0.02), fill: '{color.accent2}', stroke: '{color.ink}', strokeWidth: 3 } });
      b.motion('enter.land', dot, t);
      if (labels[i]) { const l = b.text(`xl${i}`, labels[i], x, y0 + b.U * 0.035, b.U * 0.028, { weight: 500, color: '{color.muted}' }); b.fadeIn(l, t); }
      if (i === n - 1 || i === 0) b.counter(`vl${i}`, 0, vals[i], `[n]${unit}`, x, y - b.U * 0.045, b.U * 0.036, t, { color: '{color.fg}', decimals: Number.isInteger(vals[i]) ? 0 : 1, dur: 12, weight: 700 });
    });
    return;
  }
  // Bars grow from the baseline; values count up with them.
  const slot = W / n, bw = slot * 0.58;
  const ts = beats(b, n, labels.map((l) => l.split(/\s+/)[0]), 0.18, 0.62);
  const maxI = vals.indexOf(Math.max(...vals));
  vals.forEach((v, i) => {
    const x = x0 + slot * (i + 0.5);
    const h = Math.max(2, (H * v) / ymax);
    const id = b.id(`bar${i}`);
    b.layers.push({ id, type: 'rect', anchor: 'center', props: { x: Math.round(x), y: Math.round(y0), w: Math.round(bw), h: 0, radius: Math.round(Math.min(10, bw * 0.12)), fill: i === maxI ? '{color.accent2}' : COLORS[(i % 3 === 1 ? 2 : 0)] } });
    const dur = Math.round(b.c.fps * 0.9);
    b.track(id, 'h', [[ts[i], 0], [ts[i] + dur, h]], '{motion.ease.enter}');
    b.track(id, 'y', [[ts[i], y0], [ts[i] + dur, y0 - h / 2]], '{motion.ease.enter}');
    b.counter(`bv${i}`, 0, v, `[n]${unit.length <= 3 ? unit : ''}`, x, y0 - h - b.U * 0.035, b.U * 0.034, ts[i] + 4, { color: '{color.fg}', decimals: Number.isInteger(v) ? 0 : 1, dur, weight: 700 });
    if (labels[i]) { const l = b.text(`bl${i}`, labels[i], x, y0 + b.U * 0.04, b.U * 0.03, { weight: 600, color: '{color.muted}', maxWidth: slot * 0.98 }); b.fadeIn(l, ts[i]); }
  });
}

// ---- graph y = f(x) ---------------------------------------------------------------------------
function graph(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const f = evalExpr(d.expr ?? 'x');
  const [xa, xb] = d.range && d.range.length >= 2 && d.range[1] > d.range[0] ? [d.range[0], d.range[1]] : [0, 10];
  const N = 120;
  const pts: [number, number][] = [];
  for (let i = 0; i <= N; i++) { const x = xa + ((xb - xa) * i) / N; const y = f(x); if (isFinite(y)) pts.push([x, y]); }
  const ymaxRaw = Math.max(...pts.map((p) => p[1]), 1e-9), yminRaw = Math.min(0, ...pts.map((p) => p[1]));
  const ymax = niceMax(ymaxRaw * 1.02);
  const W = b.cw * (b.portrait ? 0.78 : 0.62), H = (bot - top) * 0.72;
  const x0 = -W / 2 + b.U * 0.04, y0 = bot - (bot - top) * 0.13;
  axes(b, x0, y0, W, H, ymax, 4, { xName: d.axes?.[0], yName: d.axes?.[1], unit: '' });
  // x ticks
  for (let i = 0; i <= 4; i++) { const xv = xa + ((xb - xa) * i) / 4; const t = b.text(`xt${i}`, fmtNum(xv), x0 + (W * i) / 4, y0 + b.U * 0.034, b.U * 0.031, { weight: 500, color: '{color.muted}' }); b.fadeIn(t, 14 + i * 2); }
  const X = (x: number) => x0 + ((x - xa) / (xb - xa)) * W, Y = (y: number) => y0 - ((y - Math.min(0, yminRaw)) / ymax) * H;
  const curve = b.line('cv', pts.map((p, i) => `${i ? 'L' : 'M'}${f1(X(p[0]))},${f1(Math.max(y0 - H * 1.02, Y(p[1])))}`).join(' '), { stroke: '{color.accent2}', width: Math.max(5, Math.round(b.U * 0.006)) });
  const tC = b.at(undefined, 0.22), dur = Math.round(b.c.fps * 1.8);
  b.drawOn(curve, tC, dur);
  // Equation label
  const eq = b.text('eq', `y = ${prettyExpr(d.expr ?? 'x')}`, x0 + W * 0.04, y0 - H * 0.92, b.U * 0.042, { weight: 700, color: '{color.accent2}', align: 'left' });
  b.motion('enter.maskUp', eq, tC - 6);
  (d.notes ?? []).slice(0, 3).forEach((s, i) => {
    const m = /x\s*=\s*(-?[\d.]+)\s*:?\s*(.*)$/i.exec(s);
    if (!m) return;
    const xv = Number(m[1]), yv = f(xv);
    if (!isFinite(yv)) return;
    const px = X(xv), py = Math.max(y0 - H, Y(yv));
    const t = tC + Math.round(dur * ((xv - xa) / (xb - xa))) + 6;
    const v = b.line(`mv${i}`, `M${f1(px)},${f1(y0)} L${f1(px)},${f1(py)} L${f1(x0)},${f1(py)}`, { stroke: '{color.fg}', width: 2, dash: 8, opacity: 0.7 });
    b.fadeIn(v, t, 10);
    const dot = b.id(`md${i}`);
    b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(px), y: Math.round(py), w: Math.round(b.U * 0.024), h: Math.round(b.U * 0.024), fill: '{color.accent}', stroke: '{color.ink}', strokeWidth: 3 } });
    b.motion('enter.land', dot, t);
    const l = b.text(`ml${i}`, `${m[2] || fmtNum(yv)}`, px + b.U * 0.02, py - b.U * 0.04, b.U * 0.032, { weight: 650, align: 'left', maxWidth: b.cw * 0.3 });
    b.motion('enter.perWord', l, t + 4);
  });
}
function prettyExpr(e: string) { return e.replace(/\*\*/g, '^').replace(/\*/g, '·').replace(/\bsqrt\b/g, '√').replace(/\bpi\b/g, 'π'); }

// ---- equation ---------------------------------------------------------------------------------
function equation(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const forms = [d.tex ?? 'E = mc^2', ...(d.steps ?? [])].slice(0, 4);
  const notes = (d.notes ?? []).slice(0, 4);
  const cy = (top + bot) / 2 - (notes.length ? (bot - top) * 0.12 : 0);
  const size = b.U * (b.portrait ? 0.075 : 0.1);
  const ts = beats(b, forms.length, forms.map(() => undefined), 0.08, notes.length ? 0.45 : 0.6);
  forms.forEach((tex, i) => {
    const box = layoutTex(tex, size, (t, s, o) => b.measure(t, s, o));
    const scale = Math.min(1, (b.cw * 0.9) / Math.max(1, box.w));
    const gid = b.id(`eq${i}`);
    b.layers.push({ id: gid, type: 'group', anchor: 'center', props: { x: 0, y: Math.round(cy), scale: +scale.toFixed(3) }, children: texLayers(box, gid, -box.w / 2, 0) });
    b.motion('enter.land', gid, ts[i], { fromScale: 0.85 });
    if (i < forms.length - 1) b.motion('exit.default', gid, ts[i + 1] - 10);
    if (i === forms.length - 1 && notes.length) {
      // Each symbol explained underneath.
      const nts = beats(b, notes.length, notes.map((n) => n.split(':')[0].trim()), 0.5, 0.8);
      notes.forEach((nt, k) => {
        const [sym, ...rest] = nt.split(':');
        const meaning = rest.join(':').trim() || sym;
        const piece = findPiece(box, sym.trim());
        const px = piece ? (-box.w / 2 + piece.x + piece.w / 2) * scale : (k - (notes.length - 1) / 2) * b.cw * 0.22;
        const lx = (k - (notes.length - 1) / 2) * Math.min(b.cw * 0.24, b.cw * 0.9 / notes.length);
        const ly = cy + size * 1.6;
        const ln = b.line(`nl${k}`, `M${f1(px)},${f1(cy + size * 0.55)} L${f1(lx)},${f1(ly - b.U * 0.03)}`, { stroke: COLORS[k % COLORS.length], width: 3 });
        b.drawOn(ln, nts[k], 12);
        const sw = b.text(`ns${k}`, sym.trim(), lx, ly, b.U * 0.04, { weight: 800, color: COLORS[k % COLORS.length] });
        b.fadeIn(sw, nts[k] + 8);
        const t = b.text(`nm${k}`, meaning, lx, ly + b.U * 0.05, b.U * 0.032, { weight: 600, maxWidth: b.cw * 0.22 });
        b.motion('enter.perWord', t, nts[k] + 10);
      });
    }
  });
}
function texLayers(box: TexBox, gid: string, ox: number, oy: number): Layer[] {
  const out: Layer[] = [];
  box.items.forEach((it, i) => {
    const id = `${gid}_${i}`;
    if (it.kind === 'text') out.push({ id, type: 'text', props: { x: Math.round((ox + it.x) * 10) / 10, y: Math.round((oy + it.y) * 10) / 10, text: it.text, size: Math.round(it.size), weight: it.italic ? 500 : 600, italic: !!it.italic, color: it.color ?? '{color.fg}', align: 'left', font: it.font ?? '{type.family.display}' } });
    else if (it.kind === 'rule') out.push({ id, type: 'rect', props: { x: Math.round(ox + it.x + it.w / 2), y: Math.round(oy + it.y), w: Math.round(it.w), h: Math.max(2, Math.round(it.h)), fill: '{color.fg}' } });
    else out.push({ id, type: 'path', props: { x: 0, y: 0, d: it.d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, c) => `${f1(Number(a) + ox)},${f1(Number(c) + oy)}`), fill: 'none', stroke: '{color.fg}', strokeWidth: Math.max(2, Math.round(it.size * 0.06)), lineJoin: 'round' } });
  });
  return out;
}
function findPiece(box: TexBox, sym: string) {
  return box.items.find((it) => it.kind === 'text' && it.text.trim() === sym) as { x: number; w: number } | undefined;
}

// ---- code -------------------------------------------------------------------------------------
function code(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const lines = (d.code ?? 'print("hello")').replace(/\t/g, '    ').split('\n').slice(0, 14);
  const notes = (d.notes ?? []).slice(0, 5).map((s) => { const m = /^\s*(\d+)\s*[:.)-]\s*(.+)$/.exec(s); return m ? { line: Number(m[1]), text: m[2] } : null; }).filter((x): x is { line: number; text: string } => !!x && x.line >= 1 && x.line <= lines.length);
  const maxLen = Math.max(12, ...lines.map((l) => l.length + 4));
  // Notes go beside the card only when the longest line still fits at a readable size there.
  const fitAt = (w: number) => (w - b.U * 0.06) / (maxLen * 0.56);
  const side = !b.portrait && notes.length > 0 && fitAt(b.cw * 0.6) >= b.U * 0.028;
  const cardW = side ? b.cw * 0.6 : b.cw * 0.94;
  const hasOut = !!d.output;
  const availH = (bot - top) * (hasOut ? 0.72 : 0.9) - b.U * 0.08;
  // Never wider than the card: long lines shrink down to a 0.022 U floor before anything overflows.
  const size = Math.max(Math.min(b.U * 0.028, fitAt(cardW)), b.U * 0.022, Math.min(b.U * 0.052, fitAt(cardW), availH / (lines.length * 1.5)));
  const lh = size * 1.5, cw = size * 0.55;
  const cardH = lines.length * lh + b.U * 0.1;
  const cx = side ? -b.cw * 0.18 : 0;
  const cy = top + cardH / 2 + (hasOut ? 0 : ((bot - top) * 0.9 - cardH) / 2);
  const card = b.id('card');
  b.layers.push({ id: card, type: 'rect', anchor: 'center', props: { x: Math.round(cx), y: Math.round(cy), w: Math.round(cardW), h: Math.round(cardH), radius: Math.round(b.U * 0.018), fill: '{color.ink}', stroke: '{color.line}', strokeWidth: 2 }, effects: { shadow: { color: 'rgba(0,0,0,0.45)', blur: 30, y: 10 } } });
  b.motion('enter.land', card, 2, { fromScale: 0.94 });
  const x0 = cx - cardW / 2 + b.U * 0.03, y0 = cy - cardH / 2 + b.U * 0.055;
  [0, 1, 2].forEach((k) => { const dot = b.id(`wd${k}`); b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(x0 + k * b.U * 0.022), y: Math.round(cy - cardH / 2 + b.U * 0.025), w: Math.round(b.U * 0.013), h: Math.round(b.U * 0.013), fill: ['#ff5f57', '#febc2e', '#28c840'][k] } }); b.fadeIn(dot, 6); });
  if (d.language) { const lg = b.text('lang', d.language, cx + cardW / 2 - b.U * 0.025, cy - cardH / 2 + b.U * 0.025, b.U * 0.028, { weight: 600, color: '{color.muted}', align: 'right' }); b.fadeIn(lg, 6); }
  // Highlight bar that steps to each explained line.
  const firstNote = notes[0];
  const hl = b.id('hl');
  const lineY = (n: number) => y0 + b.U * 0.02 + (n - 1) * lh;
  b.layers.push({ id: hl, type: 'rect', anchor: 'center', props: { x: Math.round(cx), y: Math.round(lineY(firstNote?.line ?? 1)), w: Math.round(cardW - b.U * 0.02), h: Math.round(lh * 0.95), radius: 6, fill: '{color.accent3}', opacity: 0 } });
  // Typed in line by line.
  const tType = 8, per = Math.max(3, Math.min(8, Math.round((b.c.dur * 0.25) / lines.length)));
  const font = 'Consolas';
  lines.forEach((ln, i) => {
    const y = lineY(i + 1);
    const num = b.text(`ln${i}`, String(i + 1), x0 + cw * 1.6, y, size * 0.85, { weight: 400, color: '{color.muted}', align: 'right', font });
    b.fadeIn(num, tType + i * per);
    const toks = tokenizeCode(ln, d.language ?? '');
    let col = 0;
    toks.forEach((tk, k) => {
      if (tk.text.trim()) {
        const t = b.text(`c${i}_${k}`, tk.text, x0 + cw * 3 + col * cw, y, size, { weight: tk.kind === 'keyword' ? 700 : 450, color: tk.color, align: 'left', font });
        const l = b.layers.find((q) => q.id === t)!;
        if (tk.kind === 'comment') l.props.italic = true;
        b.fadeIn(t, tType + i * per + 2, 5);
      }
      col += tk.text.length;
    });
  });
  const typed = tType + lines.length * per + 6;
  if (notes.length) {
    const ts = beats(b, notes.length, notes.map((n) => n.text.split(/\s+/)[0]), Math.max(0.3, typed / b.c.dur + 0.02), 0.78).map((t) => Math.max(t, typed));
    b.track(hl, 'opacity', [[ts[0] - 4, 0], [ts[0] + 4, 0.18]], 'linear');
    notes.forEach((n, k) => {
      if (k > 0) b.track(hl, 'y', [[ts[k] - 6, lineY(notes[k - 1].line)], [ts[k] + 4, lineY(n.line)]], '{motion.ease.move}');
      const nx = side ? cx + cardW / 2 + b.U * 0.05 : cx - cardW / 2 + b.U * 0.02;
      const ny = side ? lineY(n.line) : cy + cardH / 2 + b.U * 0.06;
      const t = b.text(`nt${k}`, n.text, nx, ny, b.U * 0.036, { weight: 650, color: '{color.accent3}', align: 'left', maxWidth: side ? b.cw * 0.3 : cardW * 0.95 });
      b.motion('enter.slide', t, ts[k], { from: 'left', distance: 30 });
      if (k < notes.length - 1) b.motion('exit.default', t, ts[k + 1] - 6);
      if (side) { const ar = b.line(`na${k}`, `M${f1(cx + cardW / 2 - b.U * 0.01)},${f1(lineY(n.line))} L${f1(nx - b.U * 0.012)},${f1(ny)}`, { stroke: '{color.accent3}', width: 3 }); b.drawOn(ar, ts[k], 8); if (k < notes.length - 1) b.track(ar, 'opacity', [[ts[k + 1] - 6, 1], [ts[k + 1], 0]], 'linear'); }
    });
  }
  if (hasOut) {
    const oy = cy + cardH / 2 + b.U * (notes.length && !side ? 0.15 : 0.08);
    const lab = b.text('outl', 'Output', x0, oy, b.U * 0.028, { weight: 600, color: '{color.muted}', align: 'left' });
    const outLines = String(d.output).split(NL).slice(0, 6);
    const out = b.text('out', outLines.join(NL), x0 + b.U * 0.12, oy + ((outLines.length - 1) * size * 1.1 * 1.15) / 2, size * 1.1, { weight: 700, color: '{color.accent5}', align: 'left', font });
    const tOut = Math.max(typed + 10, b.at(undefined, 0.8));
    b.fadeIn(lab, tOut);
    b.motion('enter.perLetter', out, tOut + 4);
  }
}

// ---- flowchart ---------------------------------------------------------------------------------
function flow(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const labels = (d.steps ?? ['Start', 'Do something', 'End']).slice(0, 9);
  const n = labels.length;
  const edges: { a: number; z: number; label?: string }[] = [];
  for (const s of d.links ?? []) { const m = /^\s*(\d+)\s*(?:>|->|→)\s*(\d+)\s*(.*)$/.exec(s); if (m) { const a = Number(m[1]) - 1, z = Number(m[2]) - 1; if (a >= 0 && z >= 0 && a < n && z < n && a !== z) edges.push({ a, z, label: m[3].replace(/^[:\s]+/, '').trim() || undefined }); } }
  if (!edges.length) for (let i = 0; i < n - 1; i++) edges.push({ a: i, z: i + 1 });
  // Layers: longest path from node 0 over forward edges (back edges loop).
  const level = new Array(n).fill(0);
  for (let it = 0; it < n; it++) for (const e of edges) if (e.z > e.a && level[e.z] < level[e.a] + 1) level[e.z] = level[e.a] + 1;
  const nl = Math.max(...level) + 1;
  const vertical = b.portrait || nl > 4;
  const byLevel: number[][] = Array.from({ length: nl }, () => []);
  level.forEach((l, i) => byLevel[l].push(i));
  const spanMain = vertical ? (bot - top) * 0.92 : b.cw * 0.92, spanCross = vertical ? b.cw * 0.9 : (bot - top) * 0.8;
  const stepMain = spanMain / nl;
  const nodeW = vertical ? Math.min(b.cw * 0.4, spanCross / Math.max(...byLevel.map((l) => l.length)) * 0.8) : Math.min(stepMain * 0.72, b.U * 0.34);
  const nodeH = Math.min(vertical ? stepMain * 0.6 : b.U * 0.16, b.U * 0.16);
  const pos: [number, number][] = [];
  byLevel.forEach((ids, l) => ids.forEach((id, k) => {
    const main = -spanMain / 2 + stepMain * (l + 0.5), cross = (k - (ids.length - 1) / 2) * (spanCross / Math.max(1, ids.length));
    pos[id] = vertical ? [cross, (top + bot) / 2 + main] : [main, (top + bot) / 2 + cross];
  }));
  const ts = beats(b, n, labels.map((l) => l.replace(/^\?\s*/, '').split(/\s+/)[0]), 0.1, 0.72);
  labels.forEach((raw, i) => {
    const decision = /^\?/.test(raw);
    const text = raw.replace(/^\?\s*/, '');
    const terminal = !decision && (i === 0 || /^(start|end|begin|finish|done|stop)\b/i.test(text));
    const [x, y] = pos[i];
    const gid = b.id(`nd${i}`);
    const w = decision ? nodeW * 1.08 : nodeW, h = decision ? nodeH * 1.25 : nodeH;
    const shape: Layer = decision
      ? { id: `${gid}_s`, type: 'path', props: { d: `M0,${f1(-h / 2)} L${f1(w / 2)},0 L0,${f1(h / 2)} L${f1(-w / 2)},0 Z`, fill: '{color.card}', stroke: '{color.accent2}', strokeWidth: 4 } }
      : { id: `${gid}_s`, type: 'rect', props: { w: Math.round(w), h: Math.round(h), radius: terminal ? Math.round(h / 2) : Math.round(b.U * 0.014), fill: '{color.card}', stroke: terminal ? '{color.accent3}' : '{color.accent4}', strokeWidth: 4 } };
    b.layers.push({ id: gid, type: 'group', anchor: 'center', name: text, props: { x: Math.round(x), y: Math.round(y) }, children: [shape, { id: `${gid}_t`, type: 'text', props: { text, size: Math.round(Math.max(b.U * 0.034, Math.min(b.U * 0.04, h * 0.32))), weight: 650, color: '{color.fg}', maxWidth: Math.round(w * (decision ? 0.62 : 0.86)) } }] } as Layer);
    b.motion('enter.land', gid, ts[i]);
  });
  edges.forEach((e, k) => {
    const [ax, ay] = pos[e.a], [zx, zy] = pos[e.z];
    const back = e.z <= e.a;
    const t = Math.max(ts[e.a], ts[e.z]) + 6;
    let dpath: string, lx: number, ly: number;
    const hw = nodeW / 2 + 6, hh = nodeH / 2 + 6;
    if (back) {
      // Loop back around the side.
      const off = (vertical ? nodeW : nodeH) * 0.85 + k * 8;
      if (vertical) { const sx = ax + hw, ex = zx + hw, mx = Math.max(sx, ex) + off * 0.6; dpath = `M${f1(sx)},${f1(ay)} C${f1(mx)},${f1(ay)} ${f1(mx)},${f1(zy)} ${f1(ex + 10)},${f1(zy)}`; lx = mx + 10; ly = (ay + zy) / 2; }
      else { const sy = ay + hh, ey = zy + hh, my = Math.max(sy, ey) + off * 0.6; dpath = `M${f1(ax)},${f1(sy)} C${f1(ax)},${f1(my)} ${f1(zx)},${f1(my)} ${f1(zx)},${f1(ey + 10)}`; lx = (ax + zx) / 2; ly = my + 14; }
    } else if (vertical) {
      const sy = ay + nodeH / 2 + 4, ey = zy - nodeH / 2 - 14;
      dpath = Math.abs(ax - zx) < 2 ? `M${f1(ax)},${f1(sy)} L${f1(zx)},${f1(ey)}` : `M${f1(ax)},${f1(sy)} L${f1(ax)},${f1((sy + ey) / 2)} L${f1(zx)},${f1((sy + ey) / 2)} L${f1(zx)},${f1(ey)}`;
      // Beside the line in the gap between the two nodes, never on a node.
      ly = (sy + ey) / 2; lx = zx + (e.label ? b.measure(e.label, b.U * 0.032, { weight: 700 }) / 2 : 0) + b.U * 0.025;
    } else {
      const sx = ax + nodeW / 2 + 4, ex = zx - nodeW / 2 - 14;
      dpath = Math.abs(ay - zy) < 2 ? `M${f1(sx)},${f1(ay)} L${f1(ex)},${f1(zy)}` : `M${f1(sx)},${f1(ay)} L${f1((sx + ex) / 2)},${f1(ay)} L${f1((sx + ex) / 2)},${f1(zy)} L${f1(ex)},${f1(zy)}`;
      lx = (sx + ex) / 2; ly = (ay + zy) / 2 - b.U * 0.03;
    }
    const ln = b.line(`ed${k}`, dpath, { stroke: back ? '{color.muted}' : '{color.fg}', width: 3 });
    b.drawOn(ln, t, 12);
    // Arrowhead at the target end.
    const [hx, hy, dirDeg] = vertical && !back ? [zx, zy - nodeH / 2 - 4, 90] : !vertical && !back ? [zx - nodeW / 2 - 4, zy, 0] : vertical ? [zx + hw - 4, zy, 180] : [zx, zy + hh - 4, -90];
    const a = (dirDeg * Math.PI) / 180, hs = 14;
    const hid = b.id(`eh${k}`);
    b.layers.push({ id: hid, type: 'path', anchor: 'center', props: { x: 0, y: 0, d: `M${f1(hx)},${f1(hy)} L${f1(hx - Math.cos(a - 0.45) * hs)},${f1(hy - Math.sin(a - 0.45) * hs)} L${f1(hx - Math.cos(a + 0.45) * hs)},${f1(hy - Math.sin(a + 0.45) * hs)} Z`, fill: back ? '{color.muted}' : '{color.fg}', opacity: 0 } });
    b.track(hid, 'opacity', [[t + 10, 0], [t + 13, 1]], 'linear');
    if (e.label) { const l = b.text(`el${k}`, e.label, lx, ly, b.U * 0.032, { weight: 700, color: /^(no|false)/i.test(e.label) ? '{color.accent}' : '{color.accent5}' }); b.fadeIn(l, t + 10); }
  });
}

// ---- timeline ----------------------------------------------------------------------------------
function timeline(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const evs = (d.steps ?? []).slice(0, 7).map((s) => { const m = /^\s*([^:]{1,24}):\s*(.+)$/.exec(s); return { when: m ? m[1].trim() : '', what: m ? m[2] : s }; });
  const n = evs.length || 1;
  const years = evs.map((e) => Number((/-?\d{3,4}/.exec(e.when) ?? [])[0]));
  const numeric = years.every((y) => isFinite(y)) && n > 1 && Math.max(...years) > Math.min(...years);
  const vertical = b.portrait;
  const L = vertical ? (bot - top) * 0.86 : b.cw * 0.88;
  const mid = vertical ? -b.cw * 0.18 : (top + bot) / 2;
  const posOf = (i: number) => { const u = numeric ? (years[i] - Math.min(...years)) / (Math.max(...years) - Math.min(...years)) : n === 1 ? 0.5 : i / (n - 1); return -L / 2 + L * (0.04 + u * 0.92); };
  const axis = vertical ? b.line('tl', `M${f1(mid)},${f1((top + bot) / 2 - L / 2)} L${f1(mid)},${f1((top + bot) / 2 + L / 2)}`, { stroke: '{color.muted}', width: 4 }) : b.line('tl', `M${f1(-L / 2)},${f1(mid)} L${f1(L / 2)},${f1(mid)}`, { stroke: '{color.muted}', width: 4 });
  b.drawOn(axis, 4, Math.round(b.c.fps * 1));
  const ts = beats(b, n, evs.map((e) => e.when.split(/\s+/)[0]), 0.12, 0.74);
  evs.forEach((e, i) => {
    const p = posOf(i);
    const [x, y] = vertical ? [mid, (top + bot) / 2 + p] : [p, mid];
    const dot = b.id(`td${i}`);
    b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(x), y: Math.round(y), w: Math.round(b.U * 0.03), h: Math.round(b.U * 0.03), fill: COLORS[i % COLORS.length], stroke: '{color.ink}', strokeWidth: 4 } });
    b.motion('enter.land', dot, ts[i]);
    const up = i % 2 === 0;
    const [wx, wy, tx, ty, align] = vertical ? [x + b.U * 0.05, y - b.U * 0.022, x + b.U * 0.05, y + b.U * 0.03, 'left'] : [x, up ? y - b.U * 0.065 : y + b.U * 0.065, x, up ? y - b.U * 0.12 : y + b.U * 0.12, 'center'];
    // Centred labels at the ends are pulled in so they never cross the frame edge.
    const mw = vertical ? b.cw * 0.62 : Math.min(b.cw * 0.22, L / n * 1.6);
    const cx2 = vertical ? tx : Math.max(-b.cw / 2 + mw / 2, Math.min(b.cw / 2 - mw / 2, tx));
    const w = b.text(`tw${i}`, e.when, vertical ? wx : cx2, wy, b.U * 0.04, { weight: 800, color: COLORS[i % COLORS.length], align });
    b.motion('enter.land', w, ts[i] + 2);
    const t = b.text(`tt${i}`, e.what, cx2, ty, b.U * 0.03, { weight: 600, align, maxWidth: mw });
    b.motion('enter.perWord', t, ts[i] + 6);
  });
}

// ---- counter -----------------------------------------------------------------------------------
function counter(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const to = d.values?.[0] ?? Number(/-?[\d.]+/.exec(d.title ?? '')?.[0] ?? 100);
  const unit = d.unit ?? '';
  const pct = /%|percent/.test(unit) && to <= 100;
  const hasG = b.c.scene.items.length > 0 && !pct;
  const nx = hasG && !b.portrait ? b.cw * 0.1 : 0;
  const size = b.U * (b.portrait ? 0.15 : 0.18);
  const t0 = b.at(String(Math.round(to)), 0.18);
  if (pct) {
    // Percentage ring fills with the count.
    const R = Math.min((bot - top) * 0.3, b.cw * 0.2);
    const bg = b.line('rgb', arcD(nx, cy, R, -90, 270), { stroke: '{color.line}', width: Math.round(R * 0.16) });
    b.fadeIn(bg, 4);
    const ring = b.line('rg', arcD(nx, cy, R, -90, -90 + 3.6 * to), { stroke: '{color.accent3}', width: Math.round(R * 0.16) });
    b.drawOn(ring, t0, Math.round(b.c.fps * 1.3));
    b.counter('num', 0, to, `[n]${unit.trim() === '%' ? '%' : unit}`, nx, cy, R * 0.55, t0, { color: '{color.fg}', decimals: Number.isInteger(to) ? 0 : 1 });
  } else {
    if (hasG) { const g = b.graphic(0, b.portrait ? 0 : -b.cw * 0.26, b.portrait ? cy - size * 1.2 : cy, size * 1.3, 'g'); b.motion('enter.land', g, Math.max(2, t0 - 8)); }
    const n = b.counter('num', 0, to, `[n]${unit}`, nx, b.portrait ? cy + size * 0.2 : cy - size * 0.1, size, t0, { color: '{color.accent2}', decimals: Number.isInteger(to) ? 0 : 1 });
    b.layers.find((l) => l.id === n)!.effects = { glow: { color: '{color.accent2}', blur: 40, opacity: 0.35, passes: 1 } };
  }
  const lab = d.labels?.[0];
  if (lab) { const l = b.text('lab', lab, nx, (pct ? cy + Math.min((bot - top) * 0.3, b.cw * 0.2) * 1.35 : (b.portrait ? cy + size * 0.2 : cy - size * 0.1) + size * 0.85), b.U * 0.045, { weight: 600, color: '{color.muted}', maxWidth: b.cw * 0.7 }); b.motion('enter.perWord', l, t0 + 12); }
}

// ---- body map --------------------------------------------------------------------------------
/** Region positions on a front-facing figure, as fractions of its height (y from the top) and half-width (x). */
const REGIONS: Record<string, [number, number]> = {
  head: [0, 0.07], brain: [0, 0.06], face: [0, 0.09], eyes: [0, 0.08], jaw: [0, 0.12], neck: [0, 0.165], throat: [0, 0.165],
  shoulders: [0.62, 0.21], shoulder: [0.62, 0.21], chest: [0.25, 0.27], heart: [0.2, 0.28], lungs: [0.3, 0.28], 'upper back': [0.3, 0.25], back: [0.3, 0.33],
  stomach: [0, 0.39], belly: [0, 0.39], gut: [0, 0.4], abdomen: [0, 0.4], 'lower back': [0.28, 0.44], spine: [0, 0.34], hips: [0.48, 0.49], hip: [0.48, 0.49],
  arms: [0.82, 0.33], arm: [0.82, 0.33], elbows: [0.86, 0.36], elbow: [0.86, 0.36], wrists: [0.95, 0.48], hands: [1.0, 0.53], hand: [1.0, 0.53],
  thighs: [0.3, 0.6], legs: [0.3, 0.7], leg: [0.3, 0.7], knees: [0.3, 0.73], knee: [0.3, 0.73], calves: [0.3, 0.83], ankles: [0.3, 0.93], feet: [0.32, 0.97], foot: [0.32, 0.97],
  muscles: [0.75, 0.3], joints: [0.3, 0.73], skin: [0.85, 0.42], nerves: [0.8, 0.5],
};
function bodyFigure(id: string, Hh: number): Layer {
  const s = Hh / 200; // drawn in a 200-tall box, centred
  const sk = '{color.skin}', sh = '{color.accent3}', pa = '{color.accent4}';
  const R = (k: string, x: number, y: number, w: number, h: number, r: number, fill: string, rot = 0): Layer => ({ id: `${id}_${k}`, type: 'rect', props: { x: x * s, y: y * s, w: w * s, h: h * s, radius: r * s, fill, rotation: rot } });
  return { id, type: 'group', anchor: 'center', props: { x: 0, y: 0 }, children: [
    R('la', -30, -38, 13, 52, 6.5, sh, 12), R('ra', 30, -38, 13, 52, 6.5, sh, -12),
    R('lf', -36, -6, 10, 30, 5, sk, 6), R('rf', 36, -6, 10, 30, 5, sk, -6),
    R('ll', -11, 52, 17, 82, 8, pa), R('rl', 11, 52, 17, 82, 8, pa),
    R('to', 0, -38, 48, 64, 18, sh), R('ts', 10, -38, 22, 60, 11, 'rgba(0,0,0,0.12)'),
    R('hp', 0, 4, 44, 22, 10, pa),
    R('nk', 0, -70, 12, 12, 4, sk),
    { id: `${id}_hd`, type: 'ellipse', props: { x: 0, y: -86 * s, w: 30 * s, h: 34 * s, fill: sk } },
    { id: `${id}_hh`, type: 'ellipse', props: { x: -5 * s, y: -93 * s, w: 9 * s, h: 6 * s, fill: 'rgba(255,255,255,0.35)', rotation: -30 } },
  ] as Layer[] };
}
function body(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const Hh = Math.min((bot - top) * 0.94, b.cw * (b.portrait ? 1.25 : 0.62));
  const fig = bodyFigure(b.id('fig'), Hh);
  b.layers.push(fig);
  Object.assign(fig.props, { y: Math.round(cy) });
  b.motion('enter.land', fig.id, 3, { fromScale: 0.85 });
  const raw = (d.notes?.length ? d.notes : d.labels ?? d.steps ?? ['neck', 'shoulders', 'lower back', 'knees']).slice(0, 8);
  const marks = raw.map((s) => {
    const m = /^\s*([^:]+?)\s*:\s*(.+)$/.exec(s);
    const key = (m ? m[1] : s).toLowerCase().trim();
    const reg = REGIONS[key] ?? REGIONS[key.replace(/s$/, '')] ?? Object.entries(REGIONS).find(([k]) => key.includes(k))?.[1] ?? [0.3, 0.5];
    return { reg, label: m ? m[2] : s };
  });
  const w = Hh * 0.36; // half-width of the figure at the shoulders
  const ts = beats(b, marks.length, marks.map((m) => m.label.split(/\s+/)[0]), 0.15, 0.72);
  marks.forEach((m, i) => {
    const side = i % 2 ? -1 : 1;
    const px = m.reg[0] * w * 0.5 * side, py = cy - Hh / 2 + m.reg[1] * Hh;
    const dot = b.id(`bd${i}`);
    b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: Math.round(px), y: Math.round(py), w: Math.round(b.U * 0.05), h: Math.round(b.U * 0.05), fill: '{color.accent}', opacity: 0.9 }, effects: { glow: { color: '{color.accent}', blur: 30, opacity: 0.9, passes: 2 } } });
    b.motion('enter.land', dot, ts[i]);
    b.motion('accent.pop', dot, ts[i] + 18);
    const ex = side * (w * 0.62 + b.U * 0.05);
    const ey = py;
    const ln = b.line(`bl${i}`, `M${f1(px + side * b.U * 0.02)},${f1(py)} L${f1(ex)},${f1(ey)}`, { stroke: '{color.fg}', width: 3 });
    b.drawOn(ln, ts[i] + 4, 10);
    const lab = b.text(`bt${i}`, m.label, ex + side * b.U * 0.012, ey, b.U * (b.portrait ? 0.036 : 0.034), { weight: 700, align: side > 0 ? 'left' : 'right', maxWidth: Math.max(b.U * 0.16, b.cw / 2 - Math.abs(ex) - b.U * 0.02) });
    b.motion('enter.perWord', lab, ts[i] + 8);
  });
}

// ---- meter / gauge ----------------------------------------------------------------------------
function meter(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const lo = d.range?.[0] ?? 0, hi = d.range?.[1] ?? (Math.max(...(d.values ?? [10])) > 10 ? 100 : 10);
  const vals = (d.values?.length ? d.values : [7]).slice(0, 2);
  const R = Math.min(b.cw * 0.4, (bot - top) * 0.5);
  const cy = (top + bot) / 2 + R * 0.35;
  // Track: green -> yellow -> red bands.
  const segs: [string, number, number][] = [['{color.accent5}', 0, 0.4], ['{color.accent2}', 0.4, 0.7], ['{color.accent}', 0.7, 1]];
  segs.forEach(([col, a, z], k) => { const id = b.line(`mt${k}`, arcD(0, cy, R, 180 + a * 180 + 1, 180 + z * 180 - 1), { stroke: col, width: Math.round(R * 0.16), cap: 'butt' }); b.drawOn(id, 4 + k * 6, 14); });
  for (let k = 0; k <= 10; k++) {
    const a = 180 + k * 18;
    const [x1, y1] = polar(0, cy, R * 0.86, a), [x2, y2] = polar(0, cy, R * 0.78, a);
    const tk = b.line(`tk${k}`, `M${f1(x1)},${f1(y1)} L${f1(x2)},${f1(y2)}`, { stroke: '{color.muted}', width: 2 });
    b.fadeIn(tk, 20 + k);
    if (k % 5 === 0) { const [lx, ly] = polar(0, cy, R * 0.66, a); const t = b.text(`tl${k}`, String(Math.round(lo + ((hi - lo) * k) / 10)), lx, ly, b.U * 0.03, { weight: 600, color: '{color.muted}' }); b.fadeIn(t, 22 + k); }
  }
  const labs = d.labels ?? [];
  const ts = beats(b, vals.length, labs.map((l) => l.split(/\s+/)[0]), 0.25, 0.6);
  vals.forEach((v, i) => {
    const frac = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    const col = vals.length > 1 ? (i === 0 ? '{color.accent3}' : '{color.accent}') : '{color.fg}';
    const nid = b.id(`nd${i}`);
    b.layers.push({ id: nid, type: 'group', anchor: 'center', props: { x: 0, y: Math.round(cy), rotation: -90 }, children: [
      { id: `${nid}_l`, type: 'rect', props: { x: 0, y: Math.round(-R * 0.4), w: Math.max(6, Math.round(R * 0.04)), h: Math.round(R * 0.8), radius: 4, fill: col } },
      { id: `${nid}_c`, type: 'ellipse', props: { w: Math.round(R * 0.12), h: Math.round(R * 0.12), fill: col } },
    ] as Layer[] });
    b.fadeIn(nid, ts[i] - 4, 6);
    b.track(nid, 'rotation', [[ts[i], -90], [ts[i] + Math.round(b.c.fps * 1.1), -90 + frac * 180]], '{motion.ease.enter}');
    const lx = vals.length > 1 ? (i === 0 ? -R * 0.55 : R * 0.55) : 0;
    b.counter(`mv${i}`, lo, v, `[n]${d.unit ?? (hi === 10 ? '/10' : '')}`, lx, cy + R * 0.22, b.U * 0.06, ts[i], { color: col === '{color.fg}' ? '{color.accent2}' : col, decimals: Number.isInteger(v) ? 0 : 1 });
    if (labs[i]) { const t = b.text(`ml${i}`, labs[i], lx, cy + R * 0.22 + b.U * 0.065, b.U * 0.034, { weight: 650, color: '{color.fg}', maxWidth: b.cw * 0.42 }); b.motion('enter.perWord', t, ts[i] + 6); }
  });
}

// ---- signal pathway ---------------------------------------------------------------------------
function signal(b: Builder, d: Diagram) {
  b.headline();
  const [top, bot] = b.band();
  const stages = (d.steps?.length ? d.steps : ['Source', 'Relay', 'Receiver']).slice(0, 6);
  const n = stages.length;
  const vertical = b.portrait;
  const span = vertical ? (bot - top) * 0.84 : b.cw * 0.86;
  const mid = vertical ? -b.cw * 0.12 : (top + bot) / 2 - (bot - top) * 0.06;
  const pos = (i: number): [number, number] => { const u = n === 1 ? 0.5 : i / (n - 1); return vertical ? [mid, (top + bot) / 2 - span / 2 + u * span] : [-span / 2 + u * span, mid]; };
  const [ax, ay] = pos(0), [zx, zy] = pos(n - 1);
  // The pathway (a gently wavy nerve line).
  let pd = '';
  const N = 60;
  for (let k = 0; k <= N; k++) { const u = k / N; const along = vertical ? ay + (zy - ay) * u : ax + (zx - ax) * u; const off = Math.sin(u * Math.PI * (n - 1) * 1.5) * b.U * 0.02; pd += `${k ? 'L' : 'M'}${f1(vertical ? ax + off : along)},${f1(vertical ? along : ay + off)}`; }
  const path = b.line('nv', pd, { stroke: '{color.muted}', width: Math.max(5, Math.round(b.U * 0.007)), opacity: 0.8 });
  b.drawOn(path, 4, Math.round(b.c.fps * 1));
  const ts = beats(b, n, stages.map((s) => s.split(/\s+/)[0]), 0.08, 0.5);
  const amps = stages.map((_, i) => d.values?.[i] ?? 1);
  stages.forEach((st, i) => {
    const [x, y] = pos(i);
    const node = b.id(`sn${i}`);
    const r = b.U * 0.07;
    b.layers.push({ id: node, type: 'group', anchor: 'center', props: { x: Math.round(x), y: Math.round(y) }, children: [
      { id: `${node}_c`, type: 'ellipse', props: { w: Math.round(r * 2), h: Math.round(r * 2), fill: '{color.card}', stroke: COLORS[i % COLORS.length], strokeWidth: 5 } },
      { id: `${node}_n`, type: 'text', props: { text: String(i + 1), size: Math.round(r * 0.8), weight: 800, color: '{color.fg}' } },
    ] as Layer[] });
    b.motion('enter.land', node, ts[i]);
    const [lx, ly, align] = vertical ? [x + r * 1.5, y, 'left'] : [x, y + r * 1.7, 'center'];
    const t = b.text(`sl${i}`, st, lx, ly, b.U * 0.034, { weight: 650, align, maxWidth: vertical ? b.cw * 0.5 : span / n * 0.95 });
    b.motion('enter.perWord', t, ts[i] + 4);
    if (amps[i] !== 1 && i > 0) { const a = b.text(`sa${i}`, `×${amps[i]}`, x + (vertical ? -r * 1.6 : 0), y + (vertical ? 0 : -r * 1.6), b.U * 0.04, { weight: 800, color: amps[i] > 1 ? '{color.accent}' : '{color.accent3}' }); b.motion('enter.land', a, ts[i] + 8); }
  });
  // Pulses travel the path, growing or shrinking with each stage's amplification.
  const tStart = ts[n - 1] + 10, lap = Math.round(b.c.fps * 1.6);
  const pulses = Math.max(1, Math.min(4, Math.floor((b.c.dur - tStart) / (lap * 0.55))));
  for (let k = 0; k < pulses; k++) {
    const id = b.id(`pu${k}`);
    const t0 = tStart + Math.round(k * lap * 0.55);
    const base = b.U * 0.035;
    b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(ax), y: Math.round(ay), w: Math.round(base), h: Math.round(base), fill: '{color.accent2}', opacity: 0 }, effects: { glow: { color: '{color.accent2}', blur: 24, opacity: 0.9, passes: 1 } } });
    b.track(id, 'opacity', [[t0, 0], [t0 + 3, 1], [t0 + lap - 3, 1], [t0 + lap, 0]], 'linear');
    b.motion('move.along', id, t0, { path: pd, dur: lap, laps: 1, ease: 'linear' });
    let acc = 1;
    const keys: [number, number][] = [[t0, 1]];
    amps.forEach((a, i) => { if (i === 0) return; acc *= a; keys.push([t0 + Math.round((lap * i) / (n - 1)), Math.max(0.3, Math.min(4, acc))]); });
    b.track(id, 'scale', keys, '{motion.ease.move}');
  }
}

export function buildDiagram(b: Builder, d: Diagram) {
  if ((d.type as string) === 'screen') return screen(b, d);
  ({ orbit, angle, rays, wave, forces, annotate, chart, graph, equation, code, flow, timeline, counter, body, meter, signal, scatter } as Record<DiagramType, (b: Builder, d: Diagram) => void>)[d.type](b, d);
}

/** A procedural graphic layer (for diagrams that need a named library drawing). */
export function libGraphic(name: string, id: string) { return makeGraphic(name, id); }
