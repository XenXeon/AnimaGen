// Shot compositions (see shotlist.ts for the catalogue) and the director that gives every scene
// a shot that fits its content without repeating the last ones. Each shot composes around x = 0
// inside the content band (Builder.band()) and times itself to the spoken words (Builder.at()).

import type { Layer } from '../schema/types.js';
import type { Builder, RecipeCtx } from './recipes.js';
import type { VideoPlan, PlanScene } from './plan.js';
import { SHOTS, shotInfo, parseShot, type ShotInfo } from './shotlist.js';

const r = Math.round;
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

// ── helpers ──────────────────────────────────────────────────────────────────────────────────

/** One time per item: on its word, in order, at least `gap` frames apart. */
function times(b: Builder, from = 0.12, to = 0.62, gap = 8): number[] {
  const items = b.c.scene.items, n = items.length;
  let prev = -99;
  return items.map((it, i) => { const t = Math.max(prev + gap, b.at(it.word, n > 1 ? from + ((to - from) * i) / (n - 1) : from)); prev = t; return t; });
}

function bodyText(b: Builder, key: string, text: string, x: number, y: number, size: number, o: { color?: string; weight?: number; maxWidth?: number; align?: string } = {}) {
  return b.text(key, text, x, y, size, { weight: o.weight ?? 600, color: o.color ?? '{color.fg}', maxWidth: o.maxWidth, align: o.align, font: b.c.look ? '{type.family.body}' : undefined });
}

/** Display type in the look's face, case, tracking and (unless a colour is given) its title colour. */
function display(b: Builder, key: string, text: string, x: number, y: number, size: number, o: { color?: string; maxWidth?: number; align?: string } = {}) {
  const id = b.text(key, text, x, y, size, { weight: b.headWeight, color: o.color, maxWidth: o.maxWidth, align: o.align });
  const hp = b.headProps;
  if (o.color) delete hp.color;
  Object.assign(b.layers[b.layers.length - 1].props, hp);
  return id;
}
/** Half-width for text pinned to an edge: the slow camera push (≈3.5%) carries edges outward. */
const edge = (b: Builder) => (b.cw / 2) * 0.93;
const dispW = (b: Builder, text: string, size: number) => b.measure(b.cap(text)!, size, { weight: b.headWeight });

function card(b: Builder, key: string, x: number, y: number, w: number, h: number, o: { fill?: string; radius?: number; rotation?: number } = {}) {
  const id = b.id(key);
  b.layers.push({ id, type: 'rect', anchor: 'center', props: { x: r(x), y: r(y), w: r(w), h: r(h), radius: o.radius ?? r(b.U * 0.022), fill: o.fill ?? '{color.card}', stroke: '{color.line}', strokeWidth: 2, ...(o.rotation ? { rotation: o.rotation } : {}) }, effects: { shadow: { color: 'rgba(0,0,0,0.28)', blur: 26, y: 10 } } });
  return id;
}

function label(b: Builder, i: number, x: number, y: number, at: number, size?: number, o: { align?: string; maxWidth?: number; color?: string } = {}) {
  const lab = b.c.scene.items[i]?.label;
  if (!lab) return null;
  const id = bodyText(b, `lb${i}`, lab, x, y, size ?? b.U * 0.04, { maxWidth: o.maxWidth ?? b.cw * 0.3, align: o.align, color: o.color });
  b.motion('enter.perWord', id, at + 5);
  return id;
}

/** Steps an element back once the next one takes focus (one hero at a time). */
function dimAt(b: Builder, id: string, at: number, to = 0.35) { b.track(id, 'opacity', [[at, 1], [at + 8, to]], '{motion.ease.cruise}'); }

/** The number in a scene: value, decimals, % flag and the unit word. */
function numberOf(b: Builder) {
  const m = /^(\d+(?:\.\d+)?)(\s*%|\s*[A-Za-z][A-Za-z ]*)?$/.exec((b.c.scene.number ?? '').replace(/,/g, '').trim());
  if (!m) return null;
  const to = Number(m[1]);
  const pct = !!m[2]?.includes('%');
  let unit = !pct && m[2] ? m[2].trim() : '';
  // "2 billion cups": the magnitude stays with the number ("2 billion"), the rest is the unit.
  const mag = /^(thousand|million|billion|trillion)\b\s*/i.exec(unit);
  const format = pct ? '[n]%' : mag ? `[n] ${mag[1].toLowerCase()}` : '[n]';
  if (mag) unit = unit.slice(mag[0].length);
  return { to, pct, unit, decimals: m[1].includes('.') ? 1 : 0, format };
}
/** Counter size that fits `maxW` once it has counted all the way up. */
function fitNum(b: Builder, nb: { to: number; format: string; decimals: number }, size: number, maxW: number) {
  const text = nb.format.replace('[n]', nb.to.toLocaleString('en-US', { minimumFractionDigits: nb.decimals, maximumFractionDigits: nb.decimals }));
  const w = b.measure(text, size, { weight: 800 });
  return w > maxW ? size * (maxW / w) : size;
}
function statLabel(b: Builder, unit: string) {
  const lab0 = b.c.scene.items[0]?.label ?? '';
  return unit && !lab0.toLowerCase().includes(unit.toLowerCase()) ? [unit, lab0].filter(Boolean).join(' · ') : lab0 || unit || b.c.scene.caption || '';
}

/** Words of the scene's key line (caption, or the first sentence). */
function keyWords(b: Builder, max = 9) {
  const s = b.c.scene;
  return (s.caption ?? s.narration.split(/[.?!]/)[0]).replace(/[.!]+$/, '').split(/\s+/).filter(Boolean).slice(0, max);
}
/** Word times in speech order, at least `gap` apart, ending by ~62% of the scene. */
function wordTimes(b: Builder, words: string[], gap = 3) {
  let prev = 0;
  return words.map((w, k) => { const t = Math.max(prev + gap, b.at(w, 0.06 + (0.56 * k) / Math.max(1, words.length - 1), 2)); prev = t; return t; });
}

// ── hero / title ─────────────────────────────────────────────────────────────────────────────

function heroPoster(b: Builder) {
  b.noHead = true;
  const s = b.c.scene;
  const [top, bot] = b.band();
  const text = s.caption ?? s.items[0]?.label ?? '';
  const words = text.split(/\s+/).filter(Boolean);
  const nl = words.length <= 2 ? words.length : words.length <= 5 ? 2 : 3;
  const lines: string[] = [];
  const per = Math.ceil(words.length / nl);
  for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(' '));
  const colW = b.portrait ? b.cw * 0.92 : b.cw * 0.6;
  let size = Math.min(b.U * (b.portrait ? 0.13 : 0.17), ((bot - top) * (b.portrait ? 0.42 : 0.8)) / (lines.length * 1.02));
  const widest = Math.max(...lines.map((l) => dispW(b, l, size)));
  if (widest > colW) size *= colW / widest;
  const lh = size * 1.02;
  const tx = -edge(b);
  const ty = b.portrait ? top + lh / 2 + b.U * 0.02 : (top + bot) / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => {
    const id = display(b, `pl${i}`, l, tx, ty + i * lh, size, { align: 'left', color: i === lines.length - 1 ? '{color.accent}' : undefined });
    b.motion('enter.maskUp', id, 3 + i * 5);
  });
  const gs = b.portrait ? b.G * 0.5 : b.U * 0.5;
  const gx = b.portrait ? b.cw * 0.12 : b.cw * 0.27, gy = b.portrait ? bot - gs * 0.78 : (top + bot) / 2 + b.U * 0.02;
  const t0 = b.at(s.items[0]?.word, 0.18);
  const g = b.graphic(0, gx, gy, gs);
  b.motion('enter.land', g, t0);
  b.float(g, t0 + 16);
  if (s.items[1]) { const g2 = b.graphic(1, gx + gs * 0.42, gy - gs * 0.38, gs * 0.36); b.motion('enter.land', g2, b.at(s.items[1].word, 0.4)); b.float(g2, t0 + 30, 1); }
  label(b, 0, gx, gy + gs * (b.portrait ? 0.56 : 0.62), t0, b.U * 0.036);
}

