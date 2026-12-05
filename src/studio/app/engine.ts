// The real engine in the browser: glyph fonts fetched from the studio server,
// CPU-backed canvases (smooth sub-pixel text), styled frames and the small live
// previews used by the motion library.
import type { Layer, MotionInstance, Project } from '../../schema/types.js';
import { evaluate, prepare, type Prepared } from '../../core/evaluate.js';
import { drawFrame, ctxMeasurer, type DrawOpts, type ImageLike, type Ctx } from '../../core/draw.js';
import { applyStyle, type StyleSpec } from '../../core/styles.js';
import { GlyphText, specOf, type FaceInfo, type LoadedFace } from '../../core/fonts.js';
import { glyphMeasurer } from '../../core/text.js';
import { clearEaseCache } from '../../core/easing.js';
import opentype from 'opentype.js';
import { webFrameIndex } from '../../core/webtime.js';

/**
 * CPU-backed canvas. Chrome's GPU canvas draws small concave paths (glyph
 * outlines) through a cached-mask atlas at quantized scales, so slowly zooming
 * text stair-steps there (measured stepping ratio 1.93 vs 0.60 on CPU raster).
 */
export function cpuCanvas(w: number, h: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
  c.getContext('2d', { willReadFrequently: true });
  return c;
}
export const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

const familyFaces = new Map<string, LoadedFace[]>();
export const glyphs = new GlyphText({ faces: (f) => familyFaces.get(f.toLowerCase()) ?? [] }, Path2D);
export const measurer = glyphMeasurer(glyphs, ctxMeasurer(ctx2d(cpuCanvas(4, 4)) as unknown as Ctx));
const familyLoads = new Map<string, Promise<void>>();
let projectId = '';

function loadFamily(fam: string): Promise<void> {
  const key = fam.toLowerCase();
  let p = familyLoads.get(key);
  if (!p) {
    p = (async () => {
      try {
        const infos: FaceInfo[] = await (await fetch(`/fonts/family?name=${encodeURIComponent(fam)}&project=${encodeURIComponent(projectId)}`)).json();
        const faces = (await Promise.all(infos.map(async (info) => {
          try {
            const buf = await (await fetch(`/fonts/file?key=${encodeURIComponent(info.key)}`)).arrayBuffer();
            return { ...info, font: opentype.parse(buf) } as LoadedFace;
          } catch { return null; }
        }))).filter((x): x is LoadedFace => !!x);
        familyFaces.set(key, faces);
      } catch { familyFaces.set(key, []); }
    })();
    familyLoads.set(key, p);
  }
  return p;
}

export function fontsMissing(): string[] { return [...familyFaces].filter(([, f]) => !f.length).map(([k]) => k); }

/** Loads every font the project uses, then prepares it for drawing. */
export async function prepareProject(project: Project, id: string): Promise<Prepared> {
  projectId = id;
  clearEaseCache();
  const families = new Set<string>(['Segoe UI']);
  const first = prepare(project, { measurer });
  for (const ps of first.scenes) for (const [lid, props] of ps.base) if (ps.layers.get(lid)?.layer.type === 'text') families.add(specOf(props).family);
  await Promise.all([...families].map(loadFamily));
  glyphs.invalidate();
  return prepare(project, { measurer });
}

const images = new Map<string, ImageLike>();
export async function loadImages(project: Project, id: string) {
  for (const [aid, a] of Object.entries(project.assets ?? {})) {
    if (a.kind === 'audio' || a.kind === 'font' || /\.(wav|mp3|m4a|ogg|ttf|otf)$/i.test(a.path)) continue;
    const key = `${id}|${aid}|${a.path}`;
    if (images.has(key)) { images.set(aid, images.get(key)!); continue; }
    const img = new Image();
    img.src = `/api/p/${encodeURIComponent(id)}/files/${a.path}`;
    try { await img.decode(); images.set(key, img as unknown as ImageLike); images.set(aid, img as unknown as ImageLike); } catch { /* lint reports missing assets */ }
  }
}
/** Library pictures referenced as "lib:<id>/<file>" (creator previews before a character is in a project). */
export async function loadLibImages(spec: { image?: string; faces?: Record<string, string> }) {
  const refs = [spec.image, ...Object.values(spec.faces ?? {})].filter((v): v is string => !!v && v.startsWith('lib:') && !images.has(v));
  await Promise.all(refs.map(async (ref) => {
    const img = new Image();
    img.src = `/api/characters/file?f=${encodeURIComponent(ref.slice(4))}`;
    try { await img.decode(); images.set(ref, img as unknown as ImageLike); } catch { /* missing file: drawn as a placeholder */ }
  }));
}
export const imageSize =(aid: string): [number, number] | undefined => { const i = images.get(aid); return i ? [i.width, i.height] : undefined; };

