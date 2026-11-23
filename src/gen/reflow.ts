// One video, every shape: a generated video is rebuilt for another aspect (16:9, 9:16,
// 1:1) from the same plan, voice and word timings, so nothing is re-recorded and every
// layout is composed for the new frame rather than cropped or squeezed. A hand-made
// video is reflowed geometrically (best effort) and flagged for a look.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Layer, Project } from '../schema/types.js';
import { create, load } from '../project/store.js';
import { ASPECTS } from '../project/template.js';
import { buildScenes, type GenOptions } from './build.js';
import { resolvePlan } from './resolve.js';
import type { VideoPlan } from './plan.js';
import { captions } from '../cli/audio.js';

export const ASPECT_NAMES: Record<string, string> = { '16x9': 'landscape 16:9', '9x16': 'vertical 9:16', '1x1': 'square 1:1' };
const WHO = 'animagen-generator';

export interface ReflowResult { dir: string; id: string; aspect: string; mode: 'rebuilt' | 'scaled'; scenes: number }

export async function reflow(srcDir: string, aspect: string, outDir?: string): Promise<ReflowResult> {
  const dims = ASPECTS[aspect];
  if (!dims) throw Object.assign(new Error(`unknown shape ${aspect} (use ${Object.keys(ASPECTS).join(', ')})`), { code: 'E_ASPECT' });
  const l = load(srcDir);
  const src = l.project;
  const [w, h, safe] = dims;
  const from = src.formats[0];
  if (from.w === w && from.h === h) throw Object.assign(new Error(`this video is already ${ASPECT_NAMES[aspect]}`), { code: 'E_SAME' });
  const dir = outDir ?? uniqueDir(`${srcDir.replace(/[\\/]+$/, '')}-${aspect}`);
  mkdirSync(dir, { recursive: true });
  // Same sound, pictures and fonts: copy them over (not the renders or the history).
  for (const sub of ['audio', 'assets', 'refs', 'fonts']) if (existsSync(join(srcDir, sub))) cpSync(join(srcDir, sub), join(dir, sub), { recursive: true });

  const p: Project = JSON.parse(JSON.stringify(src));
  p.id = basename(dir).replace(/[^A-Za-z0-9_.-]/g, '_').replace(/^[^A-Za-z]/, 'p');
  p.meta = { ...p.meta, title: `${src.meta.title} (${ASPECT_NAMES[aspect]})`, rev: 1, updatedBy: WHO };
  p.formats = [{ ...from, id: from.id, w, h, safe }];
  const g = (p.extensions as { generator?: { plan?: VideoPlan; options?: GenOptions } } | undefined)?.generator;

  if (g?.plan && g.options) {
    // Rebuild from the plan: layouts, diagrams and type are composed for the new frame.
    const resolved = await resolvePlan(g.plan, { online: true });
    const opts = { ...g.options, aspect, presenter: !!p.characters?.host } as GenOptions;
    const built = buildScenes(p, g.plan, resolved, opts);
    for (const s of built.scenes) s.layers = s.layers.filter((x) => x.role !== 'caption' && !x.id.startsWith('cap_'));
    create(dir, built);
    let out = load(dir);
    if (g.options.captions && out.project.cues?.words?.length) out = captions(out, { maxWords: 4, position: 'bottom' }, { who: WHO }).loaded;
    return { dir, id: out.project.id, aspect, mode: 'rebuilt', scenes: out.project.scenes.length };
  }

  // Hand-made: move every element to the same relative place and scale it to fit.
  const sx = w / from.w, sy = h / from.h, k = Math.min(sx, sy);
  const fit = (ls: Layer[], top: boolean) => {
    for (const ly of ls) {
      const pr = ly.props;
      if (top) { if (typeof pr.x === 'number') pr.x = Math.round(pr.x * sx); if (typeof pr.y === 'number') pr.y = Math.round(pr.y * sy); }
      if (typeof pr.scale === 'number') pr.scale = +(pr.scale * k).toFixed(3);
      else if (top) pr.scale = +k.toFixed(3);
      if (ly.role === 'caption' && typeof pr.maxWidth === 'number') pr.maxWidth = Math.round(pr.maxWidth * sx);
    }
  };
  for (const s of p.scenes) fit(s.layers, true);
  create(dir, p);
  return { dir, id: p.id, aspect, mode: 'scaled', scenes: p.scenes.length };
}

function uniqueDir(base: string): string {
  let d = base, n = 2;
  while (existsSync(join(d, 'project.json'))) d = `${base}-${n++}`;
  return d;
}