function heroSplit(b: Builder) {
  b.noHead = true;
  const s = b.c.scene;
  const { W, H } = b.c;
  const [top, bot] = b.band();
  const pw = b.portrait ? W : W * 0.46, ph = b.portrait ? H * 0.5 : H;
  const px = b.portrait ? 0 : -W / 2 + pw / 2 - b.cx, py = b.portrait ? -H / 2 + ph / 2 : 0;
  const panel = b.id('panel');
  b.layers.push({ id: panel, type: 'rect', anchor: 'center', props: { x: r(px), y: r(py), w: r(pw), h: r(ph), fill: '{color.accent}' } });
  b.motion('enter.slide', panel, 1, b.portrait ? { from: 'up', distance: r(ph), dur: '450ms' } : { from: 'left', distance: r(pw), dur: '450ms' });
  const gs = b.portrait ? b.U * 0.42 : b.U * 0.44;
  const gx = b.portrait ? 0 : px, gy = b.portrait ? Math.max(py + b.U * 0.04, top + gs * 0.58) : (top + bot) / 2;
  const t0 = Math.max(8, b.at(s.items[0]?.word, 0.12));
  const g = b.graphic(0, gx, gy, gs);
  b.motion('enter.land', g, t0);
  b.float(g, t0 + 16);
  const textX = b.portrait ? 0 : px + pw / 2 + (b.cw / 2 - (px + pw / 2)) / 2;
  const colW = b.portrait ? b.cw * 0.9 : b.cw / 2 - (px + pw / 2) - b.U * 0.04;
  const cap = s.caption ?? s.items[0]?.label ?? '';
  let size = b.U * 0.1;
  const w0 = dispW(b, cap, size);
  if (w0 > colW * 1.9) size *= (colW * 1.9) / w0;
  const ty = b.portrait ? H * 0.12 : (top + bot) / 2 - size * 0.4;
  const hd = display(b, 'sp', cap, textX, ty, size, { maxWidth: colW });
  b.motion('enter.blurSlide', hd, 6);
  const lab = s.items[0]?.label;
  if (lab && lab !== cap) { const l = bodyText(b, 'spl', lab, textX, ty + size * 1.5, b.U * 0.04, { color: '{color.muted}', maxWidth: colW }); b.motion('enter.perWord', l, t0 + 6); }
}

function heroFrame(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const ch = Math.min(bot - top, b.U * 0.62), cw = ch * 0.82;
  const cy = (top + bot) / 2;
  const n = Math.min(3, s.items.length);
  const tt = times(b, 0.1, 0.5, 10);
  // Extra items first, fanned behind the main card.
  for (let i = n - 1; i >= 1; i--) {
    const side = i === 1 ? -1 : 1;
    const x = side * cw * 0.55, rot = side * 9;
    const c = card(b, `bk${i}`, x, cy + ch * 0.04, cw * 0.8, ch * 0.8, { rotation: rot });
    const g = b.graphic(i, x, cy - ch * 0.05, cw * 0.48);
    const grp = b.id(`fan${i}`);
    b.layers.splice(b.layers.length - 2, 2, { id: grp, type: 'group', anchor: 'center', props: { x: 0, y: 0 }, children: b.layers.slice(-2) } as Layer);
    void c; void g;
    b.motion('enter.land', grp, tt[i]);
  }
  const c0 = card(b, 'main', 0, cy, cw, ch, { rotation: -3 });
  const g0 = b.graphic(0, 0, cy - ch * 0.1, cw * 0.62);
  const main = b.id('photo');
  const lab = s.items[0]?.label;
  const kids = b.layers.splice(b.layers.length - 2, 2);
  b.layers.push({ id: main, type: 'group', anchor: 'center', props: { x: 0, y: 0, rotation: -3 }, children: kids.map((k) => ({ ...k, props: { ...k.props, rotation: 0 } })) } as Layer);
  void c0; void g0;
  b.motion('enter.land', main, tt[0]);
  b.track(main, 'rotation', [[tt[0], -9], [tt[0] + 16, -3]], '{motion.ease.enter}');
  if (lab) { const l = bodyText(b, 'cap0', lab, 0, cy + ch * 0.36, b.U * 0.038, { maxWidth: cw * 0.86 }); b.motion('enter.perWord', l, tt[0] + 10); }
}

function heroRing(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const R = Math.min((bot - top) * 0.44, b.U * 0.3);
  const cx = b.portrait ? 0 : -b.cw * 0.14, cy = b.portrait ? top + R + b.U * 0.02 : (top + bot) / 2;
  const t0 = b.at(s.items[0]?.word, 0.14);
  const ring = b.line('ring', `M${f1(cx + R)},${f1(cy)} A${f1(R)},${f1(R)} 0 1 1 ${f1(cx - R)},${f1(cy)} A${f1(R)},${f1(R)} 0 1 1 ${f1(cx + R)},${f1(cy)}`, { stroke: '{color.accent}', width: Math.max(3, r(b.U * 0.005)) });
  b.drawOn(ring, t0 - 6, 22);
  const ticks = b.line('ticks', Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, r1 = R * 1.06, r2 = R * (i % 6 ? 1.1 : 1.15); return `M${f1(cx + Math.cos(a) * r1)},${f1(cy + Math.sin(a) * r1)} L${f1(cx + Math.cos(a) * r2)},${f1(cy + Math.sin(a) * r2)}`; }).join(' '), { stroke: '{color.muted}', width: 2, opacity: 0.6 });
  b.fadeIn(ticks, t0 + 6, 10);
  const orb = b.id('orbit');
  b.layers.push({ id: orb, type: 'group', anchor: 'center', props: { x: r(cx), y: r(cy) }, children: [0, 1, 2].map((k) => { const a = (k / 3) * Math.PI * 2; const d = r(b.U * (0.018 - k * 0.004)); return { id: `${orb}_${k}`, type: 'ellipse', props: { x: r(Math.cos(a) * R), y: r(Math.sin(a) * R), w: d, h: d, fill: k ? '{color.accent2}' : '{color.accent}' } } as Layer; }) } as Layer);
  b.fadeIn(orb, t0 + 10, 8);
  b.track(orb, 'rotation', [[t0 + 10, 0], [Math.max(t0 + 40, b.still), 160]], '{motion.ease.softInOut}');
  const g = b.graphic(0, cx, cy, R * 1.2);
  b.motion('enter.land', g, t0);
  b.float(g, t0 + 16);
  const lab = s.items[0]?.label;
  if (lab) {
    if (b.portrait) { label(b, 0, 0, cy + R * 1.35, t0 + 10, b.U * 0.05, { maxWidth: b.cw * 0.9 }); return; }
    const lx = cx + R * 1.25, ly = cy - R * 0.55;
    const ld = b.line('lead', `M${f1(cx + R * 0.72)},${f1(cy - R * 0.72)} L${f1(lx)},${f1(ly)} L${f1(lx + b.U * 0.06)},${f1(ly)}`, { stroke: '{color.fg}', width: 2 });
    b.drawOn(ld, t0 + 14, 12);
    const l = bodyText(b, 'rl', lab, lx + b.U * 0.08, ly, b.U * 0.048, { align: 'left', maxWidth: b.cw / 2 - (lx + b.U * 0.08) });
    b.motion('enter.perWord', l, t0 + 22);
  }
}

function heroIris(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const D = Math.min(bot - top, b.U * 0.66) * 0.92;
  const cy = (top + bot) / 2 - b.U * 0.03;
  const t0 = Math.max(4, b.at(s.items[0]?.word, 0.12) - 6);
  const id = b.id('iris');
  b.layers.push({ id, type: 'group', anchor: 'center', clip: true, props: { x: 0, y: r(cy) }, children: [
    { id: `${id}_m`, type: 'ellipse', props: { w: r(D), h: r(D), fill: '#000000', scale: 0.04 } },
    { id: `${id}_bg`, type: 'ellipse', props: { w: r(D), h: r(D), fill: 'radial({color.accent2}, {color.accent})' } },
  ] as Layer[] });
  b.track(`${id}_m`, 'scale', [[t0, 0.04], [t0 + 16, 1]], '{motion.ease.enter}');
  const ring = b.line('iring', `M${f1(D / 2 + 8)},${f1(cy)} A${f1(D / 2 + 8)},${f1(D / 2 + 8)} 0 1 1 ${f1(-D / 2 - 8)},${f1(cy)} A${f1(D / 2 + 8)},${f1(D / 2 + 8)} 0 1 1 ${f1(D / 2 + 8)},${f1(cy)}`, { stroke: '{color.fg}', width: 2, opacity: 0.4 });
  b.drawOn(ring, t0 + 6, 20);
  const g = b.graphic(0, 0, cy, D * 0.62);
  b.motion('enter.land', g, t0 + 8);
  b.float(g, t0 + 24);
  label(b, 0, 0, cy + D / 2 + b.U * 0.05, t0 + 12, b.U * 0.042, { maxWidth: b.cw * 0.7 });
}

