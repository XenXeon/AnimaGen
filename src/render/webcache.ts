// Web layers: where baked frames live and which bake is current. No browser here, so the
// renderer can read frames without loading the bake code. Node only.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface WebMeta { renderer: string; gpu: boolean; frames: number[]; size: [number, number]; viewport: [number, number]; duration: number; fps: number; createdAt: string; network: string[] }

export const webCacheDir = (dir: string, layerId: string, key: string) => join(dir, '.animagen', 'web-cache', layerId, key);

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
