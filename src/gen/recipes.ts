// Scene recipes: turn one plan scene into real layers + motions. Layout adapts to
// the frame shape; every entrance is timed to the narration (the word that
// mentions the thing), secondary motion is offset, idle things float, and each
// layout has its own choreography (interactions actually interact).
import type { Keyframe, Layer, MotionInstance, Scene } from '../schema/types.js';
import { runShot } from './shots.js';
import { backdrop, lookBackground, type Look } from './direction.js';
import type { PlanScene, ActionId } from './plan.js';
import { arrowPath, makeGraphic, tokenColor as T } from './graphics.js';
import { buildDiagram } from './diagrams.js';
import { zones } from '../core/layoutzones.js';
import { outro } from './outro.js';

export interface WordT { text: string; f0: number; f1: number }
export interface RecipeCtx {
  scene: PlanScene;
  sid: string;
  index: number;
  count: number;
  W: number; H: number;
  fps: number;
  dur: number; // frames
  /** Spoken words, scene-relative frames (empty without a voiceover). */
  words: WordT[];
  /** Resolved graphic per item: a group layer drawn in a 200px box. */
  graphics: Layer[];
  dark: boolean;
  /** Reserve the bottom band for captions. */
  captions: boolean;
  /** Safe-area insets as fractions [top, right, bottom, left] (vertical formats keep clear of app UI). */
  safe: [number, number, number, number];
  /** Text width in px (real font metrics when available). */
  measure?: (text: string, size: number, o?: { weight?: number; font?: string; italic?: boolean }) => number;
  /** A presenter stands beside the content (its strip is already removed from `safe`). */
  presenter?: boolean;
  /** The video's art direction (fonts, backdrop, finish); absent = the classic look. */
  look?: Look;
  /** Per-video seed, so the same look varies between videos. */
  seed?: number;
}
export interface RecipeOut { layers: Layer[]; motions: MotionInstance[]; tracks: Record<string, Keyframe[]>; transitionIn?: Scene['transitionIn']; background: Scene['background'] }

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '');

export class Builder {
  layers: Layer[] = [];
  motions: MotionInstance[] = [];
  tracks: Record<string, Keyframe[]> = {};
  private n = 0;
  /** Set by full-frame shots (posters, kinetic type): the content band starts at the top. */
  noHead = false;
  constructor(public c: RecipeCtx) {}
  id(k: string) { return `${this.c.sid}_${k}`; }
  get U() { return Math.min(this.c.W, this.c.H); }
  get portrait() { return this.c.H > this.c.W * 1.1; }
  /** Usable width inside the safe area. Layouts are composed around x = 0 and shifted by cx afterwards. */
  get cw() { const [, r, , l] = this.c.safe; return this.c.W * (1 - l - r); }
  get cx() { const [, r, , l] = this.c.safe; return Math.round((this.c.W * (l - r)) / 2); }
  /** y of the headline (just inside the top of the safe area). */
  /** Headline font size and how many lines it wraps to (two-line headlines push content down). */
  get headSize() { return this.U * (this.portrait ? 0.062 : 0.068); }
  get headLines() { const cap = this.cap(this.c.scene.caption); return cap && this.measure(cap, this.headSize, { weight: this.headWeight }) > this.cw * 0.95 ? 2 : 1; }
  get headWeight() { return this.c.look?.type.headWeight ?? 750; }
  /** Title text as measured in the look's case (drawn via the `case` style, stored as written). */
  cap(t?: string) { return t && this.c.look?.type.upper ? t.toUpperCase() : t; }
  /** Extra props for display type: tracking and a gradient (metallic) colour. */
  get headProps(): Record<string, number | string> { const t = this.c.look?.type; return { ...(t?.upper ? { case: 'upper' } : {}), ...(t?.tracking ? { letterSpacing: +(t.tracking * this.headSize).toFixed(1) } : {}), ...(t?.headColor ? { color: t.headColor } : {}) }; }
  get headY() { return -this.c.H / 2 + this.c.H * this.c.safe[0] + this.headSize * (this.headLines === 2 ? 1.6 : 1.0); }
  /** Unit for illustration sizes: on tall frames, sized from the real content area, not the short side. */
  get G() { if (!this.portrait) return this.U; const [t, bt] = this.band(); return Math.min(this.cw * 1.12, (bt - t) * 0.82); }
  /** Content band (centre-relative y range) between headline and captions. */
  band(): [number, number] {
    const H = this.c.H;
    // Diagrams always draw a headline, even on the first or last scene.
    const hasHead = !this.noHead && !!this.c.scene.caption && ((this.c.scene.layout !== 'title' && this.c.scene.layout !== 'ending') || !!this.c.scene.diagram);
    const top = hasHead ? this.headY + this.headSize * (this.headLines === 2 ? 1.2 : 0.7) + this.U * 0.035 : -H / 2 + H * this.c.safe[0] + this.U * 0.03;
    const z = zones(this.c.W, H, this.c.safe, this.c.captions);
    const bot = z.caption.top - this.U * 0.02;
    return [top, bot];
  }

