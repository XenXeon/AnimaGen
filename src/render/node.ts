// Node rendering helpers on @napi-rs/canvas: asset loading, single frames,
// debug overlays, contact sheets (board / review sheet).
import { createCanvas, loadImage, Image, Path2D, GlobalFonts, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Project } from '../schema/types.js';
import { evaluate, prepare, type Prepared } from '../core/evaluate.js';
import { drawFrame, ctxMeasurer, type DrawOpts, type Ctx, type ImageLike } from '../core/draw.js';
import { screenBoxes } from '../core/geometry.js';
import { glyphMeasurer, type Measurer } from '../core/text.js';
import { nodeGlyphText, registerFontFile } from './fonts-node.js';
import { exposure, motionPx, samplesFor, type MotionBlurOpts } from './motionblur.js';
import { applyStyle } from '../core/styles.js';
import { webFrameIndex } from '../core/webtime.js';
import { currentBakes, type Bake } from './webcache.js';

let measureCtx: SKRSContext2D | null = null;
/** Glyph-accurate measurer (font file metrics), falling back to canvas measureText. */
export function nodeMeasurer(): Measurer {
  if (!measureCtx) measureCtx = createCanvas(8, 8).getContext('2d');
  return glyphMeasurer(nodeGlyphText(), ctxMeasurer(measureCtx as unknown as Ctx));
}

export async function loadAssets(project: Project, dir: string): Promise<Map<string, ImageLike>> {
  const map = new Map<string, ImageLike>();
  for (const [id, a] of Object.entries(project.assets ?? {})) {
    const p = join(dir, a.path);
    if (a.kind === 'font' || /\.(ttf|otf)$/i.test(a.path)) { if (existsSync(p)) { GlobalFonts.registerFromPath(p); registerFontFile(p, `asset:${id}`); } continue; }
    if (a.kind === 'audio' || /\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(a.path)) continue;
    if (!existsSync(p)) continue;
    map.set(id, (await loadImage(readFileSync(p))) as unknown as ImageLike);
  }
  return map;
}

export function imageSizer(images: Map<string, ImageLike>) {
  return (asset: string): [number, number] | undefined => {
    const i = images.get(asset);
    return i ? [i.width, i.height] : undefined;
  };
}

/** Baked web-layer frames: per frame, the largest current bake that has it; decoded on demand, 8 kept. */
export function webFrameProvider(dir: string, fps: number): NonNullable<DrawOpts['webFrame']> {
  const bakes = new Map<string, { b: Bake; has: Set<number> }[]>();
  const decoded = new Map<string, ImageLike>();
  return (layer, _sceneId, local) => {
    if (!layer.web) return undefined;
    let list = bakes.get(layer.id);
    if (!list) { list = currentBakes(dir, layer, fps).map((b) => ({ b, has: new Set(b.meta.frames) })); bakes.set(layer.id, list); }
    if (!list.length) return undefined;
    const m0 = list[0].b.meta;
    const idx = webFrameIndex(layer.web, local, m0.fps, m0.duration);
    const b = (list.find((x) => x.has.has(idx)) ?? list[0]).b;
    const file = join(b.dir, `f${String(idx).padStart(6, '0')}.png`);
    let img = decoded.get(file);
    if (img) { decoded.delete(file); decoded.set(file, img); return img; }
    if (!existsSync(file)) return undefined;
    const im = new Image();
    im.src = readFileSync(file); // decodes synchronously
    img = im as unknown as ImageLike;
    decoded.set(file, img);
    if (decoded.size > 8) decoded.delete(decoded.keys().next().value!);
    return img;
  };
}

export interface NodeRenderer {
  prep: Prepared;
  W: number; H: number; scale: number; outW: number; outH: number;
  canvas: Canvas;
  ctx: SKRSContext2D;
  opts: DrawOpts;
  images: Map<string, ImageLike>;
  render(frame: number): Canvas;
  /** Renders frame f (fractional allowed) with optional motion blur; returns RGBA bytes (a reused buffer). */
  renderBuffer(frame: number, mb?: MotionBlurOpts | null): { data: Uint8Array; samples: number };
}

