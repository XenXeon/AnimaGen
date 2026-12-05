// Web layers: where baked frames live and which bakes are current. No browser here, so the
// renderer, Studio and lint can read frames without loading the bake code. Node only.
//
// Layout: .animagen/web-cache/<layer>/<content key>/<w>x<h>/f<index>.png + meta.json.
// The content key covers everything that changes what the page shows (its folder's files,
// vars, viewport, timing, fps); the size folder is one capture resolution of that content.
// Readers take only bakes of the layer's current content key: an edited page is stale, not
// silently shown, and a small still bake never replaces a full-size one.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Layer, WebSpec } from '../schema/types.js';
import { resolveViewport } from '../core/webtime.js';

export interface WebMeta {
  renderer: string; gpu: boolean; frames: number[]; size: [number, number]; viewport: [number, number];
  duration: number; fps: number; createdAt: string; network: string[];
  /** The page asked for WebGPU and got no adapter (SwiftShader): its frames may be blank. */
  webgpuMissing?: boolean;
}
export interface Bake { dir: string; key: string; size: string; meta: WebMeta }

const root = (dir: string, layerId: string) => join(dir, '.animagen', 'web-cache', layerId);
export const webCacheDir = (dir: string, layerId: string, key: string, size: [number, number]) => join(root(dir, layerId), key, `${size[0]}x${size[1]}`);

/** CSS pixels the page lays out in: the explicit viewport, or the layer's own box shape (not its animated scale). */
export function layerViewport(layer: Layer): [number, number] {
  const spec = layer.web ?? {};
  return resolveViewport(spec, Number(layer.props.w ?? 100), Number(layer.props.h ?? 100));
}

/** Hash of the page folder's files and every setting that changes the captured pictures. */
export function contentKey(dir: string, layer: Layer, fps: number): string {
  const spec: WebSpec = layer.web ?? {};
  const h = createHash('sha256');
  const folder = join(dir, dirname(spec.src ?? '.'));
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'node_modules' && !f.startsWith('.')) walk(p); } else files.push(p); } };
  if (spec.src && dirname(spec.src) !== '.' && existsSync(folder)) walk(folder);
  for (const f of files) { h.update(f.slice(folder.length)); h.update(readFileSync(f)); }
  h.update(JSON.stringify({ src: spec.src, vars: spec.vars ?? {}, viewport: layerViewport(layer), fps, rate: spec.rate ?? 1, offset: spec.offset ?? 0, transparent: spec.transparent !== false }));
  return h.digest('hex').slice(0, 16);
}

/** Every bake of one content key, largest first. */
export function bakesOf(dir: string, layerId: string, key: string): Bake[] {
  const base = join(root(dir, layerId), key);
  if (!existsSync(base)) return [];
  const out: Bake[] = [];
  for (const size of readdirSync(base)) {
    const mf = join(base, size, 'meta.json');
    if (!/^\d+x\d+$/.test(size) || !existsSync(mf)) continue;
    try { out.push({ dir: join(base, size), key, size, meta: JSON.parse(readFileSync(mf, 'utf8')) }); } catch { /* a meta being written */ }
  }
  return out.sort((a, b) => b.meta.size[0] * b.meta.size[1] - a.meta.size[0] * a.meta.size[1]);
}

/** Bakes of the layer as it is now (empty: not baked, or stale). */
export const currentBakes = (dir: string, layer: Layer, fps: number) => bakesOf(dir, layer.id, contentKey(dir, layer, fps));

/** Whether the layer has any bake at all (current or not): tells "stale" from "never baked". */
export const hasAnyBake = (dir: string, layerId: string) => existsSync(root(dir, layerId)) && readdirSync(root(dir, layerId)).length > 0;

/** The current bake with the most frames (ties: the largest), for previews and lint. */
export function bestBake(dir: string, layer: Layer, fps: number): Bake | null {
  return currentBakes(dir, layer, fps).sort((a, b) => b.meta.frames.length - a.meta.frames.length)[0] ?? null;
}