function heroCallouts(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const gs = Math.min((bot - top) * 0.78, b.U * 0.5);
  const gx = b.portrait ? 0 : -b.cw * 0.16, gy = b.portrait ? top + gs * 0.55 : cy;
  const tt = times(b, 0.1, 0.55, 12);
  const g = b.graphic(0, gx, gy, gs);
  b.motion('enter.land', g, tt[0]);
  b.float(g, tt[0] + 16);
  // Callout 0: the object's own label; 1-2: small related things with their labels.
  const n = Math.min(3, s.items.length);
  for (let i = 0; i < n; i++) {
    const t = tt[i] + (i === 0 ? 10 : 0);
    const ang = [-0.55, 0.15, 0.75][i];
    const ax = gx + Math.cos(ang) * gs * 0.42, ay = gy + Math.sin(ang) * gs * 0.42;
    const ex = b.portrait ? -b.cw * 0.3 : b.cw * 0.12, ey = b.portrait ? gy + gs * 0.62 + i * Math.min(b.U * 0.13, (bot - gy - gs * 0.62) / n) : cy + (i - (n - 1) / 2) * Math.min(b.U * 0.2, (bot - top) / n);
    const dot = b.id(`cd${i}`);
    b.layers.push({ id: dot, type: 'ellipse', anchor: 'center', props: { x: r(ax), y: r(ay), w: r(b.U * 0.016), h: r(b.U * 0.016), fill: '{color.accent}', opacity: 0 } });
    b.track(dot, 'opacity', [[t, 0], [t + 4, 1]], 'linear');
    const ln = b.line(`cl${i}`, `M${f1(ax)},${f1(ay)} L${f1(ex)},${f1(ey)}`, { stroke: '{color.fg}', width: 2, opacity: 0.7 });
    b.drawOn(ln, t + 2, 10);
    let lx = ex + b.U * 0.02;
    if (i > 0) { const sg = b.graphic(i, ex + b.U * 0.06, ey, b.U * 0.1, `cg${i}`); b.motion('enter.land', sg, t + 8); lx = ex + b.U * 0.13; }
    const lab = s.items[i]?.label;
    if (lab) { const l = bodyText(b, `cl${i}t`, lab, lx, ey, b.U * 0.04, { align: 'left', maxWidth: edge(b) - lx }); b.motion('enter.perWord', l, t + 10); }
  }
}

// ── list ─────────────────────────────────────────────────────────────────────────────────────

function listCards(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const tt = times(b);
  const vert = b.portrait;
  const gap = b.U * 0.03;
  const cw = vert ? Math.min(b.cw * 0.86, b.U * 0.9) : Math.min((b.cw - gap * (n - 1)) / n, b.U * 0.42);
  const ch = vert ? Math.min(((bot - top) - gap * (n - 1)) / n, cw * 0.36) : Math.min(bot - top, cw * 1.3);
  s.items.forEach((_, i) => {
    const x = vert ? 0 : (i - (n - 1) / 2) * (cw + gap);
    const y = vert ? (top + bot) / 2 + (i - (n - 1) / 2) * (ch + gap) : (top + bot) / 2 + (i % 2 ? b.U * 0.02 : -b.U * 0.02);
    const grp = b.id(`cd${i}`);
    const rot = vert ? 0 : i % 2 ? 1.5 : -1.5;
    const cid = card(b, `cdb${i}`, 0, 0, cw, ch);
    const gsz = vert ? ch * 0.66 : Math.min(cw * 0.56, ch * 0.5);
    const gid = b.graphic(i, vert ? -cw * 0.34 : 0, vert ? 0 : -ch * 0.14, gsz);
    const lab = s.items[i].label ?? '';
    const lid = lab ? bodyText(b, `cdl${i}`, lab, vert ? -cw * 0.34 + gsz * 0.7 : 0, vert ? 0 : ch * 0.3, b.U * (vert ? 0.04 : 0.036), { maxWidth: vert ? cw * 0.56 : cw * 0.84, align: vert ? 'left' : undefined }) : null;
    const kids = b.layers.splice(b.layers.length - (lid ? 3 : 2), lid ? 3 : 2);
    void cid; void gid;
    b.layers.push({ id: grp, type: 'group', anchor: 'center', props: { x: r(x), y: r(y), rotation: rot }, children: kids } as Layer);
    b.motion('enter.land', grp, tt[i]);
  });
}

function listBento(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const gap = b.U * 0.025;
  const W = Math.min(b.cw * 0.92, (bot - top) * (b.portrait ? 0.9 : 2.1)), H = bot - top;
  const x0 = -W / 2, y0 = top;
  // Tiles as [x, y, w, h] fractions of the box: the first tile is always the biggest.
  const L: Record<number, number[][]> = {
    2: b.portrait ? [[0, 0, 1, 0.6], [0, 0.6, 1, 0.4]] : [[0, 0, 0.6, 1], [0.6, 0, 0.4, 1]],
    3: b.portrait ? [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] : [[0, 0, 0.58, 1], [0.58, 0, 0.42, 0.5], [0.58, 0.5, 0.42, 0.5]],
    4: b.portrait ? [[0, 0, 1, 0.4], [0, 0.4, 0.5, 0.3], [0.5, 0.4, 0.5, 0.3], [0, 0.7, 1, 0.3]] : [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]],
  };
  const tiles = L[Math.max(2, Math.min(4, n))];
  const tt = times(b);
  tiles.forEach(([fx, fy, fw, fh], i) => {
    const w = fw * W - gap, h = fh * H - gap;
    const x = x0 + fx * W + fw * W / 2, y = y0 + fy * H + fh * H / 2;
    const grp = b.id(`tile${i}`);
    card(b, `tb${i}`, 0, 0, w, h, { fill: i === 0 ? '{color.accent}' : '{color.card}' });
    const gsz = Math.min(w, h) * (i === 0 ? 0.6 : 0.5);
    b.graphic(i, -w / 2 + gsz * 0.62 + b.U * 0.01, -h / 2 + gsz * 0.62 + b.U * 0.01, gsz);
    const lab = s.items[i]?.label ?? '';
    const k = lab ? 3 : 2;
    if (lab) bodyText(b, `tl${i}`, lab, -w / 2 + b.U * 0.03, h / 2 - b.U * 0.05, b.U * (i === 0 ? 0.05 : 0.036), { align: 'left', maxWidth: w - b.U * 0.06, weight: 700, color: i === 0 ? '{color.ink}' : '{color.fg}' });
    const kids = b.layers.splice(b.layers.length - k, k);
    b.layers.push({ id: grp, type: 'group', anchor: 'center', props: { x: r(x), y: r(y) }, children: kids } as Layer);
    b.motion('enter.land', grp, tt[i]);
  });
}

function listNumbered(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const rowH = Math.min((bot - top) / n, b.U * 0.2);
  const numS = rowH * 0.82;
  const x0 = b.portrait ? -b.cw * 0.44 : -b.cw * 0.34;
  const tt = times(b, 0.12, 0.62, 12);
  s.items.forEach((it, i) => {
    const y = (top + bot) / 2 + (i - (n - 1) / 2) * rowH;
    const grp = b.id(`row${i}`);
    display(b, `n${i}`, String(i + 1).padStart(2, '0'), x0, y, numS, { align: 'left', color: '{color.accent}' });
    const tx = x0 + numS * 1.35;
    if (it.label) bodyText(b, `rt${i}`, it.label, tx, y, rowH * 0.34, { align: 'left', weight: 700, maxWidth: b.cw / 2 - tx - rowH });
    b.graphic(i, b.portrait ? b.cw * 0.4 : b.cw * 0.3, y, rowH * 0.7);
    const k = it.label ? 3 : 2;
    const kids = b.layers.splice(b.layers.length - k, k);
    b.layers.push({ id: grp, type: 'group', anchor: 'center', props: { x: 0, y: 0 }, children: kids } as Layer);
    b.motion('enter.slide', grp, tt[i], { from: 'left', distance: r(b.U * 0.06) });
    if (i < n - 1) dimAt(b, grp, tt[i + 1]);
  });
}