// One canvas maker for the whole page: the engine pools its scratch canvases per maker,
// so a fresh closure per frame meant two new full-size canvases on every transition frame
// (hundreds of MB a second while playing, freed only when the GC got round to it).
const makeCanvas = ((w: number, h: number) => cpuCanvas(w, h)) as unknown as DrawOpts['makeCanvas'];
export function drawOpts(prep: Prepared, scale: number): DrawOpts {
  return { scale, tokens: prep.tokens, images, Path2D, glyphs, makeCanvas, webFrame };
}

// ---- web layers: baked frames fetched from Studio, decoded off the main thread ----
interface WebBake { key: string; size: string; fps: number; duration: number; frames: number[]; stale?: boolean; liveBase?: string }
let webBakes: Record<string, WebBake | null> = {};
const webFrames = new Map<string, ImageLike>(); // url -> decoded frame (LRU)
const webPending = new Set<string>();
const webShown = new Map<string, ImageLike>(); // last frame drawn per layer: held while the next one loads
const placeholders = new Map<string, ImageLike>();
let onWebFrame: (() => void) | null = null;
/** Called when a frame that was loading arrives (the editor redraws). */
export function setWebRedraw(fn: () => void) { onWebFrame = fn; }
/** Which bake each web layer has (call after load and after a bake job). */
export async function loadWebBakes(project: Project, id: string) {
  const has = (ls: Layer[] = []): boolean => ls.some((l) => l.type === 'web' || has(l.children));
  if (!project.scenes.some((s) => has(s.layers))) { webBakes = {}; return; }
  try { webBakes = await (await fetch(`/api/p/${encodeURIComponent(id)}/web`)).json(); } catch { webBakes = {}; }
  webShown.clear();
}
export const webBakeOf = (layerId: string) => webBakes[layerId] ?? null;

function placeholder(layer: Layer): ImageLike {
  const name = layer.name ?? layer.web?.src?.split('/').slice(-2, -1)[0] ?? layer.id;
  const k = `${layer.id}|${name}`;
  let c = placeholders.get(k);
  if (!c) {
    const cv = cpuCanvas(640, 360), g = ctx2d(cv);
    g.fillStyle = 'rgba(30,34,48,0.85)'; g.fillRect(0, 0, 640, 360);
    g.strokeStyle = 'rgba(140,160,255,0.9)'; g.setLineDash([14, 10]); g.lineWidth = 4; g.strokeRect(6, 6, 628, 348);
    g.fillStyle = '#e8ecff'; g.font = '600 34px "Segoe UI", sans-serif'; g.textAlign = 'center';
    g.fillText(`Web page: ${name}`, 320, 170);
    g.fillStyle = '#9aa6d8'; g.font = '26px "Segoe UI", sans-serif';
    g.fillText('Not captured yet · Bake in the inspector', 320, 220);
    c = cv as unknown as ImageLike;
    placeholders.set(k, c);
  }
  return c;
}