export async function makeRenderer(project: Project, dir: string, o: { formatId?: string; width?: number; scale?: number; transparent?: boolean } = {}): Promise<NodeRenderer> {
  const prep = prepare(project, { formatId: o.formatId, measurer: nodeMeasurer() });
  if (prep.errors.length) throw new Error('project has errors:\n  ' + prep.errors.join('\n  '));
  const W = prep.format.w, H = prep.format.h;
  const scale = o.scale ?? (o.width ? o.width / W : 1);
  const outW = Math.round(W * scale / 2) * 2, outH = Math.round(H * scale / 2) * 2; // even dims for yuv420p
  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext('2d');
  const images = await loadAssets(project, dir);
  const opts: DrawOpts = {
    scale, tokens: prep.tokens, images, Path2D: Path2D as unknown as DrawOpts['Path2D'],
    // ANIMAGEN_CANVAS_TEXT=1 forces the old bitmap-glyph path (diagnostics only).
    glyphs: process.env.ANIMAGEN_CANVAS_TEXT ? undefined : nodeGlyphText(),
    makeCanvas: (w, h) => createCanvas(w, h) as unknown as ReturnType<DrawOpts['makeCanvas']>,
    transparent: o.transparent,
    webFrame: webFrameProvider(dir, prep.fps),
  };
  /** Draws the frame without the style kit (motion blur accumulates these, then styles once). */
  const drawRaw = (frame: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, outW, outH);
    const fs = evaluate(prep, frame);
    drawFrame(ctx as unknown as Ctx, fs, opts);
    return fs;
  };
  /** Final look of one instant: frame + style kit. */
  const render = (frame: number) => {
    const fs = drawRaw(frame);
    if (fs.style && fs.style.kit !== 'none') {
      const img = ctx.getImageData(0, 0, outW, outH);
      applyStyle(img.data, outW, outH, fs.style, frame);
      ctx.putImageData(img, 0, 0);
    }
    return canvas;
  };
  let acc: Uint32Array | null = null;
  let out: Uint8Array | null = null;
  const measurer = nodeMeasurer();
  const sizer = imageSizer(images);
  return {
    prep, W, H, scale, outW, outH, canvas, ctx, opts, images, render,
    renderBuffer(frame, mb) {
      let samples = 1;
      let window: [number, number] = [frame, frame];
      if (mb) {
        window = exposure(prep, frame, mb);
        samples = samplesFor(motionPx(prep, window[0], window[1], scale, measurer, sizer), mb);
      }
      if (samples <= 1) return { data: render(frame).data(), samples: 1 };
      acc ??= new Uint32Array(outW * outH * 4);
      out ??= new Uint8Array(outW * outH * 4);
      acc.fill(0);
      let style: ReturnType<typeof evaluate>['style'];
      for (let k = 0; k < samples; k++) {
        const t = window[0] + ((k + 0.5) / samples) * (window[1] - window[0]);
        style = drawRaw(t).style;
        const d = canvas.data();
        for (let i = 0; i < d.length; i++) acc[i] += d[i];
      }
      const half = samples >> 1;
      for (let i = 0; i < acc.length; i++) out[i] = ((acc[i] + half) / samples) | 0;
      // Style once, on the blurred image: patterns (dither, halftone) stay crisp.
      if (style && style.kit !== 'none') applyStyle(out, outW, outH, style, frame);
      return { data: out, samples };
    },
  };
}