function listStack(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const ch = Math.min((bot - top) * 0.82, b.U * 0.5), cw = ch * (b.portrait ? 1.1 : 1.45);
  const cy = (top + bot) / 2;
  const tt = times(b, 0.1, 0.62, 14);
  s.items.forEach((it, i) => {
    const off = (i - (n - 1) / 2) * b.U * 0.03;
    const grp = b.id(`dk${i}`);
    card(b, `dkb${i}`, 0, 0, cw, ch);
    b.graphic(i, -cw * 0.24, 0, ch * 0.62);
    if (it.label) bodyText(b, `dkl${i}`, it.label, cw * 0.02, 0, b.U * 0.05, { align: 'left', weight: 700, maxWidth: cw * 0.44 });
    display(b, `dkn${i}`, String(i + 1), cw / 2 - b.U * 0.05, -ch / 2 + b.U * 0.06, b.U * 0.05, { color: '{color.accent}' });
    const k = it.label ? 4 : 3;
    const kids = b.layers.splice(b.layers.length - k, k);
    b.layers.push({ id: grp, type: 'group', anchor: 'center', props: { x: r(off), y: r(cy + off * 0.6), rotation: (i % 2 ? 2 : -2) }, children: kids } as Layer);
    b.motion('enter.slide', grp, tt[i], { from: 'right', distance: r(b.c.W * 0.5), dur: '420ms' });
    if (i < n - 1) dimAt(b, grp, tt[i + 1], 0.6);
  });
}

function listSpotlight(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const thumbY = bot - b.U * 0.06, th = b.U * 0.07;
  const gs = Math.min((thumbY - top) * 0.62, b.U * 0.4);
  const cy = top + (thumbY - top) * 0.44;
  const tt = times(b, 0.1, 0.66, 18);
  s.items.forEach((it, i) => {
    const grp = b.id(`sp${i}`);
    b.graphic(i, 0, 0, gs);
    if (it.label) display(b, `spl${i}`, it.label, 0, gs * 0.66, b.U * 0.06, { maxWidth: b.cw * 0.8 });
    const k = it.label ? 2 : 1;
    const kids = b.layers.splice(b.layers.length - k, k);
    b.layers.push({ id: grp, type: 'group', anchor: 'center', props: { x: 0, y: r(cy) }, children: kids } as Layer);
    b.motion('enter.land', grp, tt[i]);
    if (i < n - 1) {
      b.track(grp, 'x', [[tt[i + 1] - 6, 0], [tt[i + 1] + 4, -b.c.W * 0.7]], '{motion.ease.exit}');
      b.track(grp, 'opacity', [[tt[i + 1] - 6, 1], [tt[i + 1] + 4, 0]], '{motion.ease.exit}');
    }
    // A thumbnail row tracks where we are.
    const tx = (i - (n - 1) / 2) * th * 1.6;
    const tg = b.graphic(i, tx, thumbY, th, `th${i}`);
    b.layers.find((l) => l.id === tg)!.props.opacity = 0.35;
    b.track(tg, 'opacity', [[tt[i], 0.35], [tt[i] + 6, 1]], '{motion.ease.cruise}');
    b.track(tg, 'scale', [[tt[i], (th / 200)], [tt[i] + 8, (th / 200) * 1.25]], '{motion.ease.enter}');
  });
}

function listRadial(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const R = Math.min((bot - top) * 0.3, b.U * 0.26);
  const hub = b.id('hub');
  const hd = R * 0.62;
  b.layers.push({ id: hub, type: 'ellipse', anchor: 'center', props: { x: 0, y: r(cy), w: r(hd), h: r(hd), fill: '{color.accent}' } });
  b.motion('enter.land', hub, 4);
  const word = (s.caption ?? '').split(/\s+/).slice(-1)[0] ?? '';
  if (word) { const t = display(b, 'hubt', word, 0, cy, Math.min(hd * 0.24, (hd * 0.8) / Math.max(1, word.length * 0.55)), { color: '{color.ink}' }); b.motion('enter.land', t, 8); }
  const tt = times(b, 0.15, 0.62, 8);
  s.items.forEach((it, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const x = Math.cos(a) * R * (b.portrait ? 1 : 1.55), y = cy + Math.sin(a) * R;
    const sp = b.line(`spk${i}`, `M${f1(Math.cos(a) * hd * 0.5)},${f1(cy + Math.sin(a) * hd * 0.5)} L${f1(x - Math.cos(a) * R * 0.3)},${f1(y - Math.sin(a) * R * 0.3)}`, { stroke: '{color.line}', width: 3 });
    b.drawOn(sp, tt[i] - 6, 10);
    const g = b.graphic(i, x, y, R * 0.5);
    b.motion('enter.land', g, tt[i]);
    label(b, i, x, y + R * 0.38, tt[i], b.U * 0.034, { maxWidth: R * 1.1 });
  });
}

function listChecklist(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const rowH = Math.min((bot - top) / n, b.U * 0.17);
  const bx = b.portrait ? -b.cw * 0.42 : -b.cw * 0.3;
  const box = rowH * 0.46;
  const tt = times(b, 0.12, 0.66, 10);
  s.items.forEach((it, i) => {
    const y = (top + bot) / 2 + (i - (n - 1) / 2) * rowH;
    const sq = b.id(`bx${i}`);
    b.layers.push({ id: sq, type: 'rect', anchor: 'center', props: { x: r(bx), y: r(y), w: r(box), h: r(box), radius: r(box * 0.2), fill: 'none', stroke: '{color.fg}', strokeWidth: 3 } });
    b.fadeIn(sq, 4 + i * 3, 8);
    const ck = b.line(`ck${i}`, `M${f1(bx - box * 0.28)},${f1(y)} L${f1(bx - box * 0.06)},${f1(y + box * 0.24)} L${f1(bx + box * 0.34)},${f1(y - box * 0.3)}`, { stroke: '{color.accent}', width: Math.max(4, r(box * 0.16)) });
    b.drawOn(ck, tt[i], 8);
    const tx = bx + box * 1.2;
    if (it.label) { const l = bodyText(b, `cl${i}`, it.label, tx, y, rowH * 0.36, { align: 'left', weight: 650, maxWidth: b.cw / 2 - tx - rowH }); b.layers.find((q) => q.id === l)!.props.opacity = 0.45; b.track(l, 'opacity', [[tt[i], 0.45], [tt[i] + 6, 1]], '{motion.ease.cruise}'); b.motion('enter.perWord', l, 6 + i * 4); }
    const g = b.graphic(i, b.portrait ? b.cw * 0.4 : b.cw * 0.28, y, rowH * 0.62);
    b.motion('enter.land', g, tt[i] + 2);
  });
}

// ── steps ────────────────────────────────────────────────────────────────────────────────────

