// Web layers: the bake pass. Every web layer's frames are captured once by a headless browser
// into projects/<p>/.animagen/web-cache/<layer>/<key>/f<index>.png and reused until the page,
// its settings or its size change. The native engine then draws them like images. Node only.
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import type { Layer, Project, WebSpec } from '../schema/types.js';
import { evaluate, prepare, sceneStarts } from '../core/evaluate.js';
import { screenBoxes } from '../core/geometry.js';
import { resolveViewport, webFrameIndex } from '../core/webtime.js';
import { nodeMeasurer } from './node.js';
import { findBrowser, launchBrowser, type GpuMode, type WebBrowser } from './webbrowser.js';

export { findBrowser } from './webbrowser.js';

export interface WebBakeLayer { id: string; key: string; frames: number; cached: boolean; dir: string }
export interface WebBakeReport { renderer: string | null; gpu: boolean | null; layers: WebBakeLayer[] }
export interface WebMeta { renderer: string; gpu: boolean; frames: number[]; size: [number, number]; viewport: [number, number]; duration: number; fps: number; createdAt: string; network: string[] }

export interface BakeOptions {
  range?: [number, number];
  /** Output pixels per design pixel (the render's scale). */
  scale: number;
  gpu?: GpuMode;
  force?: boolean;
  layer?: string;
  readyMs?: number;
  onProgress?: (done: number, total: number, layer: string) => void;
  signal?: AbortSignal;
}

export const webCacheDir = (dir: string, layerId: string, key: string) => join(dir, '.animagen', 'web-cache', layerId, key);

interface Found { layer: Layer; sceneId: string; start: number; length: number }

/** Every web layer (inside groups too) with its scene's start and length. */
export function webLayers(project: Project): Found[] {
  const starts = sceneStarts(project), out: Found[] = [];
  project.scenes.forEach((s, i) => {
    const walk = (ls: Layer[]) => { for (const l of ls) { if (l.type === 'web') out.push({ layer: l, sceneId: s.id, start: starts[i], length: s.durationFrames }); if (l.children) walk(l.children); } };
    walk(s.layers ?? []);
  });
  return out;
}

/** Files of a page's folder, hashed with everything that changes the captured pixels. */
function cacheKey(dir: string, spec: WebSpec, viewport: [number, number], size: [number, number], fps: number): string {
  const h = createHash('sha256');
  const folder = join(dir, dirname(spec.src ?? '.'));
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'node_modules' && !f.startsWith('.')) walk(p); } else files.push(p); } };
  if (existsSync(folder)) walk(folder);
  for (const f of files) { h.update(relative(folder, f)); h.update(readFileSync(f)); }
  h.update(JSON.stringify({ src: spec.src, vars: spec.vars ?? {}, viewport, size, fps, rate: spec.rate ?? 1, offset: spec.offset ?? 0, transparent: spec.transparent !== false }));
  return h.digest('hex').slice(0, 16);
}

/** The largest on-screen size the layer reaches over its scene (sampled every 5 frames and at its end). */
function maxBox(project: Project, f: Found, measurer = nodeMeasurer()): [number, number] {
  const prep = prepare(project, { measurer });
  let w = 0, h = 0;
  const frames = new Set<number>();
  for (let i = 0; i < f.length; i += 5) frames.add(f.start + i);
  frames.add(f.start + f.length - 1);
  for (const g of frames) {
    const fs = evaluate(prep, g);
    if (fs.current.sceneId !== f.sceneId) continue;
    const b = screenBoxes(fs.current, prep.format.w, prep.format.h, measurer).find((x) => x.id === f.layer.id);
    if (b) { w = Math.max(w, b.box[2]); h = Math.max(h, b.box[3]); }
  }
  if (!w || !h) { w = Number(f.layer.props.w ?? prep.format.w); h = Number(f.layer.props.h ?? prep.format.h); }
  return [w, h];
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm' };

/** HyperFrames' page runtime (seek protocol + adapters), when @hyperframes/core is installed. */
function hfRuntime(): string | null {
  try { const req = createRequire(import.meta.url); return join(dirname(req.resolve('@hyperframes/core/package.json')), 'dist', 'hyperframe.runtime.iife.js'); } catch { return null; }
}

/** Serves the project folder; pages get their vars and, if they lack it, HyperFrames' runtime. */
function serve(dir: string): Promise<{ server: Server; base: string; vars: Map<string, Record<string, unknown>> }> {
  const root = resolve(dir), runtime = hfRuntime();
  const vars = new Map<string, Record<string, unknown>>();
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/__animagen/hf-runtime.js' && runtime && existsSync(runtime)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(readFileSync(runtime)); }
    const p = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!(p === root || p.startsWith(root + sep)) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    const type = TYPES[extname(p).toLowerCase()] ?? 'application/octet-stream';
    if (type.startsWith('text/html')) {
      let html = readFileSync(p, 'utf8');
      const v = vars.get(url.searchParams.get('layer') ?? '') ?? {};
      const head = `<script>window.__animagenVars = ${JSON.stringify(v).replace(/</g, '\\u003c')};</script>`;
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + head) : head + html;
      if (runtime && /data-composition-id/.test(html) && !/hyperframe\.runtime|window\.__hf\s*=/.test(html)) html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, '<script src="/__animagen/hf-runtime.js"></script></body>') : html + '<script src="/__animagen/hf-runtime.js"></script>';
      res.writeHead(200, { 'content-type': type }); return res.end(html);
    }
    res.writeHead(200, { 'content-type': type }); res.end(readFileSync(p));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, vars })));
}