/** Draws debug overlays (grid, safe area, element ids/boxes) on top of a rendered frame. */
export function drawOverlays(r: NodeRenderer, frame: number, kinds: Set<string>) {
  const ctx = r.ctx;
  ctx.save();
  ctx.setTransform(r.scale, 0, 0, r.scale, 0, 0);
  const lw = 1.5 / r.scale;
  if (kinds.has('grid')) {
    ctx.strokeStyle = 'rgba(0,255,200,0.45)';
    ctx.lineWidth = lw;
    ctx.font = `${Math.round(18)}px "Segoe UI"`;
    ctx.fillStyle = 'rgba(0,255,200,0.8)';
    for (let i = 1; i < 6; i++) {
      ctx.beginPath(); ctx.moveTo((i * r.W) / 6, 0); ctx.lineTo((i * r.W) / 6, r.H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i * r.H) / 6); ctx.lineTo(r.W, (i * r.H) / 6); ctx.stroke();
    }
    for (let c = 0; c < 6; c++) for (let row = 0; row < 6; row++) ctx.fillText(String.fromCharCode(65 + c) + (row + 1), (c * r.W) / 6 + 6, (row * r.H) / 6 + 20);
  }
  if (kinds.has('safe')) {
    const f = r.prep.format;
    const key = f.safe?.replace(/[{}]/g, '') ?? (f.w > f.h * 1.2 ? 'layout.safe.16x9' : f.h > f.w * 1.2 ? 'layout.safe.9x16' : 'layout.safe.1x1');
    const [t, rr, b, l] = (r.prep.tokens.get(key) as { inset: number[] }).inset;
    ctx.strokeStyle = 'rgba(255,200,0,0.8)';
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 2 / r.scale;
    ctx.strokeRect(l * r.W, t * r.H, r.W * (1 - l - rr), r.H * (1 - t - b));
    ctx.setLineDash([]);
  }
  if (kinds.has('ids') || kinds.has('bboxes')) {
    const fs = evaluate(r.prep, frame);
    const boxes = screenBoxes(fs.current, r.W, r.H, nodeMeasurer(), imageSizer(r.images));
    ctx.font = `600 16px "Segoe UI"`;
    for (const b of boxes) {
      if (b.opacity < 0.05) continue;
      ctx.strokeStyle = 'rgba(255,60,200,0.9)';
      ctx.lineWidth = lw;
      ctx.strokeRect(b.box[0], b.box[1], b.box[2], b.box[3]);
      if (kinds.has('ids')) {
        const label = b.id;
        const w = ctx.measureText(label).width + 8;
        ctx.fillStyle = 'rgba(255,60,200,0.9)';
        ctx.fillRect(b.box[0], b.box[1] - 20, w, 20);
        ctx.fillStyle = '#fff';
        ctx.fillText(label, b.box[0] + 4, b.box[1] - 5);
      }
    }
  }
  ctx.restore();
}

export interface Panel { frame: number; title: string; lines?: string[] }

/** Builds a numbered contact sheet PNG from panels. */
export function contactSheet(r: NodeRenderer, panels: Panel[], o: { cols?: number; thumbW?: number; heading?: string } = {}): Buffer {
  const cols = Math.min(o.cols ?? 4, Math.max(1, panels.length));
  const thumbW = o.thumbW ?? 480;
  const thumbH = Math.round((thumbW * r.H) / r.W);
  const capH = 74, pad = 16, headH = o.heading ? 56 : 0;
  const rows = Math.ceil(panels.length / cols);
  const sheet = createCanvas(pad + cols * (thumbW + pad), headH + pad + rows * (thumbH + capH + pad));
  const sc = sheet.getContext('2d');
  sc.fillStyle = '#16161c';
  sc.fillRect(0, 0, sheet.width, sheet.height);
  if (o.heading) { sc.fillStyle = '#f5f3ee'; sc.font = '600 26px "Segoe UI"'; sc.fillText(o.heading, pad, 38); }
  panels.forEach((p, i) => {
    const x = pad + (i % cols) * (thumbW + pad), y = headH + pad + Math.floor(i / cols) * (thumbH + capH + pad);
    const frame = r.render(p.frame);
    sc.drawImage(frame, x, y, thumbW, thumbH);
    sc.fillStyle = '#ff5a36';
    sc.fillRect(x, y, 34, 26);
    sc.fillStyle = '#fff';
    sc.font = '700 16px "Segoe UI"';
    sc.fillText(String(i + 1), x + 9, y + 19);
    sc.fillStyle = '#f5f3ee';
    sc.font = '600 15px "Segoe UI"';
    const secs = (p.frame / r.prep.fps).toFixed(2);
    sc.fillText(`${p.title}  ·  f${p.frame}  ·  ${secs}s`.slice(0, 70), x, y + thumbH + 20);
    sc.fillStyle = '#a9a6b2';
    sc.font = '14px "Segoe UI"';
    (p.lines ?? []).slice(0, 3).forEach((l, j) => sc.fillText(l.slice(0, 72), x, y + thumbH + 40 + j * 17));
  });
  return sheet.toBuffer('image/png');
}
