// Editor state shared by the canvas, timeline, inspector and panels.
import type { Layer, MotionInstance, Project, Scene } from '../../schema/types.js';
import type { Prepared, PreparedScene } from '../../core/evaluate.js';
import { prepare } from '../../core/evaluate.js';
import type { PatchOp } from '../../project/idpath.js';
import { ProjectClient } from './api.js';
import { measurer } from './engine.js';
import { debounce, toast } from './ui.js';

export type PanelId = 'scenes' | 'add' | 'animate' | 'characters' | 'style' | 'sound' | 'claude';
export type Part = 'canvas' | 'timeline' | 'inspector' | 'panel' | 'top' | 'all';

export const S = {
  id: '',
  client: null as unknown as ProjectClient,
  project: null as unknown as Project,
  prep: null as unknown as Prepared,
  human: 'human',
  /** Exact time shown (fractional frames). */
  time: 0,
  playing: false,
  sel: null as { sceneId: string; layerId: string } | null,
  /** Motion highlighted in the inspector/timeline. */
  selMotion: null as string | null,
  /** Sound clip selected on the timeline (audio track id). */
  selClip: null as string | null,
  panel: 'animate' as PanelId,
  quality: 'auto' as 'auto' | 'full' | 'half',
  loop: false,
  overlays: { grid: false, safe: false },
  styleOn: true,
  noteMode: false,
  lintCount: { error: 0, warn: 0 },
  jobs: new Map<string, { id: string; kind: string; status: string; done: number; total: number; message: string; result?: unknown }>(),
  views: {} as Partial<Record<Exclude<Part, 'all'>, () => void>>,
};

export function redraw(...parts: Part[]) {
  const all = parts.includes('all');
  for (const [k, fn] of Object.entries(S.views)) if (all || parts.includes(k as Part)) fn?.();
}

export const fps = () => S.prep.fps;
export const sceneAtTime = (t: number): PreparedScene => S.prep.scenes.reduce((acc, ps) => (ps.start <= t + 1e-6 ? ps : acc), S.prep.scenes[0]);
export const currentScene = (): PreparedScene => {
  if (S.sel) { const ps = S.prep.scenes.find((p) => p.scene.id === S.sel!.sceneId); if (ps) return ps; }
  return sceneAtTime(Math.floor(S.time));
};
export const sceneById = (id: string): Scene | undefined => S.project.scenes.find((s) => s.id === id);

export function findLayer(layers: Layer[], id: string, base: string): { layer: Layer; path: string; parent: Layer[] } | null {
  for (const l of layers) {
    const p = `${base}/${l.id}`;
    if (l.id === id) return { layer: l, path: p, parent: layers };
    if (l.children) { const f = findLayer(l.children, id, `${p}/children`); if (f) return f; }
  }
  return null;
}
export function selectedLayer() {
  if (!S.sel) return null;
  const s = sceneById(S.sel.sceneId);
  return s ? findLayer(s.layers, S.sel.layerId, `/scenes/${s.id}/layers`) : null;
}
/** Motions on a layer, including its inner artwork for generated graphics (outer group = moves, `_art` = idle float). */
export const motionsOf = (scene: Scene, target: string): MotionInstance[] => (scene.motions ?? []).filter((m) => m.target === target || m.target === `${target}_art`);
/** A generated graphic's rig: one visible layer whose single child is its artwork. */
export const isRig = (l: Layer) => l.type === 'group' && l.children?.length === 1 && l.children[0].id === `${l.id}_art`;

/** Optimistic local change so the frame updates instantly; the saved copy arrives via the change event. */
export function applyLocal(mutate: () => void, parts: Part[] = ['canvas']) {
  mutate();
  try { S.prep = prepare(S.project, { measurer }); } catch { /* the server will reject it */ }
  redraw(...parts);
}

/** Sends an edit (debounced per key when given) after applying it locally. */
export function edit(ops: PatchOp[] | (() => PatchOp[]), o: { key?: string; local?: () => void; parts?: Part[]; ms?: number; msg?: string } = {}) {
  if (o.local) applyLocal(o.local, o.parts ?? ['canvas', 'timeline']);
  const send = () => void S.client.post('patch', { ops: typeof ops === 'function' ? ops() : ops }).then((r) => { if (r && o.msg) toast(o.msg, 'ok', 1400); });
  if (o.key) debounce(o.key, send, o.ms ?? 300);
  else send();
}

export function uniqueLayerId(base: string): string {
  const used = new Set<string>();
  const walk = (ls: Layer[]) => ls.forEach((l) => { used.add(l.id); if (l.children) walk(l.children); });
  for (const s of S.project.scenes) walk(s.layers);
  let id = base.replace(/[^A-Za-z0-9_]/g, '_').replace(/^[^A-Za-z]/, 'l') || 'layer';
  let i = 2;
  const b = id;
  while (used.has(id)) id = `${b}${i++}`;
  return id;
}
/** Motion ids are unique across the whole project (lint id-unique). */
export function uniqueMotionId(_scene: Scene, base: string): string {
  const used = new Set(S.project.scenes.flatMap((s) => (s.motions ?? []).map((m) => m.id)));
  let id = base, i = 2;
  while (used.has(id)) id = `${base}_${i++}`;
  return id;
}
export function uniqueSceneId(): string {
  const used = new Set(S.project.scenes.map((s) => s.id));
  let i = S.project.scenes.length + 1, id = `s${String(i).padStart(2, '0')}`;
  while (used.has(id)) id = `s${String(++i).padStart(2, '0')}`;
  return id;
}

/** Ops that append to an array that may not exist yet. */
export function appendOp(path: string, arr: unknown[] | undefined, value: unknown): PatchOp {
  return arr ? { op: 'add', path: `${path}/-`, value } : { op: 'add', path, value: [value] };
}