  /** Raw keyframes for any prop (draw-on trim, counters, bar heights…). */
  track(id: string, prop: string, keys: [number, number][], ease = '{motion.ease.move}') {
    const k = this.tracks[`${id}.${prop}`] ?? [];
    for (const [f, v] of keys) k.push({ f: Math.max(0, Math.round(f)), v, ease });
    k.sort((a, b) => a.f - b.f);
    this.tracks[`${id}.${prop}`] = k;
  }
  /** Width of a text run in px. */
  measure(text: string, size: number, o: { weight?: number; font?: string; italic?: boolean } = {}) {
    return this.c.measure ? this.c.measure(text, size, o) : text.length * size * 0.55;
  }
  /** A stroked path (absolute centre-relative coordinates in `d`). */
  line(key: string, d: string, o: { stroke?: string; width?: number; dash?: number; opacity?: number; fill?: string; cap?: string } = {}): string {
    const id = this.id(key);
    this.layers.push({ id, type: 'path', anchor: 'center', props: { x: 0, y: 0, d, fill: o.fill ?? 'none', stroke: o.stroke ?? '{color.fg}', strokeWidth: o.width ?? Math.max(2, Math.round(this.U * 0.004)), lineCap: o.cap ?? 'round', lineJoin: 'round', ...(o.dash ? { dash: o.dash } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) } });
    return id;
  }
  /** Reveals a stroke along its length from frame `at` over `dur` frames. */
  drawOn(id: string, at: number, dur = 18) {
    const l = this.layers.find((x) => x.id === id);
    if (l) l.props.trim = 0;
    this.track(id, 'trim', [[at, 0], [at + dur, 1]], '{motion.ease.move}');
  }
  /** A line with an arrowhead that draws on, then the head pops. */
  arrow(key: string, x1: number, y1: number, x2: number, y2: number, at: number, o: { stroke?: string; width?: number; dur?: number; head?: number } = {}) {
    const w = o.width ?? Math.max(3, Math.round(this.U * 0.005));
    const hs = o.head ?? w * 3.2;
    const a = Math.atan2(y2 - y1, x2 - x1);
    const ex = x2 - Math.cos(a) * hs * 0.6, ey = y2 - Math.sin(a) * hs * 0.6;
    const ln = this.line(key, `M${f1(x1)},${f1(y1)} L${f1(ex)},${f1(ey)}`, { stroke: o.stroke, width: w });
    this.drawOn(ln, at, o.dur ?? 14);
    const hid = this.id(`${key}h`);
    const p = (r: number, t: number): [number, number] => [x2 + Math.cos(a + t) * r, y2 + Math.sin(a + t) * r];
    const [ax, ay] = p(0, 0), [bx, by] = p(hs, Math.PI - 0.45), [cx2, cy2] = p(hs, Math.PI + 0.45);
    this.layers.push({ id: hid, type: 'path', anchor: 'center', props: { x: 0, y: 0, d: `M${f1(ax)},${f1(ay)} L${f1(bx)},${f1(by)} L${f1(cx2)},${f1(cy2)} Z`, fill: o.stroke ?? '{color.fg}', opacity: 0 } });
    this.track(hid, 'opacity', [[at + (o.dur ?? 14) - 3, 0], [at + (o.dur ?? 14) + 1, 1]], 'linear');
    return ln;
  }
  /** A number that counts from `from` to `to` (format like "{n}%"). */
  counter(key: string, from: number, to: number, format: string, x: number, y: number, size: number, at: number, o: { color?: string; decimals?: number; dur?: number; weight?: number; align?: string } = {}) {
    const id = this.text(key, '', x, y, size, { color: o.color, weight: o.weight ?? 800, align: o.align });
    const l = this.layers.find((q) => q.id === id)!;
    Object.assign(l.props, { count: from, format, decimals: o.decimals ?? 0 });
    delete l.props.text;
    this.track(id, 'count', [[at, from], [at + (o.dur ?? Math.round(this.c.fps * 1.3)), to]], '{motion.ease.enter}');
    this.motion('enter.land', id, at - 2);
    return id;
  }
  /** A soft disc (and ring) behind a hero illustration, so it reads as designed, not floating. */
  plate(x: number, y: number, d: number, at: number, color = '{color.card}') {
    const id = this.id(`plt${this.layers.length}`);
    this.layers.push({ id, type: 'group', anchor: 'center', props: { x: Math.round(x), y: Math.round(y) }, children: [
      { id: `${id}_d`, type: 'ellipse', props: { w: Math.round(d), h: Math.round(d), fill: color, opacity: 0.55 } },
      { id: `${id}_r`, type: 'ellipse', props: { w: Math.round(d * 1.16), h: Math.round(d * 1.16), fill: 'none', stroke: '{color.fg}', strokeWidth: 2, opacity: 0.12 } },
    ] as Layer[] });
    // A quiet fade + grow (tracks, not a hero move: the illustration in front is the hero).
    const t0 = Math.max(0, at - 4);
    this.fadeIn(id, t0, 10);
    this.track(id, 'scale', [[t0, 0.7], [t0 + 16, 1]], '{motion.ease.enter}');
    return id;
  }
  /** Fade a layer in (opacity only, never bouncy). */
  fadeIn(id: string, at: number, dur = 8) {
    const l = this.layers.find((x) => x.id === id);
    if (l) l.props.opacity = 0;
    this.track(id, 'opacity', [[at, 0], [at + dur, 1]], 'linear');
  }

  /** Frame when `word` is spoken (a bit before), else a fraction of the scene. */
  at(word: string | undefined, frac: number, lead = 4): number {
    const w = word ? norm(word.split(/\s+/)[0]) : '';
    if (w && this.c.words.length) {
      const k = w.slice(0, Math.max(4, Math.min(6, w.length)));
      const hit = this.c.words.find((x) => { const n = norm(x.text); return n === w || (k.length >= 4 && n.startsWith(k)); });
      // Synced to the word, but everything is on screen by ~70% of the scene so it can be read.
      if (hit) return Math.max(2, Math.min(Math.round(hit.f0 - lead), Math.round(this.c.dur * 0.72)));
    }
    return Math.max(2, Math.round(this.c.dur * Math.min(frac, 0.72)));
  }
  motion(preset: string, target: string, at: number, params?: Record<string, unknown>) {
    if (!Number.isFinite(at)) at = 2;
    const m: MotionInstance = { id: this.id(`m${this.n++}`), preset, target, at: Math.max(0, Math.min(this.c.dur - 2, Math.round(at))), ...(params ? { params } : {}) };
    this.motions.push(m);
    return m.id;
  }
  graphic(i: number, x: number, y: number, size: number, key = `g${i}`): string {
    const src = this.c.graphics[i] ?? this.c.graphics[0];
    const id = this.id(key);
    // Two levels, like an animator's rig: the outer group takes entrances and moves,
    // the artwork inside takes the idle float, so the two never fight over x/y.
    const art = retag(src, `${id}_art`);
    art.props = { ...art.props, x: 0, y: 0 };
    const it = this.c.scene.items[i];
    this.layers.push({ id, type: 'group', anchor: 'center', role: 'illustration', name: it?.label || it?.visual || id, props: { x: Math.round(x), y: Math.round(y), scale: +(size / 200).toFixed(3) }, children: [art] });
    return id;
  }
  text(key: string, text: string, x: number, y: number, size: number, o: { color?: string; weight?: number; maxWidth?: number; align?: string; role?: string; font?: string } = {}): string {
    const id = this.id(key);
    this.layers.push({ id, type: 'text', anchor: 'center', ...(o.role ? { role: o.role } : {}), props: { x: Math.round(x), y: Math.round(y), text, size: Math.round(size), weight: o.weight ?? 650, color: o.color ?? '{color.fg}', font: o.font ?? '{type.family.display}', ...(o.maxWidth ? { maxWidth: Math.round(o.maxWidth) } : {}), ...(o.align ? { align: o.align } : {}) } });
    return id;
  }
  label(i: number, x: number, y: number, at: number, size?: number): string | null {
    const lab = this.c.scene.items[i]?.label;
    if (!lab) return null;
    const id = this.text(`lb${i}`, lab, x, y, size ?? this.U * 0.042, { weight: 600, color: '{color.fg}', maxWidth: this.cw * 0.3, font: this.c.look ? '{type.family.body}' : undefined });
    this.motion('enter.perWord', id, at + 5);
    return id;
  }
  /** Frame after which nothing should move (the end card must settle), or the scene end. */
  get still(): number { return this.c.scene.layout === 'ending' ? Math.max(20, this.c.dur - Math.round(this.c.fps * 2.6)) : this.c.dur; }
  headline(): string | null {
    const cap = this.cap(this.c.scene.caption);
    if (!cap) return null;
    const id = this.text('hd', this.c.scene.caption!, 0, this.headY, this.headSize, { weight: this.headWeight, maxWidth: this.cw * 0.95 });
    Object.assign(this.layers[this.layers.length - 1].props, this.headProps);
    this.motion('enter.blurSlide', id, 2);
    return id;
  }
  float(target: string, at: number, i = 0) {
    // Graphics float their inner artwork (see graphic()); other layers float themselves.
    if (this.layers.some((l) => l.id === target && l.children?.[0]?.id === `${target}_art`)) target = `${target}_art`;
    const stop = this.still < this.c.dur ? { dur: Math.max(10, this.still - at) } : {};
    this.motion('ambient.float', target, at, { amp: Math.round(this.U * 0.008) + (i % 2) * 2, period: `${(2.6 + (i % 3) * 0.5).toFixed(1)}s`, sway: 1.5, ...stop });
  }
}

