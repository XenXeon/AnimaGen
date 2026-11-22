// Canvas 2D renderer. Draws a FrameState into any CanvasRenderingContext2D-like
// context: Chrome's canvas (review page) or @napi-rs/canvas (export). Phase 0
// measured these as pixel-identical for everything except text anti-aliasing.
import type { FrameState, Node, SceneFrame } from './evaluate.js';
import { anchorPoint } from './geometry.js';
import { layoutText, glyphMeasurer, type Measurer, type TextUnit } from './text.js';
import type { GlyphText } from './fonts.js';
import { resolveEase } from './easing.js';
import { withAlpha } from './color.js';
import type { Tokens } from './tokens.js';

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
}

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
  if (n.type === 'path') return new o.Path2D(String(p.d ?? ''));
  return null;
}

function fillStroke(ctx: Ctx, path: Path2D, p: Node['props']) {
  if (p.fill !== undefined && p.fill !== 'none') { ctx.fillStyle = String(p.fill); ctx.fill(path); }
  const sw = Number(p.strokeWidth ?? 0);
  if (p.stroke && sw > 0) {
    ctx.strokeStyle = String(p.stroke);
    ctx.lineWidth = sw;
    ctx.lineCap = (p.lineCap as CanvasLineCap) ?? 'round';
    ctx.lineJoin = (p.lineJoin as CanvasLineJoin) ?? 'round';
    ctx.stroke(path);
  }
}

function drawText(ctx: Ctx, n: Node, o: DrawOpts) {
  const p = n.props;
  const lay = layoutText(o.glyphs ? glyphMeasurer(o.glyphs, ctxMeasurer(ctx)) : ctxMeasurer(ctx), p);
  const fill = String(p.color ?? '#ffffff');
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
    else if (n.type === 'image') {
      const img = n.layer.asset ? o.images?.get(n.layer.asset) : undefined;
      if (img) {
        const w = Number(p.w ?? img.width), h = Number(p.h ?? img.height);
        // High-quality resampling: bilinear 'low' shimmers under slow zooms.
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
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
      if (path) fillStroke(ctx, path, p);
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
  paintBackground(ctx, sf.background, W, H);
  ctx.save();
  const { x, y, zoom, rotation } = sf.camera;
  ctx.translate(W / 2, H / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 - x, -H / 2 - y);
  for (const n of sf.nodes) drawNode(ctx, n, o, W, H, true, o.scale * zoom);
  ctx.restore();
}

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
  const layer = (sf: SceneFrame) => {
    const c = o.makeCanvas(dw, dh);
    const cx = c.getContext('2d');
    cx.setTransform(o.scale, 0, 0, o.scale, 0, 0);
    drawScene(cx, sf, W, H, o);
    return c;
  };
  const out = layer(tr.outgoing), inc = layer(fs.current);
  const p = tr.progress;
  const blit = (c: CanvasLike, alpha = 1, filter = 'none', dx = 0, dy = 0, scale = 1) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.filter = filter;
    ctx.translate(dw / 2 + dx, dh / 2 + dy);
    ctx.scale(scale, scale);
    ctx.drawImage(c as unknown as CanvasImageSource, -dw / 2, -dh / 2);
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
      blit(out, 1, `blur(${blurPx}px)`, -vx * e * dw, -vy * e * dh);
      blit(inc, 1, `blur(${blurPx}px)`, vx * (1 - e) * dw, vy * (1 - e) * dh);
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
      blit(out, 1 - p, `blur(${bo}px)`);
      blit(inc, p, `blur(${bi}px)`);
      break;
    }
    case 'cut.zoomThrough': {
      const e = easeIn(p);
      blit(out, 1 - e, 'none', 0, 0, 1 + e * 1.5);
      blit(inc, e, 'none', 0, 0, 0.92 + 0.08 * e);
      break;
    }
    default: blit(inc);
  }
  ctx.restore();
}