function stepsPath(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const gs = Math.min(b.U * 0.17, (bot - top) * 0.3);
  const pts: [number, number][] = s.items.map((_, i) => {
    const u = n > 1 ? i / (n - 1) : 0.5;
    return b.portrait ? [(i % 2 ? 1 : -1) * b.cw * 0.22, top + gs * 0.7 + u * (bot - top - gs * 1.6)] : [-b.cw * 0.38 + u * b.cw * 0.76, (top + bot) / 2 + (i % 2 ? 1 : -1) * (bot - top) * 0.16];
  });
  let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`;
  for (let i = 1; i < n; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const mx = (x0 + x1) / 2; d += b.portrait ? ` C${f1(x0)},${f1((y0 + y1) / 2)} ${f1(x1)},${f1((y0 + y1) / 2)} ${f1(x1)},${f1(y1)}` : ` C${f1(mx)},${f1(y0)} ${f1(mx)},${f1(y1)} ${f1(x1)},${f1(y1)}`; }
  const tt = times(b, 0.1, 0.66, 12);
  const path = b.line('route', d, { stroke: '{color.accent}', width: Math.max(4, r(b.U * 0.006)), dash: r(b.U * 0.018) });
  b.drawOn(path, tt[0], Math.max(12, tt[n - 1] - tt[0]));
  pts.forEach(([x, y], i) => {
    b.plate(x, y, gs * 1.25, tt[i]);
    const g = b.graphic(i, x, y, gs);
    b.motion('enter.land', g, tt[i]);
    const below = b.portrait ? false : i % 2 === 0;
    label(b, i, b.portrait ? x + (i % 2 ? -1 : 1) * gs * 1.5 : x, b.portrait ? y : y + (below ? 1 : -1) * gs * 0.88, tt[i], b.U * 0.036, { maxWidth: b.portrait ? b.cw * 0.34 : b.cw / n });
  });
}

function stepsStairs(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const sw = (b.cw * 0.86) / n, sh = (bot - top) * 0.62 / n;
  const x0 = -b.cw * 0.43, yb = bot - b.U * 0.02;
  const tt = times(b, 0.1, 0.66, 10);
  s.items.forEach((it, i) => {
    const x = x0 + sw * (i + 0.5), h = sh * (i + 1), y = yb - h / 2;
    const st = b.id(`st${i}`);
    b.layers.push({ id: st, type: 'rect', anchor: 'center', props: { x: r(x), y: r(y), w: r(sw - b.U * 0.012), h: r(h), radius: 6, fill: i === n - 1 ? '{color.accent}' : '{color.card}', stroke: '{color.line}', strokeWidth: 2 } });
    b.motion('enter.slide', st, tt[i] - 4, { from: 'down', distance: r(h * 0.6) });
    const gs = Math.min(sw * 0.62, (bot - top) * 0.3);
    const g = b.graphic(i, x, yb - h - gs * 0.55, gs);
    b.motion('enter.land', g, tt[i] + 2);
    if (it.label) { const l = bodyText(b, `stl${i}`, it.label, x, yb - h / 2, b.U * 0.03, { maxWidth: sw * 0.88, color: i === n - 1 ? '{color.ink}' : '{color.fg}', weight: 700 }); b.motion('enter.perWord', l, tt[i] + 6); }
  });
}

function stepsTimeline(b: Builder) {
  b.headline();
  const s = b.c.scene, n = s.items.length;
  const [top, bot] = b.band();
  const tt = times(b, 0.1, 0.66, 10);
  const vert = b.portrait;
  const ly = (top + bot) / 2, lx = -b.cw * 0.3;
  const len = vert ? bot - top - b.U * 0.1 : b.cw * 0.86;
  const a = vert ? [lx, top + b.U * 0.05] : [-len / 2, ly], z = vert ? [lx, top + b.U * 0.05 + len] : [len / 2, ly];
  const base = b.line('tl', `M${f1(a[0])},${f1(a[1])} L${f1(z[0])},${f1(z[1])}`, { stroke: '{color.line}', width: 4 });
  b.drawOn(base, 2, 18);
  const prog = b.line('tlp', `M${f1(a[0])},${f1(a[1])} L${f1(z[0])},${f1(z[1])}`, { stroke: '{color.accent}', width: 6 });
  b.layers.find((l) => l.id === prog)!.props.trim = 0;
  const gs = Math.min(b.U * 0.15, vert ? (len / n) * 0.6 : (bot - top) * 0.26);
  s.items.forEach((it, i) => {
    const u = n > 1 ? (i + 0.5) / n : 0.5;
    const x = vert ? lx : -len / 2 + u * len, y = vert ? a[1] + u * len : ly;
    b.track(prog, 'trim', [[tt[i] - 6, i ? (i - 0.5) / n : 0], [tt[i] + 2, u]], '{motion.ease.move}');
    const node = b.id(`nd${i}`);
    b.layers.push({ id: node, type: 'ellipse', anchor: 'center', props: { x: r(x), y: r(y), w: r(b.U * 0.03), h: r(b.U * 0.03), fill: '{color.accent}', stroke: '{color.bg}', strokeWidth: 4 } });
    b.motion('enter.land', node, tt[i]);
    const up = vert ? false : i % 2 === 0;
    const gx = vert ? x + b.U * 0.12 : x, gy = vert ? y : y + (up ? -1 : 1) * gs * 0.85;
    const g = b.graphic(i, gx, gy, gs);
    b.motion('enter.land', g, tt[i] + 3);
    if (it.label) { const l = bodyText(b, `tll${i}`, it.label, vert ? gx + gs * 0.7 : x, vert ? y : gy + (up ? -1 : 1) * gs * 0.72, b.U * 0.034, { align: vert ? 'left' : undefined, maxWidth: vert ? b.cw * 0.5 : len / n }); b.motion('enter.perWord', l, tt[i] + 8); }
  });
}

// ── compare ──────────────────────────────────────────────────────────────────────────────────

function compareSplit(b: Builder) {
  b.noHead = true;
  const s = b.c.scene;
  const { W, H } = b.c;
  const [top, bot] = b.band();
  const vert = b.portrait;
  const tt = times(b, 0.12, 0.5, 14);
  [0, 1].forEach((i) => {
    const pw = vert ? W : W / 2, ph = vert ? H / 2 : H;
    const px = vert ? -b.cx : (i ? W / 4 : -W / 4) - b.cx, py = vert ? (i ? H / 4 : -H / 4) : 0;
    const p = b.id(`half${i}`);
    b.layers.push({ id: p, type: 'rect', anchor: 'center', props: { x: r(px), y: r(py), w: r(pw), h: r(ph), fill: i ? '{color.bg2}' : '{color.card}', opacity: 0.9 } });
    b.motion('enter.slide', p, 1 + i * 3, vert ? { from: i ? 'down' : 'up', distance: r(ph * 0.4) } : { from: i ? 'right' : 'left', distance: r(pw * 0.4) });
    const half = (bot - top) / 2;
    const gs = vert ? Math.min(half * 0.55, b.cw * 0.5) : Math.min((bot - top) * 0.6, b.U * 0.42);
    const gx = vert ? 0 : (i ? 1 : -1) * b.cw * 0.25, gy = vert ? top + half * (i ? 1.42 : 0.42) : (top + bot) / 2 - b.U * 0.03;
    const g = b.graphic(i, gx, gy, gs);
    b.motion('enter.land', g, tt[i]);
    b.float(g, tt[i] + 16, i);
    label(b, i, gx, gy + gs * 0.66, tt[i], b.U * 0.045, { maxWidth: vert ? b.cw * 0.8 : b.cw * 0.4 });
  });
  const dv = b.line('div', vert ? `M${-W / 2},0 L${W / 2},0` : `M0,${-H / 2} L0,${H / 2}`, { stroke: '{color.fg}', width: 3, opacity: 0.8 });
  b.drawOn(dv, 6, 14);
  const vs = display(b, 'vs', 'vs', 0, vert ? 0 : (top + bot) / 2 - b.U * 0.03, b.U * 0.08, { color: '{color.accent}' });
  b.layers.find((l) => l.id === vs)!.props.stroke = '{color.bg}';
  b.layers.find((l) => l.id === vs)!.props.strokeWidth = 10;
  b.motion('enter.land', vs, Math.max(tt[1] - 6, 14), { from: 2.8, dur: '350ms' });
}

function compareWipe(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const bw = Math.min(b.cw * 0.86, (bot - top) * 1.7), bh = bot - top - b.U * 0.02;
  const tt = times(b, 0.12, 0.5, 20);
  const panel = (i: number) => {
    const id = b.id(`pn${i}`);
    const gs = Math.min(bh * 0.6, bw * 0.4);
    const kids: Layer[] = [{ id: `${id}_bg`, type: 'rect', props: { w: r(bw), h: r(bh), radius: r(b.U * 0.02), fill: i ? '{color.bg2}' : '{color.card}' } }];
    b.graphic(i, 0, -bh * 0.06, gs);
    kids.push(b.layers.pop()!);
    if (s.items[i]?.label) { bodyText(b, `pnl${i}`, s.items[i].label!, 0, bh * 0.36, b.U * 0.042, { maxWidth: bw * 0.8, weight: 700 }); kids.push(b.layers.pop()!); }
    const tag = bodyText(b, `pnt${i}`, i ? 'after' : 'before', -bw / 2 + b.U * 0.07, -bh / 2 + b.U * 0.045, b.U * 0.03, { color: '{color.muted}', weight: 700 });
    kids.push(b.layers.pop()!); void tag;
    return { id, kids };
  };
  const A = panel(0);
  b.layers.push({ id: A.id, type: 'group', anchor: 'center', props: { x: 0, y: r(cy) }, children: A.kids } as Layer);
  b.motion('enter.land', A.id, tt[0]);
  const B = panel(1);
  const clip = b.id('wipe');
  b.layers.push({ id: clip, type: 'group', anchor: 'center', clip: true, props: { x: 0, y: r(cy) }, children: [
    { id: `${clip}_m`, type: 'rect', props: { x: r(-bw), w: r(bw), h: r(bh + 4), fill: '#000' } },
    { id: B.id, type: 'group', props: { x: 0, y: 0 }, children: B.kids },
  ] as Layer[] });
  b.track(`${clip}_m`, 'x', [[tt[1] - 4, -bw], [tt[1] + 16, 0]], '{motion.ease.softInOut}');
  const bar = b.id('wbar');
  b.layers.push({ id: bar, type: 'rect', anchor: 'center', props: { x: r(-bw / 2), y: r(cy), w: 6, h: r(bh + 20), fill: '{color.accent}', opacity: 0 } });
  b.track(bar, 'x', [[tt[1] - 4, -bw / 2], [tt[1] + 16, bw / 2]], '{motion.ease.softInOut}');
  b.track(bar, 'opacity', [[tt[1] - 4, 0], [tt[1] - 2, 1], [tt[1] + 14, 1], [tt[1] + 18, 0]], 'linear');
}

function compareScale(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const tt = times(b, 0.12, 0.5, 14);
  const L = b.cw * 0.6, fy = bot - b.U * 0.04, by = top + (bot - top) * 0.42;
  const fl = b.line('fulc', `M${f1(-b.U * 0.06)},${f1(fy)} L0,${f1(by)} L${f1(b.U * 0.06)},${f1(fy)} Z`, { stroke: '{color.fg}', width: 3, fill: '{color.card}' });
  b.fadeIn(fl, 2, 8);
  const beam = b.id('beam');
  const gs = Math.min(b.U * 0.24, (by - top) * 1.1);
  const kids: Layer[] = [{ id: `${beam}_l`, type: 'rect', props: { w: r(L), h: r(b.U * 0.014), radius: 4, fill: '{color.fg}' } }];
  [0, 1].forEach((i) => {
    const x = (i ? 1 : -1) * L / 2;
    kids.push({ id: `${beam}_p${i}`, type: 'rect', props: { x: r(x), y: r(-b.U * 0.015), w: r(gs * 1.2), h: r(b.U * 0.012), radius: 4, fill: '{color.accent}' } });
    b.graphic(i, x, -gs * 0.56, gs, `bg${i}`);
    kids.push(b.layers.pop()!);
  });
  b.layers.push({ id: beam, type: 'group', anchor: 'center', props: { x: 0, y: r(by) }, children: kids } as Layer);
  b.motion('enter.land', beam, tt[0]);
  b.track(beam, 'rotation', [[tt[1], 0], [tt[1] + 24, 7]], '{motion.ease.softLand}');
  [0, 1].forEach((i) => label(b, i, (i ? 1 : -1) * L / 2, by + b.U * 0.08 + (i ? 1 : -1) * L * 0.06, tt[i], b.U * 0.04, { maxWidth: L * 0.5 }));
}

function compareVersus(b: Builder) {
  b.headline();
  const s = b.c.scene;
  const [top, bot] = b.band();
  const cy = (top + bot) / 2 - b.U * 0.03;
  const gs = Math.min((bot - top) * 0.62, b.U * 0.42);
  const tt = times(b, 0.12, 0.45, 10);
  const vert = b.portrait;
  [0, 1].forEach((i) => {
    const x = vert ? 0 : (i ? 1 : -1) * b.cw * 0.27, y = vert ? cy + (i ? 1 : -1) * gs * 0.62 : cy;
    const g = b.graphic(i, x, y, vert ? gs * 0.7 : gs);
    b.motion('enter.slide', g, tt[i], { from: vert ? (i ? 'down' : 'up') : (i ? 'right' : 'left'), distance: r(b.c.W * 0.5), dur: '320ms', ease: '{motion.ease.crashIn}' });
    b.motion('accent.pop', g, tt[i] + 10);
    if (!vert) label(b, i, x, y + gs * 0.66, tt[i], b.U * 0.045, { maxWidth: b.cw * 0.4 });
  });
  const vs = display(b, 'vs', 'vs', 0, cy, b.U * 0.13, { color: '{color.accent}' });
  b.motion('enter.land', vs, tt[1] + 8, { from: 3.2, dur: '300ms' });
  const fl = b.id('flash');
  b.layers.push({ id: fl, type: 'ellipse', anchor: 'center', props: { x: 0, y: r(cy), w: r(b.U * 0.5), h: r(b.U * 0.5), fill: 'radial({color.accent2}/80, {color.accent2}/0)', opacity: 0 } });
  b.track(fl, 'opacity', [[tt[1] + 9, 0], [tt[1] + 11, 1], [tt[1] + 22, 0]], 'linear');
}

// ── stat ─────────────────────────────────────────────────────────────────────────────────────

function statDots(b: Builder) {
  b.headline();
  const nb = numberOf(b);
  if (!nb) return statPoster(b);
  const [top, bot] = b.band();
  const tN = Math.max(6, b.at(b.c.scene.items[0]?.word, 0.15));
  const side = b.portrait ? Math.min(b.cw * 0.8, (bot - top) * 0.6) : Math.min((bot - top) * 0.92, b.cw * 0.42);
  const gx = b.portrait ? 0 : b.cw * 0.2, gy = b.portrait ? bot - side / 2 - b.U * 0.02 : (top + bot) / 2;
  const step = side / 10, rr = step * 0.34;
  const lit = nb.pct ? Math.max(0, Math.min(100, Math.round(nb.to))) : 100;
  const dots = (from: number, to: number) => { let d = ''; for (let k = from; k < to; k++) { const cx = gx - side / 2 + step * (k % 10 + 0.5), cy = gy - side / 2 + step * (Math.floor(k / 10) + 0.5); d += `M${f1(cx + rr)},${f1(cy)} A${f1(rr)},${f1(rr)} 0 1 0 ${f1(cx - rr)},${f1(cy)} A${f1(rr)},${f1(rr)} 0 1 0 ${f1(cx + rr)},${f1(cy)} `; } return d; };
  const all = b.line('dall', dots(0, 100), { stroke: 'none', width: 0, fill: '{color.line}' });
  b.fadeIn(all, 4, 10);
  // Lit dots fill row by row while the number counts.
  for (let row = 0; row * 10 < lit; row++) {
    const id = b.line(`dl${row}`, dots(row * 10, Math.min(lit, row * 10 + 10)), { stroke: 'none', width: 0, fill: '{color.accent}' });
    b.fadeIn(id, tN + Math.round((row * 30) / Math.max(1, Math.ceil(lit / 10))), 4);
  }
  const nx = b.portrait ? 0 : -b.cw * 0.22, ny = b.portrait ? top + b.U * 0.12 : (top + bot) / 2 - b.U * 0.04;
  const size = fitNum(b, nb, b.U * (b.portrait ? 0.16 : 0.15), b.portrait ? b.cw * 0.85 : b.cw * 0.4);
  b.counter('num', 0, nb.to, nb.format, nx, ny, size, tN, { color: '{color.accent}', decimals: nb.decimals, dur: 32 });
  const lab = statLabel(b, nb.unit);
  if (lab) { const l = bodyText(b, 'nl', lab, nx, ny + size * 0.85, b.U * 0.042, { color: '{color.muted}', maxWidth: b.portrait ? b.cw * 0.8 : b.cw * 0.4 }); b.motion('enter.perWord', l, tN + 10); }
}

function statBar(b: Builder) {
  b.headline();
  const nb = numberOf(b);
  if (!nb) return statPoster(b);
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const tN = Math.max(6, b.at(b.c.scene.items[0]?.word, 0.15));
  const vert = b.portrait;
  const size = fitNum(b, nb, b.U * 0.16, vert ? b.cw * 0.85 : b.cw * 0.4);
  const nx = vert ? 0 : -b.cw * 0.25, ny = vert ? cy - b.U * 0.12 : cy - b.U * 0.03;
  b.counter('num', 0, nb.to, nb.format, nx, ny, size, tN, { color: '{color.accent}', decimals: nb.decimals, dur: 34 });
  const bw = vert ? b.cw * 0.84 : b.cw * 0.44, bh = b.U * 0.05;
  const bx = vert ? 0 : b.cw * 0.24, by = vert ? cy + b.U * 0.08 : cy - b.U * 0.03;
  const tr = b.id('track');
  b.layers.push({ id: tr, type: 'rect', anchor: 'center', props: { x: r(bx), y: r(by), w: r(bw), h: r(bh), radius: r(bh / 2), fill: '{color.line}' } });
  b.fadeIn(tr, tN - 4, 8);
  const frac = nb.pct ? Math.max(0.03, Math.min(1, nb.to / 100)) : 1;
  const fill = b.line('fillbar', `M${f1(bx - bw / 2 + bh / 2)},${f1(by)} L${f1(bx - bw / 2 + bh / 2 + (bw - bh) * frac)},${f1(by)}`, { stroke: '{color.accent}', width: r(bh) });
  b.layers.find((l) => l.id === fill)!.props.trim = 0;
  b.track(fill, 'trim', [[tN, 0], [tN + 34, 1]], '{motion.ease.enter}');
  const lab = statLabel(b, nb.unit);
  if (lab) { const l = bodyText(b, 'nl', lab, vert ? 0 : bx, by + b.U * 0.08, b.U * 0.042, { color: '{color.muted}', maxWidth: bw }); b.motion('enter.perWord', l, tN + 10); }
}

function statRing(b: Builder) {
  b.headline();
  const nb = numberOf(b);
  if (!nb) return statPoster(b);
  const [top, bot] = b.band();
  const cy = (top + bot) / 2 - b.U * 0.02;
  const R = Math.min((bot - top) * 0.4, b.U * 0.28);
  const tN = Math.max(6, b.at(b.c.scene.items[0]?.word, 0.15));
  const circle = `M0,${f1(cy - R)} A${f1(R)},${f1(R)} 0 1 1 0,${f1(cy + R)} A${f1(R)},${f1(R)} 0 1 1 0,${f1(cy - R)}`;
  const bg = b.line('rbg', circle, { stroke: '{color.line}', width: r(R * 0.12) });
  b.fadeIn(bg, tN - 6, 8);
  const arc = b.line('rarc', circle, { stroke: '{color.accent}', width: r(R * 0.12) });
  b.layers.find((l) => l.id === arc)!.props.trim = 0;
  b.track(arc, 'trim', [[tN, 0], [tN + 36, nb.pct ? Math.max(0.02, Math.min(1, nb.to / 100)) : 1]], '{motion.ease.enter}');
  b.counter('num', 0, nb.to, nb.format, 0, cy, fitNum(b, nb, R * 0.42, R * 1.5), tN, { color: '{color.fg}', decimals: nb.decimals, dur: 36 });
  const lab = statLabel(b, nb.unit);
  if (lab) { const l = bodyText(b, 'nl', lab, 0, cy + R + b.U * 0.07, b.U * 0.042, { color: '{color.muted}', maxWidth: b.cw * 0.7 }); b.motion('enter.perWord', l, tN + 10); }
}

function statPoster(b: Builder) {
  b.noHead = true;
  const s = b.c.scene;
  const nb = numberOf(b);
  const [top, bot] = b.band();
  const tN = Math.max(6, b.at(s.items[0]?.word, 0.15));
  const text = nb ? nb.format.replace('[n]', nb.to.toLocaleString('en-US')) : (s.number ?? s.caption ?? '');
  let size = Math.min((bot - top) * 0.62, b.U * 0.5);
  const w = dispW(b, text, size);
  if (w > b.cw * 0.86) size *= (b.cw * 0.86) / w;
  const cy = (top + bot) / 2 + size * 0.12;
  if (nb) b.counter('num', 0, nb.to, nb.format, 0, cy, size, tN, { color: '{color.accent}', decimals: nb.decimals, dur: 30, weight: b.headWeight });
  else { const t = display(b, 'num', text, 0, cy, size, { color: '{color.accent}' }); b.motion('enter.land', t, tN, { from: 2.2 }); }
  const lab = s.caption ?? statLabel(b, nb?.unit ?? '');
  if (lab) { const l = bodyText(b, 'cap', lab, -edge(b), cy - size * 0.62, b.U * 0.045, { align: 'left', weight: 700, maxWidth: b.cw * 0.7 }); b.motion('enter.perWord', l, 4); }
  const sub = statLabel(b, nb?.unit ?? '');
  if (sub && sub !== lab) { const l2 = bodyText(b, 'sub', sub, edge(b), cy + size * 0.62, b.U * 0.04, { align: 'right', color: '{color.muted}', maxWidth: b.cw * 0.6 }); b.motion('enter.perWord', l2, tN + 12); }
}

// ── statement ────────────────────────────────────────────────────────────────────────────────

function statementFlash(b: Builder) {
  b.noHead = true;
  const words = keyWords(b, 8);
  const n = words.length;
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const tt = wordTimes(b, words, 4);
  words.forEach((w, k) => {
    const last = k === n - 1;
    let size = Math.min(b.U * (last ? 0.24 : 0.18), (bot - top) * 0.5);
    const ww = dispW(b, w, size);
    if (ww > b.cw * 0.9) size *= (b.cw * 0.9) / ww;
    const id = display(b, `fw${k}`, w, 0, cy, size, last ? { color: '{color.accent}' } : {});
    if (!last) b.layers.find((l) => l.id === id)!.props.opacity = 0;
    if (last) b.motion('enter.land', id, tt[k], { from: 2.2, dur: '420ms' });
    else {
      b.track(id, 'opacity', [[tt[k], 0], [tt[k] + 1, 1], [tt[k + 1] - 1, 1], [tt[k + 1], 0]], 'linear');
      b.track(id, 'scale', [[tt[k], 1.12], [tt[k + 1], 1]], '{motion.ease.glide}');
    }
  });
}

function statementMarker(b: Builder) {
  b.noHead = true;
  const words = keyWords(b, 12);
  const n = words.length;
  const [top, bot] = b.band();
  const perLine = n <= 3 ? n : n <= 6 ? Math.ceil(n / 2) : Math.ceil(n / 3);
  const lines: string[][] = [];
  for (let i = 0; i < n; i += perLine) lines.push(words.slice(i, i + perLine));
  let size = Math.min(b.U * 0.11, ((bot - top) * 0.7) / (lines.length * 1.2));
  const space = () => dispW(b, ' ', size);
  const lineW = (ln: string[]) => ln.reduce((a, w) => a + dispW(b, w, size), 0) + space() * (ln.length - 1);
  const widest = Math.max(...lines.map(lineW));
  if (widest > b.cw * 0.86) size *= (b.cw * 0.86) / widest;
  const lh = size * 1.25;
  const x0 = -Math.min(edge(b), Math.max(...lines.map(lineW)) / 2);
  const y0 = (top + bot) / 2 - ((lines.length - 1) * lh) / 2;
  const tt = wordTimes(b, words, 3);
  let k = 0;
  lines.forEach((ln, li) => {
    let x = x0;
    ln.forEach((w) => {
      const ww = dispW(b, w, size);
      const last = k === n - 1;
      if (last) {
        // The highlighter: a thick stroke that sweeps behind the payoff word.
        const mk = b.line('mark', `M${f1(x - size * 0.08)},${f1(y0 + li * lh + size * 0.06)} L${f1(x + ww + size * 0.08)},${f1(y0 + li * lh + size * 0.06)}`, { stroke: '{color.accent2}', width: r(size * 0.62), cap: 'butt', opacity: 0.55 });
        b.drawOn(mk, tt[k] + 4, 10);
      }
      const id = display(b, `mw${k}`, w, x + ww / 2, y0 + li * lh, size);
      b.motion('enter.blurSlide', id, tt[k]);
      x += ww + space();
      k++;
    });
  });
}

function statementSplit(b: Builder) {
  b.noHead = true;
  const words = keyWords(b, 12);
  const n = words.length;
  const [top, bot] = b.band();
  const cut = n <= 1 ? 0 : Math.max(1, n - (n > 5 ? 2 : 1));
  const setup = words.slice(0, cut).join(' '), payoff = words.slice(cut).join(' ');
  const tt = wordTimes(b, words, 3);
  if (setup) {
  const s1 = bodyText(b, 'setup', setup, -edge(b), top + b.U * 0.1, b.U * 0.055, { align: 'left', weight: 600, maxWidth: b.cw * 0.6, color: '{color.muted}' });
  b.motion('enter.perWord', s1, tt[0]);
  }
  let size = Math.min(b.U * 0.26, (bot - top) * 0.45);
  const w = dispW(b, payoff, size);
  if (w > b.cw * 0.86) size *= (b.cw * 0.86) / w;
  const p = display(b, 'payoff', payoff, edge(b), bot - size * 0.62, size, { align: 'right', color: '{color.accent}' });
  b.motion('enter.land', p, tt[cut], { from: 1.8, dur: '450ms' });
  const rule = b.line('srule', `M${f1(-edge(b))},${f1(top + b.U * 0.17)} L${f1(-b.cw * 0.1)},${f1(top + b.U * 0.17)}`, { stroke: '{color.accent}', width: 4 });
  b.drawOn(rule, (tt[0] ?? 2) + 6, 14);
}

// ── ending ───────────────────────────────────────────────────────────────────────────────────

function endingFrame(b: Builder) {
  b.noHead = true;
  const s = b.c.scene;
  const [top, bot] = b.band();
  const fw = b.cw * (b.portrait ? 0.9 : 0.72), fh = (bot - top) * 0.82;
  const cy = (top + bot) / 2;
  const fr = b.line('frame', `M${f1(-fw / 2)},${f1(cy - fh / 2)} L${f1(fw / 2)},${f1(cy - fh / 2)} L${f1(fw / 2)},${f1(cy + fh / 2)} L${f1(-fw / 2)},${f1(cy + fh / 2)} Z`, { stroke: '{color.accent}', width: 3 });
  b.drawOn(fr, 2, 26);
  const gs = fh * 0.38;
  const g = b.graphic(0, 0, cy - fh * 0.16, gs);
  b.motion('enter.land', g, 8);
  const cap = s.caption ?? s.items[0]?.label ?? '';
  let size = b.U * 0.085;
  const w = dispW(b, cap, size);
  if (w > fw * 0.86) size *= (fw * 0.86) / w;
  const t = display(b, 'take', cap, 0, cy + fh * 0.22, size);
  b.motion('enter.blurSlide', t, 14);
}

// ── registry, director, beats ────────────────────────────────────────────────────────────────

export const SHOT_BUILD: Record<string, (b: Builder) => void> = {
  'hero.poster': heroPoster, 'hero.split': heroSplit, 'hero.frame': heroFrame, 'hero.ring': heroRing, 'hero.iris': heroIris, 'hero.callouts': heroCallouts,
  'list.cards': listCards, 'list.bento': listBento, 'list.numbered': listNumbered, 'list.stack': listStack, 'list.spotlight': listSpotlight, 'list.radial': listRadial, 'list.checklist': listChecklist,
  'steps.path': stepsPath, 'steps.stairs': stepsStairs, 'steps.timeline': stepsTimeline,
  'compare.split': compareSplit, 'compare.wipe': compareWipe, 'compare.scale': compareScale, 'compare.versus': compareVersus,
  'stat.dots': statDots, 'stat.bar': statBar, 'stat.ring': statRing, 'stat.poster': statPoster,
  'statement.flash': statementFlash, 'statement.marker': statementMarker, 'statement.split': statementSplit,
  'ending.frame': endingFrame,
};

function rng(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function fits(sh: ShotInfo, s: PlanScene, portrait: boolean) {
  const fam = s.layout === 'title' && !s.items.length ? 'statement' : s.layout;
  if (!sh.family.includes(fam as never)) return false;
  if (sh.needsNumber && !s.number) return false;
  if (portrait && sh.portrait === false) return false;
  // Type-only shots ignore items (they set the caption); the rest need their item count.
  if (sh.items[1] === 0) return ['statement', 'title', 'ending'].includes(fam) && !!(s.caption || s.narration);
  if (s.items.length < sh.items[0] || s.items.length > sh.items[1]) return false;
  if (portrait && sh.portrait === false) return false;
  return true;
}

/**
 * Gives every scene without a shot one that fits its content: never the same shot as the
 * last three scenes, rarely the same shape as the previous scene, the newer shots preferred,
 * and long scenes sometimes open with a kinetic-type beat before the content ("a > b").
 */
export function assignShots(plan: VideoPlan, seed: number, portrait = false) {
  const rnd = rng(seed);
  const used = new Map<string, number>();
  const recent: string[] = [];
  let prevShape = '';
  plan.scenes.forEach((s, i) => {
    if (s.diagram || s.outro) { prevShape = 'diagram'; return; }
    const given = parseShot(s.shot);
    if (given.length) { given.forEach((g) => used.set(g, (used.get(g) ?? 0) + 1)); recent.unshift(...given); prevShape = shotInfo(given[given.length - 1])!.shape; return; }
    const cands = SHOTS.filter((sh) => fits(sh, s, portrait) && !recent.slice(0, 3).includes(sh.id));
    const pool = cands.length ? cands : SHOTS.filter((sh) => fits(sh, s, portrait));
    if (!pool.length) return;
    const score = (sh: ShotInfo) => rnd() - (used.get(sh.id) ?? 0) * 0.9 - (sh.shape === prevShape ? 0.6 : 0) - (sh.classic ? 0.35 : 0);
    const pick = pool.map((sh) => ({ sh, v: score(sh) })).sort((a, b2) => b2.v - a.v)[0].sh;
    let shot = pick.id;
    // A kinetic-type beat before the content, on some longer scenes with something to say.
    const words = s.narration.split(/\s+/).length;
    const fam = pick.family[0];
    if (i > 0 && words >= 18 && s.caption && !['statement', 'stat', 'title', 'ending'].includes(fam) && rnd() < 0.3) {
      const intro = ['statement.flash', 'statement.marker'].filter((x) => !recent.slice(0, 3).includes(x));
      if (intro.length) shot = `${intro[Math.floor(rnd() * intro.length)]} > ${shot}`;
    }
    s.shot = shot;
    parseShot(shot).forEach((g) => { used.set(g, (used.get(g) ?? 0) + 1); recent.unshift(g); });
    prevShape = pick.shape;
  });
  return plan;
}

/**
 * Runs a scene's shot(s). A single shot draws straight into `b`; two beats split the scene at
 * a spoken word about a third of the way in, each drawn in its own group so they never overlap.
 */
export function runShot(b: Builder, shot: string, legacy: (b: Builder, id: string) => boolean, make: (c: RecipeCtx) => Builder) {
  const ids = parseShot(shot);
  if (!ids.length) return false;
  if (ids.length === 1) return drawOne(b, ids[0], legacy);
  const c = b.c;
  const target = Math.round(c.dur * 0.36);
  const w = c.words.find((x) => x.f0 >= target);
  const cut = Math.max(Math.round(c.fps * 1.4), Math.min(Math.round(c.dur * 0.5), w ? w.f0 - 2 : target));
  const windows: [number, number][] = [[0, cut], [cut, c.dur]];
  ids.forEach((id, k) => {
    const [t0, t1] = windows[k];
    const sub = make({ ...c, sid: `${c.sid}${k ? 'b' : 'a'}`, dur: t1 - t0, words: c.words.filter((x) => x.f0 >= t0 - 2 && x.f0 < t1).map((x) => ({ ...x, f0: x.f0 - t0, f1: x.f1 - t0 })) });
    // The first beat (kinetic type) speaks the caption; the second keeps the headline.
    if (k === 0) sub.noHead = true;
    drawOne(sub, id, legacy);
    for (const m of sub.motions) { m.at = (typeof m.at === 'number' ? m.at : 0) + t0; b.motions.push(m); }
    for (const [key, ks] of Object.entries(sub.tracks)) b.tracks[key] = [...(b.tracks[key] ?? []), ...ks.map((q) => ({ ...q, f: q.f + t0 }))].sort((x, y) => x.f - y.f);
    const gid = `${sub.id('beat')}${k}`;
    b.layers.push({ id: gid, type: 'group', anchor: 'center', props: { x: 0, y: 0, opacity: k ? 0 : 1 }, children: sub.layers } as Layer);
    b.tracks[`${gid}.opacity`] = k ? [{ f: t0 - 1, v: 0, ease: 'linear' }, { f: t0, v: 1, ease: 'linear' }] : [{ f: t1 - 1, v: 1, ease: 'linear' }, { f: t1, v: 0, ease: 'linear' }];
  });
  return true;
}

function drawOne(b: Builder, id: string, legacy: (b: Builder, id: string) => boolean) {
  const fn = SHOT_BUILD[id];
  if (fn) { fn(b); return true; }
  return legacy(b, id);
}