/** Copy of a graphic with ids re-prefixed (layer ids must be unique per project). */
function retag(src: Layer, id: string): Layer {
  const old = src.id;
  const walk = (l: Layer): Layer => ({ ...l, id: l.id === old ? id : `${id}${l.id.startsWith(old) ? l.id.slice(old.length) : `_${l.id}`}`, props: { ...l.props }, ...(l.children ? { children: l.children.map(walk) } : {}) });
  return walk(src);
}

/** Soft floating specks in the background: depth and life without distraction. */
function decor(b: Builder) {
  const { W, H } = b.c;
  const rnd = mulberry(b.c.index * 7919 + 13);
  // Big soft rings that fill the frame with depth (cheap: flat low-opacity shapes, no blur).
  const spots: [number, number][] = b.portrait ? [[0.42, -0.36], [-0.45, 0.38], [0.5, 0.1]] : [[0.42, -0.4], [-0.44, 0.42]];
  const cols = ['{color.accent3}', '{color.accent4}', '{color.accent}', '{color.accent2}'];
  spots.forEach(([fx, fy], k) => {
    const flip = b.c.index % 2 ? -1 : 1;
    const R = Math.max(W, H) * (0.34 + rnd() * 0.12);
    const id = b.id(`orb${k}`);
    const col = cols[(b.c.index + k) % cols.length];
    b.layers.push({ id, type: 'group', anchor: 'center', role: 'ambient', props: { x: Math.round(fx * W * flip), y: Math.round(fy * H), opacity: 1 }, children: [0, 1, 2, 3].map((r) => ({
      id: `${id}_${r}`, type: 'ellipse', props: r < 3
        ? { w: Math.round(R * (1 - r * 0.24)), h: Math.round(R * (1 - r * 0.24)), fill: col, opacity: 0.035 + r * 0.012 }
        : { w: Math.round(R * 1.12), h: Math.round(R * 1.12), fill: 'none', stroke: col, strokeWidth: 2, opacity: 0.12 },
    })) as Layer[] });
    const t0 = 1 + k * 3; // off the specks' 3-frame grid, so nothing starts in lockstep
    b.motion('ambient.push', id, t0, { zoomTo: 1.06, dx: Math.round((rnd() - 0.5) * 50), dy: Math.round((rnd() - 0.5) * 50), ...(b.still < b.c.dur ? { dur: b.still - t0 } : {}) });
  });
  for (let i = 0; i < 9; i++) {
    const d = b.U * (0.012 + rnd() * 0.05);
    const id = b.id(`bg${i}`);
    b.layers.push({ id, type: 'ellipse', anchor: 'center', role: 'ambient', props: { x: Math.round((rnd() - 0.5) * W), y: Math.round((rnd() - 0.5) * H), w: Math.round(d), h: Math.round(d), fill: i % 3 ? '{color.fg}' : '{color.accent3}', opacity: +(0.05 + rnd() * 0.08).toFixed(3) } });
    const at = i * 3;
    b.motion('ambient.push', id, at, { zoomTo: 1, dx: Math.round((rnd() - 0.5) * 60), dy: Math.round(-20 - rnd() * 40), ...(b.still < b.c.dur ? { dur: b.still - at } : {}) });
  }
}
const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
export { f1 };
function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Positions for n items across the content band (row in landscape, column in portrait). */
function spread(b: Builder, n: number, size: number): [number, number][] {
  const [top, bot] = b.band();
  const cy = (top + bot) / 2 - size * 0.1;
  if (b.portrait) {
    const h = bot - top, step = Math.min(size * 1.55, h / n);
    return Array.from({ length: n }, (_, i) => [0, cy + (i - (n - 1) / 2) * step]);
  }
  const w = b.cw * 0.8, step = Math.min(size * 1.9, w / n);
  return Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * step, cy]);
}

// ---- recipes ---------------------------------------------------------------------------
function title(b: Builder) {
  const s = b.c.scene;
  const [top, bot] = b.band();
  const size = b.portrait ? b.G * 0.58 : b.U * 0.36;
  const gy = top + (bot - top) * 0.38;
  b.plate(0, gy, size * 1.3, 4);
  const g = b.graphic(0, 0, gy, size);
  b.motion('enter.land', g, 4);
  b.float(g, 40);
  const t = b.text('ttl', s.caption ?? s.items[0]?.label ?? '', 0, gy + size * 0.72, b.U * (b.portrait ? 0.085 : 0.095), { weight: 800, maxWidth: b.cw * 0.86 });
  b.motion('enter.maskUp', t, 14);
  b.motion('accent.wiggle', g, Math.max(30, b.c.dur * 0.55));
}