function webFrame(layer: Layer, _sceneId: string, local: number): ImageLike | undefined {
  const b = webBakes[layer.id];
  if (!layer.web || !b || !b.frames.length) return placeholder(layer);
  // Partial bakes: the nearest captured frame.
  let i = webFrameIndex(layer.web, local, b.fps, b.duration);
  if (!b.frames.includes(i)) i = b.frames.reduce((best, f) => (Math.abs(f - i) < Math.abs(best - i) ? f : best), b.frames[0]);
  const url = `/api/p/${encodeURIComponent(projectId)}/webframe?layer=${encodeURIComponent(layer.id)}&key=${b.key}&size=${b.size}&i=${i}`;
  const hit = webFrames.get(url);
  if (hit) { webFrames.delete(url); webFrames.set(url, hit); webShown.set(layer.id, hit); return hit; }
  if (!webPending.has(url)) {
    webPending.add(url);
    // Bytes, not an image URL (like /sound): decoded with createImageBitmap.
    void fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((bl) => createImageBitmap(bl)).then((bm) => {
      webFrames.set(url, bm as unknown as ImageLike);
      while (webFrames.size > 48) webFrames.delete(webFrames.keys().next().value!);
      onWebFrame?.();
    }).catch(() => { /* missing frame: the placeholder or the last frame stays */ }).finally(() => webPending.delete(url));
  }
  return webShown.get(layer.id);
}

/** Draws time t (fractional ok) into a canvas, with the style kit unless disabled. */
export function drawAt(c: HTMLCanvasElement, prep: Prepared, t: number, o: { style?: boolean | StyleSpec } = {}) {
  const cx = ctx2d(c);
  cx.setTransform(1, 0, 0, 1, 0, 0);
  const fs = evaluate(prep, t);
  drawFrame(cx as unknown as Ctx, fs, drawOpts(prep, c.width / prep.format.w));
  const spec = typeof o.style === 'object' ? o.style : o.style === false ? undefined : fs.style;
  if (spec && spec.kit !== 'none') {
    const img = cx.getImageData(0, 0, c.width, c.height);
    applyStyle(img.data, c.width, c.height, spec, t);
    cx.putImageData(img, 0, 0);
  }
  return fs;
}

/**
 * A tiny one-scene project holding just `layer` (centred) and one motion, used
 * to preview an animation on the element itself before applying it.
 */
export function miniProject(project: Project, layer: Layer | null, motion: Omit<MotionInstance, 'id' | 'target' | 'at'> & { target?: string }, frames = 54): Project {
  const fmt = project.formats[0];
  const sample: Layer = layer ? JSON.parse(JSON.stringify(layer)) : { id: 'sample', type: 'text', anchor: 'center', props: { text: 'Aa', size: Math.round(fmt.h * 0.22), weight: 700, color: '{color.fg}', font: '{type.family.display}' } };
  sample.anchor = 'center';
  // Fit the element to the thumbnail: tiny dots and huge titles both read clearly.
  const p = sample.props;
  const s0 = Number(p.scale ?? 1);
  let w = 200, hh = 200;
  if (sample.type === 'rect' || sample.type === 'ellipse' || sample.type === 'image') { w = Number(p.w ?? 100); hh = Number(p.h ?? 100); }
  else if (sample.type === 'text') { const size = Number(p.size ?? 64); const longest = Math.max(...String(p.text ?? '').split('\n').map((l) => l.length), 1); w = Math.min(Number(p.maxWidth ?? Infinity), size * 0.55 * longest); hh = size * 1.2; }
  const fit = Math.min((fmt.w * 0.7) / Math.max(1, w * s0), (fmt.h * 0.45) / Math.max(1, hh * s0));
  p.scale = +(s0 * Math.max(0.15, Math.min(8, fit))).toFixed(3);
  sample.props = { ...p, x: 0, y: 0, ...(sample.type === 'text' ? { align: 'center' } : {}) };
  delete sample.hidden;
  const target = motion.target === 'camera' ? 'camera' : sample.id;
  return {
    ...project,
    style: undefined,
    cues: { markers: [] },
    audio: { tracks: [] },
    scenes: [{
      id: 'preview', durationFrames: frames, background: project.scenes[0]?.background ?? '{color.bg}', layers: [sample],
      motions: [{ id: 'm_preview', ...motion, target, at: 6 } as MotionInstance],
    }],
  };
}
