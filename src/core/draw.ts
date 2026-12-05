// Canvas 2D renderer. Draws a FrameState into any CanvasRenderingContext2D-like
// context: Chrome's canvas (review page) or @napi-rs/canvas (export). Phase 0
// measured these as pixel-identical for everything except text anti-aliasing.
import type { FrameState, Node, SceneFrame } from './evaluate.js';
import { paintFor, isGradient } from './gradient.js';
import { anchorPoint, isScreenSpace } from './geometry.js';
import { layoutText, glyphMeasurer, type Measurer, type TextUnit } from './text.js';
import type { GlyphText } from './fonts.js';
import { cachedPlan, flatten, morphPathData, parsePath, planMorph, type Cmd } from './morph.js';
import { resolveEase } from './easing.js';
import { withAlpha } from './color.js';
import { drawCharacter } from './character.js';
import type { Tokens } from './tokens.js';
import type { Layer } from '../schema/types.js';
import { fitRect } from './webtime.js';

// Minimal structural types so the same code accepts browser and napi contexts.
export type Ctx = CanvasRenderingContext2D;
export interface CanvasLike { width: number; height: number; getContext(type: '2d'): Ctx }
export type MakeCanvas = (w: number, h: number) => CanvasLike;
export type ImageLike = CanvasImageSource & { width: number; height: number };
type Path2DCtor = new (d?: string) => Path2D;

export interface DrawOpts {
  /** device pixels per design pixel */
  scale: number;
  tokens: Tokens;
  makeCanvas: MakeCanvas;
  Path2D: Path2DCtor;
  images?: Map<string, ImageLike>;
  /** Vector glyph text. Without it (or for unknown fonts) text falls back to fillText, which steps under slow motion. */
  glyphs?: GlyphText;
  /** Overlay mode: no scene background and no ambient decoration, so the frame keeps its alpha. */
  transparent?: boolean;
  /** Baked frame of a web layer at a scene-local frame (undefined: not baked, draw nothing). */
  webFrame?: (layer: Layer, sceneId: string, local: number) => ImageLike | undefined;
}

/** The scene being drawn (web layers need its id and local frame). */
let curScene: SceneFrame | null = null;