function hero(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const n = s.items.length;
  const size = b.portrait ? b.G * (n > 1 ? 0.46 : 0.62) : Math.min(b.U * (n > 1 ? 0.3 : 0.36), (bot - top) * 0.55);
  const cy = n > 1 && b.portrait ? top + (bot - top) * 0.3 : (top + bot) / 2 - size * 0.12;
  const t0 = b.at(s.items[0]?.word, 0.12);
  b.plate(0, cy, size * 1.32, t0);
  const g = b.graphic(0, 0, cy, size);
  b.motion('enter.land', g, t0);
  b.float(g, t0 + 30);
  b.label(0, 0, cy + size * 0.68, t0);
  // Satellites
  const side = b.portrait ? [[-0.25, 0], [0.25, 0]] : [[-0.3, 0.05], [0.3, 0.05]];
  for (let i = 1; i < n; i++) {
    const [fx, fy] = side[(i - 1) % 2];
    const x = fx * b.cw, y = b.portrait ? top + (bot - top) * 0.74 : cy + fy * b.c.H;
    const ti = b.at(s.items[i].word, 0.35 + i * 0.15);
    const gi = b.graphic(i, x, y, size * 0.55);
    b.motion('enter.land', gi, ti);
    b.float(gi, ti + 20, i);
    b.label(i, x, y + size * 0.42, ti, b.U * 0.036);
  }
}

function steps(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const n = s.items.length;
  const [top, bot] = b.band();
  if (b.portrait) return stepRows(b, top, bot);
  const size = b.portrait ? Math.min(b.G * 0.34, ((bot - top) / n) * 0.6) : Math.min(b.U * (n > 3 ? 0.2 : 0.24), (b.cw * 0.8) / n / 1.5);
  const pos = spread(b, n, size);
  let prev = 0;
  pos.forEach(([x, y], i) => {
    const t = Math.max(prev + 8, b.at(s.items[i].word, 0.1 + (0.65 * i) / Math.max(1, n - 1)));
    prev = t;
    const g = b.graphic(i, x, y, size);
    b.motion('enter.land', g, t);
    b.float(g, t + 25, i);
    b.label(i, x, y + size * 0.7, t, b.U * 0.038);
    if (i < n - 1) {
      const [nx, ny] = pos[i + 1];
      const ax = (x + nx) / 2, ay = (y + ny) / 2;
      const len = b.portrait ? Math.abs(ny - y) - size * 1.25 : Math.abs(nx - x) - size * 1.15;
      if (len > 30) {
        const id = b.id(`ar${i}`);
        b.layers.push({ id, type: 'path', anchor: 'center', props: { x: Math.round(ax), y: Math.round(ay), d: arrowPath(Math.min(len, b.U * 0.16)), fill: '{color.muted}', rotation: b.portrait ? 90 : 0, scale: 1 } });
        b.motion('enter.slide', id, t + 12, { from: b.portrait ? 'up' : 'left', distance: 40 });
      }
    }
  });
}

/** Vertical frames: steps as rows (icon left, label right) joined by a drawn-on spine,
 *  so labels never sit on the next icon. */
function stepRows(b: Builder, top: number, bot: number) {
  const s = b.c.scene;
  const n = s.items.length;
  const rowH = Math.min((bot - top) / n, b.G * 0.44);
  const size = rowH * 0.72;
  const x0 = -b.cw * 0.3;
  const y0 = (top + bot) / 2 - (rowH * (n - 1)) / 2;
  let prev = 0;
  const ts: number[] = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + i * rowH;
    const t = Math.max(prev + 8, b.at(s.items[i].word, 0.1 + (0.65 * i) / Math.max(1, n - 1)));
    prev = t;
    ts.push(t);
    b.plate(x0, y, size * 1.12, t, '{color.card}');
    const g = b.graphic(i, x0, y, size);
    b.motion('enter.land', g, t);
    b.float(g, t + 25, i);
    const lab = s.items[i].label;
    if (lab) {
      const id = b.text(`lb${i}`, lab, x0 + size * 0.85, y, b.U * 0.05, { weight: 700, align: 'left', maxWidth: b.cw * 0.6 });
      b.motion('enter.perWord', id, t + 5);
    }
    if (i < n - 1) {
      const y1 = y + size * 0.68, y2 = y + rowH - size * 0.68;
      if (y2 - y1 > 12) { const ln = b.line(`sp${i}`, `M${f1(x0)},${f1(y1)} L${f1(x0)},${f1(y2)}`, { stroke: '{color.muted}', width: 4 }); b.drawOn(ln, t + 10, 10); }
    }
  }
}

function compare(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const ch0 = b.portrait ? (bot - top) * 0.42 : (bot - top) * 0.86;
  const size = b.portrait ? Math.min(ch0 * 0.7, b.cw * 0.36) : b.U * 0.27;
  const pts: [number, number][] = b.portrait ? [[0, cy - (bot - top) * 0.26], [0, cy + (bot - top) * 0.26]] : [[-b.cw * 0.22, cy], [b.cw * 0.22, cy]];
  pts.forEach(([x, y], i) => {
    const card = b.id(`cd${i}`);
    const cw = b.portrait ? b.cw * 0.94 : b.cw * 0.34, ch = ch0;
    const t = b.at(s.items[i]?.word, 0.12 + i * 0.35);
    b.layers.push({ id: card, type: 'rect', anchor: 'center', props: { x: Math.round(x), y: Math.round(y), w: Math.round(cw), h: Math.round(ch), radius: Math.round(b.U * 0.03), fill: '{color.card}', opacity: 0.85 } });
    b.motion('enter.slide', card, t - 6, { from: b.portrait ? (i ? 'down' : 'up') : (i ? 'right' : 'left'), distance: 80 });
    const gx = b.portrait ? x - b.cw * 0.26 : x, gy = b.portrait ? y : y - size * 0.15;
    const g = b.graphic(i, gx, gy, size);
    b.motion('enter.land', g, t);
    b.float(g, t + 25, i);
    if (b.portrait) {
      const lab = s.items[i]?.label;
      if (lab) { const id = b.text(`lb${i}`, lab, x - b.cw * 0.04, y, b.U * 0.05, { weight: 700, align: 'left', maxWidth: b.cw * 0.5 }); b.motion('enter.perWord', id, t + 5); }
    } else b.label(i, x, y + size * 0.62, t);
  });
  const vs = b.id('vs');
  const vx = 0, vy = cy;
  b.layers.push({ id: vs, type: 'group', anchor: 'center', props: { x: vx, y: vy }, children: [
    { id: `${vs}_c`, type: 'ellipse', props: { w: Math.round(b.U * 0.09), h: Math.round(b.U * 0.09), fill: '{color.accent2}' } },
    { id: `${vs}_t`, type: 'text', props: { text: s.action === 'transform' ? '→' : 'vs', size: Math.round(b.U * 0.035), weight: 800, color: '{color.ink}' } },
  ] });
  b.motion('enter.land', vs, b.at(s.items[1]?.word, 0.45) - 4);
}