/** Bakes every web layer in range that has no up-to-date frames. */
export async function bakeWebLayers(project: Project, dir: string, o: BakeOptions): Promise<WebBakeReport> {
  const prep = prepare(project);
  const fps = prep.fps, W = prep.format.w, H = prep.format.h;
  const [r0, r1] = o.range ?? [0, prep.total];
  const found = webLayers(project).filter((f) => (!o.layer || f.layer.id === o.layer) && f.start < r1 && f.start + f.length > r0 && f.layer.web?.src);
  const report: WebBakeReport = { renderer: null, gpu: null, layers: [] };
  if (!found.length) return report;
  let browser: WebBrowser | null = null;
  let srv: Awaited<ReturnType<typeof serve>> | null = null;
  try {
    for (const f of found) {
      const spec = f.layer.web!;
      const [bw, bh] = maxBox(project, f);
      const viewport = resolveViewport(spec, bw, bh);
      // Capture at the largest on-screen size, never beyond the output frame.
      const want = Math.max((bw * o.scale) / viewport[0], (bh * o.scale) / viewport[1]);
      const cap = Math.max((W * o.scale) / viewport[0], (H * o.scale) / viewport[1]);
      const k = Math.max(0.05, Math.min(want, cap));
      const size: [number, number] = [Math.max(2, Math.round(viewport[0] * k)), Math.max(2, Math.round(viewport[1] * k))];
      const key = cacheKey(dir, spec, viewport, size, fps);
      const out = webCacheDir(dir, f.layer.id, key);
      const metaFile = join(out, 'meta.json');
      const meta: WebMeta | null = !o.force && existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : null;
      const lo = Math.max(0, r0 - f.start), hi = Math.min(f.length, r1 - f.start);
      const indexes = (duration: number) => [...new Set(Array.from({ length: hi - lo }, (_, i) => webFrameIndex(spec, lo + i, fps, duration)))];
      const have = new Set(meta?.frames ?? []);
      const missing = meta ? indexes(meta.duration).filter((i) => !have.has(i) || !existsSync(join(out, `f${String(i).padStart(6, '0')}.png`))) : null;
      if (meta && missing && !missing.length) { report.layers.push({ id: f.layer.id, key, frames: have.size, cached: true, dir: out }); report.renderer ??= meta.renderer; report.gpu ??= meta.gpu; continue; }
      browser ??= await launchBrowser({ gpu: o.gpu });
      srv ??= await serve(dir);
      report.renderer = browser.renderer; report.gpu = browser.gpu;
      srv.vars.set(f.layer.id, spec.vars ?? {});
      const url = `${srv.base}/${spec.src!.split(/[\\/]/).map(encodeURIComponent).join('/')}?layer=${encodeURIComponent(f.layer.id)}`;
      let res;
      try {
        res = await browser.capture({
          url, viewport, size, transparent: spec.transparent !== false, outDir: out, readyMs: o.readyMs, signal: o.signal,
          plan: (duration) => (missing ?? indexes(duration)).map((i) => [i, i / fps] as [number, number]),
          onFrame: (d, t) => o.onProgress?.(d, t, f.layer.id),
        });
      } catch (e) {
        const err = e as Error & { code?: string };
        err.message = `web layer ${f.layer.id} (${spec.src}): ${err.message}`;
        throw err;
      }
      const frames = [...new Set([...have, ...res.captured])].sort((a, b) => a - b);
      const m: WebMeta = { renderer: browser.renderer, gpu: browser.gpu, frames, size, viewport, duration: res.duration, fps, createdAt: new Date().toISOString(), network: [...new Set([...(meta?.network ?? []), ...res.network])] };
      mkdirSync(out, { recursive: true });
      writeFileSync(`${metaFile}.part`, JSON.stringify(m, null, 1));
      renameSync(`${metaFile}.part`, metaFile);
      report.layers.push({ id: f.layer.id, key, frames: frames.length, cached: false, dir: out });
    }
    return report;
  } finally {
    srv?.server.close();
    await browser?.close();
  }
}

/** The newest complete bake for a layer (Studio and the renderer read frames through this). */
export function latestBake(dir: string, layerId: string): { dir: string; meta: WebMeta } | null {
  const base = join(dir, '.animagen', 'web-cache', layerId);
  if (!existsSync(base)) return null;
  let best: { dir: string; meta: WebMeta; t: number } | null = null;
  for (const k of readdirSync(base)) {
    const mf = join(base, k, 'meta.json');
    if (!existsSync(mf)) continue;
    const t = statSync(mf).mtimeMs;
    if (!best || t > best.t) best = { dir: join(base, k), meta: JSON.parse(readFileSync(mf, 'utf8')), t };
  }
  return best && { dir: best.dir, meta: best.meta };
}