export function ctxMeasurer(ctx: Ctx): Measurer {
  return {
    measure(text, spec) {
      ctx.font = `${spec.italic ? 'italic ' : ''}${spec.weight} ${spec.size}px "${spec.family}"`;
      (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
      return ctx.measureText(text).width;
    },
  };
}

function paintBackground(ctx: Ctx, bg: SceneFrame['background'], W: number, H: number) {
  if (!bg) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
  if (typeof bg === 'string') { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); return; }
  let g: CanvasGradient;
  if (bg.gradient === 'radial') g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
  else {
    const a = ((bg.angle ?? 180) - 90) * (Math.PI / 180);
    const r = Math.hypot(W, H) / 2;
    g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
  }
  for (const [o, c] of bg.stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function shapePath(n: Node, o: DrawOpts): Path2D | null {
  const p = n.props;
  const path = new o.Path2D();
  if (n.type === 'rect') {
    const w = Number(p.w ?? 100), h = Number(p.h ?? 100), r = Math.min(Number(p.radius ?? 0), w / 2, h / 2);
    if (r > 0 && (path as unknown as { roundRect?: unknown }).roundRect) path.roundRect(-w / 2, -h / 2, w, h, r);
    else path.rect(-w / 2, -h / 2, w, h);
    return path;
  }
  if (n.type === 'ellipse') {
    path.ellipse(0, 0, Number(p.w ?? 100) / 2, Number(p.h ?? 100) / 2, 0, 0, Math.PI * 2);
    return path;
  }
  if (n.type === 'path') {
    const mt = Number(p.morph ?? 0);
    if (typeof p.morphTo === 'string' && mt > 0) {
      const fromD = String(p.morphFrom ?? p.d ?? ''), toD = p.morphTo;
      if (mt >= 1) return new o.Path2D(toD);
      const plan = cachedPlan(`p|${fromD}|${toD}`, () => planMorph(flatten(parsePath(fromD)), flatten(parsePath(toD))));
      return new o.Path2D(morphPathData(plan, mt));
    }
    return new o.Path2D(String(p.d ?? ''));
  }
  return null;
}

function fillStroke(ctx: Ctx, path: Path2D, p: Node['props'], n?: Node) {
  // Mid-morph shapes are rebuilt from rings: even-odd keeps holes correct.
  const rule: CanvasFillRule = typeof p.morphTo === 'string' && Number(p.morph ?? 0) > 0 && Number(p.morph) < 1 ? 'evenodd' : ((p.fillRule as CanvasFillRule) ?? 'nonzero');
  if (p.fill !== undefined && p.fill !== 'none') { ctx.fillStyle = paintFor(ctx, String(p.fill), Number(p.w ?? 100), Number(p.h ?? 100)); ctx.fill(path, rule); }
  const sw = Number(p.strokeWidth ?? 0);
  if (p.stroke && sw > 0) {
    ctx.strokeStyle = paintFor(ctx, String(p.stroke), Number(p.w ?? 100), Number(p.h ?? 100));
    ctx.lineWidth = sw;
    ctx.lineCap = (p.lineCap as CanvasLineCap) ?? 'round';
    ctx.lineJoin = (p.lineJoin as CanvasLineJoin) ?? 'round';
    // Draw-on: `trim` 0..1 reveals the stroke along its length (lines, arcs, axes, arrows).
    const trim = p.trim === undefined ? 1 : Math.max(0, Math.min(1, Number(p.trim)));
    const dash = Number(p.dash ?? 0);
    if (trim < 1 && n) {
      if (trim <= 0.0005) return;
      const len = strokeLength(n);
      ctx.setLineDash([len * trim, len * 2]);
      ctx.lineDashOffset = 0;
    } else if (dash > 0) ctx.setLineDash([dash, Number(p.gap ?? dash * 0.8)]);
    ctx.stroke(path);
    ctx.setLineDash([]);
  }
}

/** Stroke length of a shape node (cached), for draw-on reveals. */
const lengthCache = new Map<string, number>();
function strokeLength(n: Node): number {
  const p = n.props;
  const key = n.type === 'path' ? `p|${p.d}` : `${n.type}|${p.w}|${p.h}|${p.radius ?? 0}`;
  let len = lengthCache.get(key);
  if (len === undefined) {
    if (n.type === 'ellipse') { const a = Number(p.w ?? 100) / 2, b = Number(p.h ?? 100) / 2; len = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); }
    else if (n.type === 'rect') len = 2 * (Number(p.w ?? 100) + Number(p.h ?? 100));
    else len = pathLength(parsePath(String(p.d ?? '')));
    if (lengthCache.size > 2000) lengthCache.clear();
    lengthCache.set(key, len);
  }
  return len;
}
function pathLength(cmds: Cmd[]): number {
  let x = 0, y = 0, sx = 0, sy = 0, len = 0;
  for (const c of cmds) {
    if (c.type === 'M') { x = sx = c.x!; y = sy = c.y!; continue; }
    if (c.type === 'Z') { len += Math.hypot(sx - x, sy - y); x = sx; y = sy; continue; }
    if (c.type === 'L') { len += Math.hypot(c.x! - x, c.y! - y); x = c.x!; y = c.y!; continue; }
    let px = x, py = y;
    for (let k = 1; k <= 16; k++) {
      const t = k / 16, u = 1 - t;
      const qx = c.type === 'C' ? u * u * u * x + 3 * u * u * t * c.x1! + 3 * u * t * t * c.x2! + t * t * t * c.x! : u * u * x + 2 * u * t * c.x1! + t * t * c.x!;
      const qy = c.type === 'C' ? u * u * u * y + 3 * u * u * t * c.y1! + 3 * u * t * t * c.y2! + t * t * t * c.y! : u * u * y + 2 * u * t * c.y1! + t * t * c.y!;
      len += Math.hypot(qx - px, qy - py); px = qx; py = qy;
    }
    x = c.x!; y = c.y!;
  }
  return len;
}

/** Text morph: glyph outlines of `text` and `morphTo`, laid out identically, blended by `morph`. */
function drawTextMorph(ctx: Ctx, n: Node, o: DrawOpts, t: number): boolean {
  const p = n.props;
  if (!o.glyphs) return false;
  const m = glyphMeasurer(o.glyphs, ctxMeasurer(ctx));
  const cmdsFor = (props: Record<string, unknown>) => {
    const lay = layoutText(m, props);
    const all: Cmd[] = [];
    for (const l of lay.lines) {
      const c = o.glyphs!.runCommands(l.text, l.x, l.y, lay.spec, lay.letterSpacing);
      if (!c) return null;
      all.push(...c);
    }
    return all;
  };
  const from = { ...p, text: p.morphFrom ?? p.text };
  const to = { ...p, text: p.morphTo };
  const key = `t|${JSON.stringify([from.text, to.text, p.size, p.weight, p.font, p.italic, p.letterSpacing, p.lineHeight, p.maxWidth, p.align])}`;
  let plan;
  try {
    plan = cachedPlan(key, () => {
      const a = cmdsFor(from), b = cmdsFor(to);
      if (!a || !b) throw new Error('no glyphs');
      return planMorph(flatten(a), flatten(b));
    });
  } catch { return false; }
  ctx.fillStyle = String(p.color ?? '#ffffff');
  ctx.fill(new o.Path2D(morphPathData(plan, t)), 'evenodd');
  return true;
}

/**
 * "Magic move" text morph: letters shared by both strings (longest common
 * subsequence) glide to their new places; the rest shrink out / grow in.
 */
function drawTextMagic(ctx: Ctx, n: Node, o: DrawOpts, t: number) {
  const p = n.props;
  const m = o.glyphs ? glyphMeasurer(o.glyphs, ctxMeasurer(ctx)) : ctxMeasurer(ctx);
  const A = layoutText(m, { ...p, text: p.morphFrom ?? p.text }), B = layoutText(m, { ...p, text: p.morphTo });
  const la = A.letters, lb = B.letters;
  // LCS on characters.
  const dp: number[][] = Array.from({ length: la.length + 1 }, () => new Array(lb.length + 1).fill(0));
  for (let i = la.length - 1; i >= 0; i--) for (let j = lb.length - 1; j >= 0; j--) dp[i][j] = la[i].text === lb[j].text ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairA = new Map<number, number>();
  for (let i = 0, j = 0; i < la.length && j < lb.length;) {
    if (la[i].text === lb[j].text) { pairA.set(i, j); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const pairedB = new Set(pairA.values());
  const fill = paintFor(ctx, String(p.color ?? '#ffffff'), Number(p.size ?? 48) * 8, Number(p.size ?? 48));
  const letter = (u: TextUnit, lay: typeof A, x: number, y: number, alpha: number, scale: number) => {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    const cx = x + u.w / 2;
    ctx.translate(cx, y);
    ctx.scale(scale, scale);
    if (!o.glyphs?.draw(ctx, u.text, -u.w / 2, 0, lay.spec, 0, { fill })) {
      ctx.font = lay.font; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = fill; ctx.fillText(u.text, -u.w / 2, 0);
    }
    ctx.restore();
  };
  const outT = Math.min(1, t * 2), inT = Math.max(0, t * 2 - 1);
  la.forEach((u, i) => {
    const j = pairA.get(i);
    const ya = A.lines[u.line].y;
    if (j === undefined) letter(u, A, u.x, ya - 0.15 * A.size * outT, 1 - outT, 1 - 0.35 * outT);
    else { const v = lb[j]; letter(u, A, u.x + (v.x - u.x) * t, ya + (B.lines[v.line].y - ya) * t, 1, 1); }
  });
  lb.forEach((v, j) => { if (!pairedB.has(j)) letter(v, B, v.x, B.lines[v.line].y + 0.15 * B.size * (1 - inT), inT, 0.65 + 0.35 * inT); });
}

function drawText(ctx: Ctx, n: Node, o: DrawOpts) {
  const p = n.props;
  const mt = Number(p.morph ?? 0);
  if (typeof p.morphTo === 'string' && mt > 0) {
    if (mt >= 1 && !p.morphFrom) { drawText(ctx, { ...n, props: { ...p, text: p.morphTo, morph: 0 }, reveal: undefined }, o); return; }
    if (p.morphMode !== 'outline') { drawTextMagic(ctx, n, o, Math.min(1, mt)); return; }
    if (drawTextMorph(ctx, n, o, Math.min(1, mt))) return;
    // Fallback (font lacks glyphs): crossfade.
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * (1 - Math.min(1, mt));
    drawText(ctx, { ...n, props: { ...p, morph: 0 } }, o);
    ctx.globalAlpha = a * Math.min(1, mt);
    drawText(ctx, { ...n, props: { ...p, text: p.morphTo, morph: 0 }, reveal: undefined }, o);
    ctx.globalAlpha = a;
    return;
  }
  const lay = layoutText(o.glyphs ? glyphMeasurer(o.glyphs, ctxMeasurer(ctx)) : ctxMeasurer(ctx), p);
  const colour = String(p.color ?? '#ffffff');
  // Gradient text (metallic, glowing) spans the whole text block, not each glyph.
  let fill: string | CanvasGradient = colour;
  if (isGradient(colour) && lay.lines.length) {
    const sz = Number(p.size ?? 48);
    const x0 = Math.min(...lay.lines.map((l) => l.x)), x1 = Math.max(...lay.lines.map((l) => l.x + l.w));
    const y0 = Math.min(...lay.lines.map((l) => l.y)) - sz / 2, y1 = Math.max(...lay.lines.map((l) => l.y)) + sz / 2;
    fill = paintFor(ctx, colour, x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  const stroke = p.stroke && Number(p.strokeWidth ?? 0) > 0 ? { stroke: String(p.stroke), strokeWidth: Number(p.strokeWidth) } : {};
  let ls = lay.letterSpacing;
  const setLS = (v: number) => { ls = v; };
  const paint = (text: string, x: number, y: number) => {
    if (o.glyphs?.draw(ctx, text, x, y, lay.spec, ls, { fill, ...stroke })) return;
    // Fallback: canvas text (font file not found).
    ctx.font = lay.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${ls}px`;
    if (stroke.stroke) { ctx.strokeStyle = stroke.stroke; ctx.lineWidth = stroke.strokeWidth!; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };

  const rv = n.reveal;
  if (!rv) {
    setLS(lay.letterSpacing);
    for (const l of lay.lines) paint(l.text, l.x, l.y);
    return;
  }
  const { spec, t } = rv;
  const ease = resolveEase(spec.ease, o.tokens).fn;
  const units: TextUnit[] = spec.unit === 'line'
    ? lay.lines.map((l, i) => ({ text: l.text, x: l.x, w: l.w, line: i }))
    : spec.unit === 'word' ? lay.words : lay.letters;
  setLS(spec.unit === 'letter' ? 0 : lay.letterSpacing);
  units.forEach((u, i) => {
    const s0 = spec.starts?.[i] ?? spec.start + i * spec.stagger;
    const raw = (t - s0) / Math.max(1, spec.dur);
    const e = ease(Math.max(0, Math.min(1, raw)));
    const k = spec.mode === 'in' ? 1 - e : e; // 1 = fully in the "from" state
    const line = lay.lines[u.line];
    const fromOp = spec.from.opacity ?? 1;
    const alpha = 1 + (fromOp - 1) * k;
    if (alpha <= 0.001 && !spec.mask) return;
    const dy = spec.mask && !spec.from.dy ? lay.lineHeight * k * (spec.mode === 'in' ? 1 : -1) : (spec.from.dy ?? 0) * k;
    const dx = (spec.from.dx ?? 0) * k;
    ctx.save();
    if (spec.mask) {
      ctx.beginPath();
      ctx.rect(line.x - lay.size, line.y - lay.lineHeight / 2, line.w + lay.size * 2, lay.lineHeight);
      ctx.clip();
    }
    ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
    // Words can come into focus as they rise (blur shares the same eased progress).
    const bl = (spec.from.blur ?? 0) * k;
    if (bl > 0.25) ctx.filter = `blur(${(bl * o.scale).toFixed(2)}px)`;
    paint(u.text, u.x + dx, line.y + dy);
    ctx.restore();
  });
}

function drawNode(ctx: Ctx, n: Node, o: DrawOpts, W: number, H: number, top: boolean, sceneScale: number) {
  const p = n.props;
  const op = Number(p.opacity ?? 1);
  if (op <= 0.001) return;
  ctx.save();
  const [ax, ay] = top ? anchorPoint(n.layer.anchor, W, H) : [0, 0];
  ctx.translate(ax + Number(p.x ?? 0), ay + Number(p.y ?? 0));
  ctx.rotate((Number(p.rotation ?? 0) * Math.PI) / 180);
  const s = Number(p.scale ?? 1);
  const sx = s * Number(p.scaleX ?? 1), sy = s * Number(p.scaleY ?? 1);
  ctx.scale(sx, sy);
  const devScale = sceneScale * Math.abs(s); // shadowBlur ignores the transform
  ctx.globalAlpha *= op;
  const fx = n.effects;
  if (fx?.blend) ctx.globalCompositeOperation = fx.blend;
  const blur = Number(p.blur ?? fx?.blur ?? 0);
  if (blur > 0) ctx.filter = `blur(${blur * devScale}px)`;

  const body = () => {
    if (n.type === 'text') drawText(ctx, n, o);
    else if (n.type === 'character') drawCharacter(ctx, n, o);
    else if (n.type === 'image') {
      const img = n.layer.asset ? o.images?.get(n.layer.asset) : undefined;
      if (img) {
        const w = Number(p.w ?? img.width), h = Number(p.h ?? img.height);
        // High-quality resampling: bilinear 'low' shimmers under slow zooms.
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      }
    } else if (n.type === 'web') {
      const img = curScene ? o.webFrame?.(n.layer, curScene.sceneId, curScene.local) : undefined;
      if (img) {
        const w = Number(p.w ?? 100), h = Number(p.h ?? 100);
        const r = fitRect(n.layer.web?.fit, img.width, img.height, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, -w / 2 + r.dx, -h / 2 + r.dy, r.dw, r.dh);
      }
    } else if (n.type === 'group') {
      if (n.layer.clip && n.children?.length) {
        const clipPath = shapePath(n.children[0], o);
        if (clipPath) {
          // The first child is the mask shape (in group space); the rest draw inside it.
          const c = n.children[0].props;
          ctx.save();
          const m = new DOMMatrixLike(Number(c.x ?? 0), Number(c.y ?? 0), Number(c.rotation ?? 0), Number(c.scale ?? 1));
          m.applyTo(ctx);
          ctx.clip(clipPath);
          m.invertOn(ctx);
          for (const ch of n.children.slice(1)) drawNode(ctx, ch, o, W, H, false, devScale);
          ctx.restore();
        }
      } else for (const ch of n.children ?? []) drawNode(ctx, ch, o, W, H, false, devScale);
    } else {
      const path = shapePath(n, o);
      if (path) fillStroke(ctx, path, p, n);
    }
  };

  const glow = fx?.glow;
  const gOp = Number(p.glowOpacity ?? glow?.opacity ?? 1);
  if (glow && gOp > 0.001) {
    const gBlur = Number(p.glowBlur ?? glow.blur);
    const passes = glow.passes ?? 2;
    ctx.save();
    ctx.shadowColor = withAlpha(glow.color, Math.min(1, gOp));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    for (let i = 0; i < passes; i++) {
      ctx.shadowBlur = gBlur * devScale * (i + 1) / passes;
      body();
    }
    ctx.restore();
  }
  if (fx?.shadow) {
    ctx.shadowColor = fx.shadow.color;
    ctx.shadowBlur = fx.shadow.blur * devScale;
    ctx.shadowOffsetX = (fx.shadow.x ?? 0) * devScale;
    ctx.shadowOffsetY = (fx.shadow.y ?? 0) * devScale;
  }
  body();
  ctx.restore();
}

/** Tiny helper to apply/undo a translate-rotate-scale without DOMMatrix (not in Node). */
class DOMMatrixLike {
  constructor(private x: number, private y: number, private rot: number, private s: number) {}
  applyTo(ctx: Ctx) { ctx.translate(this.x, this.y); ctx.rotate((this.rot * Math.PI) / 180); ctx.scale(this.s, this.s); }
  invertOn(ctx: Ctx) { ctx.scale(1 / this.s, 1 / this.s); ctx.rotate((-this.rot * Math.PI) / 180); ctx.translate(-this.x, -this.y); }
}

/** Draws one scene (background, camera, layers) in design units. */
export function drawScene(ctx: Ctx, sf: SceneFrame, W: number, H: number, o: DrawOpts) {
  const outer = curScene;
  curScene = sf;
  try { drawSceneNodes(ctx, sf, W, H, o); } finally { curScene = outer; }
}

function drawSceneNodes(ctx: Ctx, sf: SceneFrame, W: number, H: number, o: DrawOpts) {
  if (!o.transparent) paintBackground(ctx, sf.background, W, H);
  ctx.save();
  const { x, y, zoom, rotation } = sf.camera;
  ctx.translate(W / 2, H / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 - x, -H / 2 - y);
  for (const n of sf.nodes) if (!isScreenSpace(n) && !(o.transparent && n.layer.role === 'ambient')) drawNode(ctx, n, o, W, H, true, o.scale * zoom);
  ctx.restore();
  // Captions sit on the screen, not in the world: camera moves never push them around.
  for (const n of sf.nodes) if (isScreenSpace(n)) drawNode(ctx, n, o, W, H, true, o.scale);
}

// Offscreen canvases reused across frames (allocating two full-size canvases per
// transition frame caused GC/texture hitches in the preview).
const pools = new WeakMap<MakeCanvas, Map<string, CanvasLike>>();
function pooled(make: MakeCanvas, w: number, h: number, slot: number): CanvasLike {
  let pool = pools.get(make);
  if (!pool) { pool = new Map(); pools.set(make, pool); }
  const key = `${w}x${h}#${slot}`;
  let c = pool.get(key);
  if (!c) {
    // Bounded: drop the oldest size (each entry is a full frame of pixels).
    while (pool.size >= 12) pool.delete(pool.keys().next().value!);
    c = make(w, h);
    pool.set(key, c);
  } else { pool.delete(key); pool.set(key, c); }
  return c;
}

const BLUR_STEPS = [1.5, 2, 3, 4, 6];
const easeIn = (u: number) => u * u * u;
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/** Draws a full frame (including transitions) into ctx at o.scale device px per design px. */
export function drawFrame(ctx: Ctx, fs: FrameState, o: DrawOpts) {
  const W = fs.format.w, H = fs.format.h;
  ctx.save();
  ctx.setTransform(o.scale, 0, 0, o.scale, 0, 0);
  const tr = fs.transition;
  if (!tr) { drawScene(ctx, fs.current, W, H, o); ctx.restore(); return; }

  const dw = Math.round(W * o.scale), dh = Math.round(H * o.scale);
  const layer = (sf: SceneFrame, slot: number) => {
    const c = pooled(o.makeCanvas, dw, dh, slot);
    const cx = c.getContext('2d');
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.globalAlpha = 1; cx.filter = 'none'; cx.globalCompositeOperation = 'source-over';
    cx.clearRect(0, 0, dw, dh);
    cx.setTransform(o.scale, 0, 0, o.scale, 0, 0);
    drawScene(cx, sf, W, H, o);
    return c;
  };
  const out = layer(tr.outgoing, 0), inc = layer(fs.current, 1);
  const p = tr.progress;
  const blit = (c: CanvasLike, alpha = 1, blurPx = 0, dx = 0, dy = 0, scale = 1) => {
    if (alpha <= 0.001) return;
    let src = c, k = 1;
    if (blurPx > 0.75) {
      // Blur a downscaled copy and scale it back up. Visually the same (the blur
      // removes that detail anyway) and ~k² cheaper, so transitions don't hitch.
      // k in a few fixed steps, so the scratch canvas keeps one of a handful of sizes
      // instead of a new size (a new allocation) on every frame of the blur.
      const kr = blurPx / 2.5;
      k = BLUR_STEPS.find((x) => x >= kr) ?? 6;
      const sw = Math.max(1, Math.round(dw / k)), sh = Math.max(1, Math.round(dh / k));
      const small = pooled(o.makeCanvas, sw, sh, 2 + (c === out ? 0 : 1));
      const sx = small.getContext('2d');
      sx.setTransform(1, 0, 0, 1, 0, 0);
      sx.globalAlpha = 1; sx.globalCompositeOperation = 'source-over';
      sx.clearRect(0, 0, sw, sh);
      sx.filter = `blur(${blurPx / k}px)`;
      sx.drawImage(c as unknown as CanvasImageSource, 0, 0, sw, sh);
      sx.filter = 'none';
      src = small;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.filter = 'none';
    ctx.translate(dw / 2 + dx, dh / 2 + dy);
    ctx.scale(scale, scale);
    ctx.drawImage(src as unknown as CanvasImageSource, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  };
  const dir = String(tr.params.direction ?? 'left');
  const vx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, vy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
  switch (tr.preset) {
    case 'cut.dip': {
      // Darken ~40% around the cut: out fades to dark in the first half, in lifts from dark.
      const k = p < 0.5 ? p * 2 : (1 - p) * 2;
      blit(p < 0.5 ? out : inc);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.4 * k; ctx.fillStyle = String(tr.params.color ?? '#000'); ctx.fillRect(0, 0, dw, dh); ctx.restore();
      break;
    }
    case 'cut.crossfade': blit(out); blit(inc, easeInOut(p)); break;
    case 'cut.whip': {
      const e = easeInOut(p), blurPx = Math.sin(p * Math.PI) * 40 * o.scale;
      blit(out, 1, blurPx, -vx * e * dw, -vy * e * dh);
      blit(inc, 1, blurPx, vx * (1 - e) * dw, vy * (1 - e) * dh);
      break;
    }
    case 'cut.flood': {
      // First half: colour sweeps in over outgoing; second half: sweeps away revealing incoming.
      const color = String(tr.params.color ?? '#ff5a36');
      const first = p < 0.5, u = easeInOut(first ? p * 2 : (p - 0.5) * 2);
      blit(first ? out : inc);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = color;
      const horiz = vx !== 0, sign = horiz ? -vx : -vy;
      const size = horiz ? dw : dh;
      const a = first ? 0 : u * size, b = first ? u * size : size;
      const from = sign > 0 ? a : size - b, len = b - a;
      if (horiz) ctx.fillRect(from, 0, len, dh); else ctx.fillRect(0, from, dw, len);
      ctx.restore();
      break;
    }
    case 'cut.blurSwap': {
      const bo = p * 30 * o.scale, bi = (1 - p) * 30 * o.scale;
      blit(out, 1 - p, bo);
      blit(inc, p, bi);
      break;
    }
    case 'cut.zoomThrough': {
      const e = easeIn(p);
      blit(out, 1 - e, 0, 0, 0, 1 + e * 1.5);
      blit(inc, e, 0, 0, 0, 0.92 + 0.08 * e);
      break;
    }
    default: blit(inc);
  }
  ctx.restore();
}