function interaction(b: Builder, action: ActionId) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const size = b.portrait ? b.G * 0.36 : b.U * 0.28;
  const cy = (top + bot) / 2;
  const tA = b.at(s.items[0]?.word, 0.1), tB = b.at(s.items[1]?.word, 0.25);
  const tAct = Math.max(Math.max(tA, tB) + 14, b.at(actionWord(s.narration, action), 0.5));

  if (action === 'produce') {
    // The producer sits left; what it makes streams out of it in a fan to the right.
    const [ax, ay] = b.portrait ? [0, cy + (bot - top) * 0.18] : [-b.cw * 0.2, cy];
    const A = b.graphic(0, ax, ay, size, 'ac');
    b.motion('enter.land', A, tA);
    b.float(A, tA + 30);
    b.label(0, ax, ay + size * 0.68, tA);
    const k = 6;
    let fx = 0, fy = 0;
    for (let i = 0; i < k; i++) {
      const spreadA = b.portrait ? -Math.PI / 2 + (i - (k - 1) / 2) * 0.34 : (i - (k - 1) / 2) * 0.3;
      const r = size * (1.15 + (i % 2) * 0.45);
      const ex = ax + Math.cos(spreadA) * r, ey = ay + Math.sin(spreadA) * r;
      fx += ex / k; fy += ey / k;
      const c = b.graphic(1, ax, ay, size * 0.32, `cp${i}`);
      const t = tAct + i * 4;
      b.motion('enter.land', c, t);
      b.motion('move.spring', c, t + 2, { x: Math.round(ex), y: Math.round(ey), rotation: Math.round((spreadA * 180) / Math.PI + 90), spring: '{motion.spring.premium}' });
      b.float(c, t + 40, i);
    }
    const lab = s.items[1]?.label;
    if (lab) {
      const id = b.text('lb1', lab, b.portrait ? 0 : fx + size * 0.35, b.portrait ? fy - size * 0.55 : fy + size * 0.95, b.U * 0.042, { weight: 600 });
      b.motion('enter.perWord', id, tAct + 16);
    }
    return;
  }

  const [ax, ay] = b.portrait ? [0, cy + (bot - top) * 0.26] : [-b.cw * 0.26, cy];
  const [bx, by] = b.portrait ? [0, cy - (bot - top) * 0.2] : [b.cw * 0.2, cy];
  const B = b.graphic(1, bx, by, size, 'tg');
  b.motion('enter.land', B, tB);
  b.label(1, bx, by + size * (action === 'recognize' ? 0.82 : 0.68), tB);
  const dx = bx - ax, dy = by - ay;
  const dist = Math.hypot(dx, dy) || 1;
  const near = (k: number) => [Math.round(-dx / dist * size * k), Math.round(-dy / dist * size * k)];

  if (action === 'bind') {
    // The actor stays; copies of it fly over and latch around the target.
    const A = b.graphic(0, ax, ay, size * 0.7, 'ac');
    b.motion('enter.land', A, tA);
    b.label(0, ax, ay + size * 0.55, tA);
    const k = 5;
    for (let i = 0; i < k; i++) {
      const ang = Math.PI + (i - (k - 1) / 2) * 0.55;
      const c = b.graphic(0, ax, ay, size * 0.3, `cp${i}`);
      const t = tAct + i * 5;
      b.motion('enter.land', c, t);
      b.motion('move.spring', c, t + 2, { x: Math.round(bx + Math.cos(ang) * size * 0.62), y: Math.round(by + Math.sin(ang) * size * 0.62), rotation: Math.round((ang * 180) / Math.PI - 90), spring: '{motion.spring.premium}' });
    }
    b.motion('accent.wiggle', B, tAct + 26);
    b.float(B, tAct + 50, 1);
    return;
  }

  const A = b.graphic(0, ax, ay, size * 0.8, 'ac');
  b.motion('enter.slide', A, tA, { from: b.portrait ? 'down' : 'left', distance: Math.round(b.U * 0.25) });
  const la = b.label(0, ax, ay + size * 0.6, tA);
  // The actor's label stays put, so it bows out as the actor moves off.
  if (la) b.motion('move.to', la, tAct - 2, { opacity: 0, dur: 8 });
  const [nx, ny] = near(action === 'protect' ? 1.4 : 0.85);
  switch (action) {
    case 'destroy': case 'attack': {
      b.motion('move.spring', A, tAct, { x: Math.round(bx + nx), y: Math.round(by + ny), spring: '{motion.spring.snappy}' });
      b.motion('accent.wiggle', B, tAct + 10);
      if (action === 'destroy') {
        b.motion('exit.default', B, tAct + 24);
        burst(b, bx, by, size, tAct + 24);
      } else b.motion('accent.pop', B, tAct + 22);
      break;
    }
    case 'enter': {
      b.motion('move.spring', A, tAct, { x: Math.round(bx), y: Math.round(by), scale: +(size * 0.25 / 200).toFixed(3), spring: '{motion.spring.smooth}' });
      b.motion('accent.pop', B, tAct + 18);
      break;
    }
    case 'protect': {
      const sh = b.graphic(1, bx, by, size * 1.6, 'shd');
      const shLayer = b.layers.find((l) => l.id === sh)!;
      const shield = makeGraphic('shield', `${sh}_art`);
      if (shield) Object.assign(shLayer, { children: [{ ...shield, props: { x: 0, y: 0 } }], props: { ...shLayer.props, opacity: 0.55 } });
      b.motion('enter.land', sh, tAct - 6);
      b.motion('move.spring', A, tAct + 6, { x: Math.round(bx + nx), y: Math.round(by + ny), spring: '{motion.spring.playful}' });
      b.motion('move.spring', A, tAct + 26, { x: Math.round(ax), y: Math.round(ay), spring: '{motion.spring.snappy}' });
      break;
    }
    case 'recognize': {
      b.motion('move.spring', A, tAct, { x: Math.round(bx + nx * 1.2), y: Math.round(by + ny * 1.2), spring: '{motion.spring.premium}' });
      const ring = b.id('ring');
      b.layers.push({ id: ring, type: 'ellipse', anchor: 'center', props: { x: Math.round(bx), y: Math.round(by), w: Math.round(size * 1.3), h: Math.round(size * 1.3), fill: 'none', stroke: '{color.accent2}', strokeWidth: Math.round(b.U * 0.008) }, effects: { glow: { color: '{color.accent2}', blur: 30, opacity: 0.8, passes: 1 } } });
      b.motion('enter.land', ring, tAct + 14);
      b.motion('accent.pop', ring, tAct + 30);
      break;
    }
    case 'transform': {
      b.motion('move.spring', A, tAct, { x: Math.round(bx), y: Math.round(by), spring: '{motion.spring.smooth}' });
      b.motion('exit.default', A, tAct + 14);
      b.motion('accent.pop', B, tAct + 18);
      break;
    }
    default:
      b.motion('move.spring', A, tAct, { x: Math.round(bx + nx * 1.3), y: Math.round(by + ny * 1.3), spring: '{motion.spring.premium}' });
      b.motion('accent.wiggle', B, tAct + 14);
  }
  if (action !== 'destroy') b.float(B, tAct + 40, 1);
}

function actionWord(narr: string, action: ActionId): string | undefined {
  const lex: Record<string, RegExp> = {
    attack: /\b(attack\w*|invad\w*|hit\w*|strik\w*)/i, enter: /\b(enter\w*|infect\w*|invad\w*|get\w* in\w*|break\w*)/i, bind: /\b(bind\w*|attach\w*|stick\w*|latch\w*|grab\w*|tag\w*|mark\w*|lock\w*)/i,
    destroy: /\b(destroy\w*|kill\w*|eliminat\w*|wipe\w*|remov\w*|eat\w*|swallow\w*)/i, protect: /\b(protect\w*|block\w*|defend\w*|shield\w*|stop\w*|prevent\w*)/i,
    produce: /\b(produc\w*|make\w*|releas\w*|creat\w*|pump\w*|build\w*|churn\w*)/i, recognize: /\b(recogni\w*|detect\w*|spot\w*|identif\w*|notic\w*|learn\w*|remember\w*)/i,
    transform: /\b(becom\w*|turn\w*|transform\w*|chang\w*)/i,
  };
  const m = lex[action]?.exec(narr);
  return m?.[1];
}

function burst(b: Builder, x: number, y: number, size: number, t: number) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const id = b.id(`bu${i}`);
    const d = Math.round(size * (0.06 + (i % 3) * 0.02));
    b.layers.push({ id, type: 'ellipse', anchor: 'center', props: { x: Math.round(x), y: Math.round(y), w: d, h: d, fill: i % 2 ? '{color.pathogen}' : '{color.accent2}', opacity: 0 } });
    b.motion('move.to', id, t + (i % 3), { x: Math.round(x + Math.cos(a) * size * (0.8 + (i % 2) * 0.25)), y: Math.round(y + Math.sin(a) * size * (0.8 + (i % 2) * 0.25)), opacity: 1, dur: 9 + (i % 4) });
    b.motion('move.to', id, t + 11 + (i % 3), { opacity: 0, scale: 0.2, dur: 10 + (i % 3) });
  }
}

function multiply(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = b.U * 0.2;
  const t0 = b.at(s.items[0]?.word, 0.1);
  const g = b.graphic(0, 0, cy, size);
  b.motion('enter.land', g, t0);
  b.label(0, 0, cy + size * 0.7, t0);
  const tm = Math.max(t0 + 16, b.at(multiplyWord(s.narration), 0.4));
  const ring = b.portrait ? [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -2], [0, 2], [-1, 0], [1, 0]] : [[-1, 0], [1, 0], [-2, -0.6], [2, -0.6], [-2, 0.6], [2, 0.6], [-3, 0], [3, 0], [-1, -1.1], [1, -1.1]];
  const stepX = b.portrait ? b.cw * 0.26 : size * 1.25, stepY = b.portrait ? (bot - top) * 0.21 : size * 1.0;
  ring.forEach(([fx, fy], i) => {
    const c = b.graphic(0, fx * stepX, cy + fy * stepY, size * (0.85 - Math.abs(fx) * 0.05), `cp${i}`);
    b.motion('enter.land', c, tm + i * 3);
    b.float(c, tm + i * 3 + 20, i);
  });
}
function multiplyWord(narr: string) { return /\b(cop\w*|multipl\w*|million\w*|billion\w*|spread\w*|grow\w*|many|more|replicat\w*|clon\w*|thousand\w*|everywhere|army)/i.exec(narr)?.[1]; }

function stat(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = b.U * 0.2;
  const numSize = b.U * (b.portrait ? 0.17 : 0.2);
  const tN = b.at((s.number ?? '').split(/\s+/)[0], 0.15);
  const gx = b.portrait ? 0 : -b.cw * 0.27, gy = b.portrait ? cy - numSize * 1.2 : cy;
  const nx = b.portrait ? 0 : b.cw * 0.08, ny = b.portrait ? cy + numSize * 0.1 : cy - numSize * 0.15;
  const g = b.graphic(0, gx, gy, size);
  b.motion('enter.land', g, Math.max(2, tN - 8));
  b.float(g, tN + 20);
  const n = b.text('num', s.number ?? '', nx, ny, numSize, { weight: 850, color: '{color.accent2}', maxWidth: b.cw * (b.portrait ? 0.9 : 0.6) });
  b.layers[b.layers.length - 1].effects = { glow: { color: '{color.accent2}', blur: 40, opacity: 0.35, passes: 1 } };
  // Number spike: the number crashes in from oversize and decelerates, a flash ring goes out, and a
  // plain number counts up to its value (MrBeast-style "NumberSpike", measured in digital-human-koubo).
  b.motion('enter.land', n, tN, { from: 2.8, dur: '500ms', blur: 10 });
  let unitWord = '';
  const m = /^(\d+(?:\.\d+)?)(\s*%|\s*[A-Za-z][A-Za-z ]*)?$/.exec((s.number ?? '').replace(/,/g, '').trim());
  if (m && Number(m[1]) >= 10) {
    const nl = b.layers.find((l) => l.id === n)!;
    const to = Number(m[1]);
    // Only the number (and a %) is big; a unit word ("foragers") joins the small label below.
    const pct = (m[2] ?? '').trim() === '%';
    Object.assign(nl.props, { count: 0, format: pct ? '[n]%' : '[n]', decimals: m[1].includes('.') ? 1 : 0 });
    delete nl.props.text;
    b.track(n, 'count', [[tN, Math.round(to * 0.55)], [tN + Math.round(b.c.fps * 0.8), to]], '{motion.ease.enter}');
    if (!pct && m[2]?.trim()) unitWord = m[2].trim();
  }
  const ring = b.id('spk');
  b.layers.push({ id: ring, type: 'ellipse', anchor: 'center', props: { x: Math.round(nx), y: Math.round(ny), w: Math.round(numSize * 1.4), h: Math.round(numSize * 1.4), fill: 'none', stroke: '{color.accent2}', strokeWidth: 6, opacity: 0 } });
  b.track(ring, 'opacity', [[tN + 6, 0.7], [tN + 22, 0]], 'linear');
  b.track(ring, 'scale', [[tN + 6, 0.6], [tN + 22, 1.6]], '{motion.ease.enter}');
  // The unit word joins the label unless the label already says it ("foragers" + "Foragers a day").
  const lab0 = s.items[0]?.label ?? '';
  const lab = unitWord && !lab0.toLowerCase().includes(unitWord.toLowerCase()) ? [unitWord, lab0].filter(Boolean).join(' · ') : lab0 || unitWord;
  if (lab) { const l = b.text('lb0', lab, nx, ny + numSize * 0.98, b.U * 0.045, { weight: 600, color: '{color.muted}', maxWidth: b.cw * 0.6 }); b.motion('enter.perWord', l, tN + 10); }
}

/**
 * Statement (kinetic type): the line's key words stack one per beat as they are spoken, each landing
 * from oversize; the last word is the payoff, larger and in the accent colour. For hooks, questions
 * and turns (WordStack / SlamText from digital-human-koubo; arrival timing from motionmaxxing).
 */
function statement(b: Builder) {
  const s = b.c.scene;
  const [top, bot] = b.band();
  const words = (s.caption ?? s.narration.split(/[.?!]/)[0]).replace(/[.!]+$/, '').split(/\s+/).filter(Boolean).slice(0, 9);
  const n = words.length;
  const perLine = n <= 4 ? 1 : n <= 6 ? 2 : 3;
  const lines: string[][] = [];
  for (let i = 0; i < n; i += perLine) lines.push(words.slice(i, i + perLine));
  // The payoff word can switch to the look's italic accent face ("can you BELIEVE" → "this *isn't*").
  const L = b.c.look, wt = L ? L.type.headWeight : 850;
  const accentFace = !!L?.type.accentItalic;
  const fontOf = (last: boolean) => (last && L ? { font: '{type.family.accent}', italic: accentFace, weight: accentFace ? 400 : wt } : { weight: wt });
  // Largest size at which every line (in its real faces) fits the safe width.
  let size = Math.min(b.U * (b.portrait ? 0.1 : 0.115), ((bot - top) * 0.8) / (lines.length * 1.15));
  let wi = 0;
  const widest = Math.max(...lines.map((ln) => ln.reduce((acc, w) => { const last = wi++ === n - 1; return acc + b.measure(last && accentFace ? w : b.cap(w)!, size * (last ? 1.18 : 1), fontOf(last)) + b.measure(' ', size, { weight: wt }); }, 0)));
  if (widest > b.cw * 0.92) size *= (b.cw * 0.92) / widest;
  const lh = size * 1.12;
  const y0 = (top + bot) / 2 - ((lines.length - 1) * lh) / 2;
  let k = 0, prev = 0;
  const space = b.measure(' ', size, { weight: wt });
  lines.forEach((ln, li) => {
    // Each word is measured at its own size (the payoff word is larger), so nothing overlaps.
    const sizes = ln.map((_, j) => (k + j === n - 1 ? size * 1.18 : size));
    const shown = ln;
    const widths = ln.map((w, j) => (k + j === n - 1 && accentFace ? w : b.cap(w)!)).map((w, j) => b.measure(w, sizes[j], fontOf(k + j === n - 1)));
    const total = widths.reduce((a, v) => a + v, 0) + space * (ln.length - 1);
    let x = -total / 2;
    ln.forEach((w, j) => {
      const last = k === n - 1;
      const t = Math.max(prev + 3, b.at(w, 0.08 + (0.55 * k) / Math.max(1, n - 1), 2));
      prev = t;
      const fo = fontOf(last);
      const id = b.text(`sw${k}`, shown[j], x + widths[j] / 2, y0 + li * lh, sizes[j], { weight: fo.weight, color: last ? '{color.accent2}' : '{color.fg}', ...(fo.font ? { font: fo.font } : {}) });
      const lp = b.layers[b.layers.length - 1].props;
      if (fo.italic) lp.italic = true;
      if (!last) Object.assign(lp, b.headProps);
      b.motion('enter.land', id, t, { from: last ? 2.4 : 1.6, dur: last ? '500ms' : '330ms', blur: 8 });
      x += widths[j] + space;
      k++;
    });
  });
}

function list(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const n = s.items.length;
  const rowH = Math.min((bot - top) / n, b.portrait ? b.G * 0.3 : b.U * 0.2);
  const size = rowH * 0.72;
  const x0 = b.portrait ? -b.cw * 0.3 : -b.cw * 0.2;
  let prev = 0;
  s.items.forEach((it, i) => {
    const y = (top + bot) / 2 + (i - (n - 1) / 2) * rowH;
    const t = Math.max(prev + 8, b.at(it.word, 0.12 + (0.6 * i) / Math.max(1, n - 1)));
    prev = t;
    const g = b.graphic(i, x0, y, size);
    b.motion('enter.land', g, t);
    b.float(g, t + 25, i);
    const tx = b.text(`lb${i}`, it.label ?? it.visual, x0 + size * 0.8, y, b.U * 0.048, { weight: 650, align: 'left', maxWidth: b.cw * 0.55 });
    b.motion('enter.slide', tx, t + 4, { from: 'left', distance: 40 });
  });
}

function cycle(b: Builder) {
  const s = b.c.scene;
  b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const n = s.items.length;
  const R = Math.min((bot - top) * 0.36, b.cw * 0.3);
  const size = R * 0.62;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const x = Math.cos(a) * R, y = cy + Math.sin(a) * R;
    const t = Math.max(prev + 8, b.at(s.items[i].word, 0.1 + (0.6 * i) / n));
    prev = t;
    const g = b.graphic(i, x, y, size);
    b.motion('enter.land', g, t);
    b.label(i, x, y + size * 0.64, t, b.U * 0.034);
    // Arc arrow to the next item
    const a1 = a + 0.5, a2 = a + (Math.PI * 2) / n - 0.5;
    const rr = R;
    const p = (ang: number) => [Math.cos(ang) * rr, Math.sin(ang) * rr];
    const [sx, sy] = p(a1), [ex, ey] = p(a2), [mx, my] = p((a1 + a2) / 2);
    const id = b.id(`ar${i}`);
    b.layers.push({ id, type: 'path', anchor: 'center', props: { y: Math.round(cy), d: `M${sx.toFixed(1)},${sy.toFixed(1)} Q${(mx * 1.25).toFixed(1)},${(my * 1.25).toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`, fill: 'none', stroke: '{color.muted}', strokeWidth: Math.round(b.U * 0.008), lineCap: 'round' } });
    b.motion('enter.glowIn', id, t + 10);
  }
}

function zoom(b: Builder) {
  const s = b.c.scene;
  const hd = b.headline();
  const [top, bot] = b.band();
  const cy = (top + bot) / 2;
  const size = b.portrait ? b.G * 0.6 : b.U * 0.36;
  const t0 = b.at(s.items[0]?.word, 0.08);
  const g = b.graphic(0, 0, cy, size);
  b.motion('enter.land', g, t0);
  const tz = Math.max(t0 + 20, b.at(s.items[1]?.word, 0.45) - 14);
  if (hd) b.motion('exit.text', hd, tz - 10);
  b.motion('move.camera', 'camera', tz, { zoom: 1.9, y: Math.round(cy * 0.9), dur: Math.round(b.c.fps * 1.1) });
  b.motion('move.to', g, tz + 8, { opacity: 0.25, dur: 14 });
  const d = b.graphic(1, 0, cy, size * 0.42, 'dt');
  b.motion('enter.land', d, tz + 16);
  b.float(d, tz + 40, 1);
  const lab = s.items[1]?.label;
  if (lab) { const l = b.text('lb1', lab, 0, cy + size * 0.32, b.U * 0.024, { weight: 650 }); b.motion('enter.perWord', l, tz + 22); }
}

function ending(b: Builder) {
  const s = b.c.scene;
  const [top, bot] = b.band();
  const size = b.portrait ? b.G * 0.42 : b.U * 0.26;
  const gy = top + (bot - top) * 0.36;
  b.plate(0, gy, size * 1.35, 4);
  const g = b.graphic(0, 0, gy, size);
  b.layers[b.layers.length - 1].effects = { glow: { color: '{color.accent2}', blur: 50, opacity: 0.5, passes: 2 } };
  b.motion('enter.land', g, 4);
  b.float(g, 40);
  const t = b.text('ttl', s.caption ?? '', 0, gy + size * 0.85, b.U * (b.portrait ? 0.075 : 0.085), { weight: 800, maxWidth: b.cw * 0.84 });
  b.motion('enter.maskUp', t, 14);
  b.motion('hold.endCard', t, Math.max(20, b.c.dur - Math.round(b.c.fps * 2.6)));
}

/** The original layouts as named shots (see shotlist.ts). */
function legacyShot(b: Builder, id: string): boolean {
  const s = b.c.scene;
  switch (id) {
    case 'title.center': if (s.items.length) title(b); else statement(b); return true;
    case 'hero.spotlight': hero(b); return true;
    case 'steps.arrows': steps(b); return true;
    case 'compare.side': compare(b); return true;
    case 'interaction.act': interaction(b, s.action ?? 'none'); return true;
    case 'multiply.spread': multiply(b); return true;
    case 'stat.spike': stat(b); return true;
    case 'statement.stack': statement(b); return true;
    case 'list.column': list(b); return true;
    case 'cycle.loop': cycle(b); return true;
    case 'zoom.inside': zoom(b); return true;
    case 'ending.center': ending(b); return true;
    default: return false;
  }
}

const TRANSITIONS: Scene['transitionIn'][] = [
  { preset: 'cut.whip', params: { direction: 'left' } }, { preset: 'cut.zoomThrough' }, { preset: 'cut.whip', params: { direction: 'right' } }, { preset: 'cut.blurSwap' },
];

export function buildScene(c: RecipeCtx): RecipeOut {
  const b = new Builder(c);
  if (c.look && c.look.backdrop !== 'orbs') backdrop(b, c.look, c.seed ?? 0);
  else decor(b);
  const s = c.scene;
  if (s.outro) outro(b, s.outro, { presenter: !!c.presenter });
  else if (!s.diagram && s.shot && runShot(b, s.shot, legacyShot, (cc) => new Builder(cc))) { /* drawn by its shot(s) */ }
  else switch (s.diagram ? 'diagram' : s.layout) {
    case 'diagram': buildDiagram(b, s.diagram!); break;
    case 'title': if (s.items.length) title(b); else statement(b); break;
    case 'steps': steps(b); break;
    case 'compare': compare(b); break;
    case 'interaction': interaction(b, s.action ?? 'none'); break;
    case 'multiply': multiply(b); break;
    case 'stat': stat(b); break;
    case 'statement': statement(b); break;
    case 'list': list(b); break;
    case 'cycle': cycle(b); break;
    case 'zoom': zoom(b); break;
    case 'ending': ending(b); break;
    default: hero(b);
  }
  // Centre the composition in the safe area (vertical formats are asymmetric).
  if (b.cx) {
    for (const l of b.layers) if (l.role !== 'ambient') l.props.x = Math.round(Number(l.props.x ?? 0) + b.cx);
    for (const m of b.motions) {
      if (m.target !== 'camera' && typeof m.params?.x === 'number') m.params.x = Math.round(m.params.x + b.cx);
      if (typeof m.params?.path === 'string') m.params.path = m.params.path.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_: string, x: string, y: string) => `${Math.round((Number(x) + b.cx) * 10) / 10},${y}`);
    }
  }
  // Keep the still moments alive (zoom scenes drive the camera themselves).
  if (s.layout !== 'zoom') b.motion('ambient.push', 'camera', 0, { zoomTo: 1.035, ...(b.still < c.dur ? { dur: b.still } : {}) });
  const prevZoom = false;
  // Cut on motion: most scenes hard-cut while things are already moving (scenes start with the camera
  // pushing and the first element arriving). One signature transition per film marks a new section;
  // flashy transitions on every cut read as a template (motionmaxxing, video-shotcraft).
  const signature = TRANSITIONS[c.count % TRANSITIONS.length];
  const transitionIn = c.index === 0 ? undefined : s.outro ? { preset: 'cut.crossfade' } : s.layout === 'ending' ? { preset: 'cut.dip' } : c.index % 5 === 0 ? signature : undefined;
  const background = c.look ? lookBackground(c.look) : { gradient: 'radial' as const, stops: [[0, '{color.bg2}'], [1, '{color.bg}']] as [number, string][] };
  return { layers: b.layers, motions: b.motions, tracks: b.tracks, transitionIn, background };
}

export { T };
