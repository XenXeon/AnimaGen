// Edit actions shared by the canvas, panels, inspector and keyboard.
import type { Layer, MotionInstance, Scene } from '../../schema/types.js';
import type { PatchOp } from '../../project/idpath.js';
import { S, currentScene, edit, selectedLayer, uniqueLayerId, uniqueMotionId, uniqueSceneId, appendOp, sceneById, redraw } from './state.js';
import { PRESETS } from '../../core/presets.js';
import { presetName } from './names.js';
import { toast } from './ui.js';

const sceneLocal = (sceneStart: number) => Math.max(0, Math.round(S.time - sceneStart));

/** Adds a layer to the current scene with a sensible entrance at the playhead, then selects it. */
export function addLayer(layer: Omit<Layer, 'id'> & { id?: string }, entrance: string | null = 'enter.scaleSettle') {
  const ps = currentScene();
  const scene = ps.scene;
  const id = uniqueLayerId(layer.id ?? layer.type);
  const l = { ...layer, id } as Layer;
  const at = Math.min(sceneLocal(ps.start), Math.max(0, scene.durationFrames - 20));
  const ops: PatchOp[] = [appendOp(`/scenes/${scene.id}/layers`, scene.layers, l)];
  const m: MotionInstance | null = entrance ? { id: uniqueMotionId(scene, `m_${id}_in`), preset: entrance, target: id, at } : null;
  if (m) ops.push(appendOp(`/scenes/${scene.id}/motions`, scene.motions, m));
  S.sel = { sceneId: scene.id, layerId: id };
  S.selMotion = null;
  edit(ops, { local: () => { scene.layers.push(l); if (m) (scene.motions ??= []).push(m); }, parts: ['all'], msg: 'Added' });
}

export function addMotion(preset: string, target: string, params?: Record<string, unknown>) {
  const ps = currentScene();
  const scene = ps.scene;
  const def = PRESETS[preset];
  let at = sceneLocal(ps.start);
  // Exits default to finishing near the scene end when the playhead is early.
  if (def?.kind === 'exit' && at < scene.durationFrames * 0.5) at = Math.max(0, scene.durationFrames - Math.round(S.prep.fps * 0.8));
  if (def?.kind === 'ambient') at = 0;
  const m: MotionInstance = { id: uniqueMotionId(scene, `m_${target}_${preset.split('.').pop()}`), preset, target, at, ...(params ? { params } : {}) };
  S.selMotion = m.id;
  edit([appendOp(`/scenes/${scene.id}/motions`, scene.motions, m)], { local: () => { (scene.motions ??= []).push(m); }, parts: ['all'], msg: `Added "${presetName(preset)}"` });
}

export function removeMotion(scene: Scene, id: string) {
  edit([{ op: 'remove', path: `/scenes/${scene.id}/motions/${id}` }], { local: () => { scene.motions = (scene.motions ?? []).filter((m) => m.id !== id); }, parts: ['all'] });
  if (S.selMotion === id) S.selMotion = null;
}

export function deleteLayer() {
  const sl = selectedLayer();
  if (!sl || !S.sel) return;
  const scene = sceneById(S.sel.sceneId)!;
  const id = sl.layer.id;
  const ops: PatchOp[] = [{ op: 'remove', path: sl.path }];
  for (const m of scene.motions ?? []) if (m.target === id) ops.push({ op: 'remove', path: `/scenes/${scene.id}/motions/${m.id}` });
  for (const k of Object.keys(scene.tracks ?? {})) if (k.startsWith(`${id}.`)) ops.push({ op: 'remove', path: `/scenes/${scene.id}/tracks/${k}` });
  S.sel = null;
  edit(ops, { local: () => { sl.parent.splice(sl.parent.indexOf(sl.layer), 1); scene.motions = (scene.motions ?? []).filter((m) => m.target !== id); }, parts: ['all'] });
  toast('Deleted (Ctrl+Z to undo)', 'info', 2000);
}

export function duplicateLayer() {
  const sl = selectedLayer();
  if (!sl || !S.sel) return;
  const scene = sceneById(S.sel.sceneId)!;
  const copy = JSON.parse(JSON.stringify(sl.layer)) as Layer;
  const rename = (l: Layer) => { l.id = uniqueLayerId(l.id); l.children?.forEach(rename); };
  const oldId = copy.id;
  rename(copy);
  copy.props.x = Number(copy.props.x ?? 0) + 40;
  copy.props.y = Number(copy.props.y ?? 0) + 40;
  const ops: PatchOp[] = [appendOp(`/scenes/${scene.id}/layers`, scene.layers, copy)];
  const motions = (scene.motions ?? []).filter((m) => m.target === oldId).map((m) => ({ ...JSON.parse(JSON.stringify(m)), id: uniqueMotionId(scene, `${m.id}_copy`), target: copy.id }));
  let has = !!scene.motions;
  for (const m of motions) { ops.push(appendOp(`/scenes/${scene.id}/motions`, has ? [] : undefined, m)); has = true; }
  S.sel = { sceneId: scene.id, layerId: copy.id };
  edit(ops, { local: () => { scene.layers.push(copy); (scene.motions ??= []).push(...motions); }, parts: ['all'], msg: 'Duplicated' });
}

/** Moves the selected layer forward (+1, drawn later) or backward (-1) in its list. */
export function reorderLayer(dir: 1 | -1) {
  const sl = selectedLayer();
  if (!sl) return;
  const i = sl.parent.indexOf(sl.layer), j = i + dir;
  if (j < 0 || j >= sl.parent.length) return;
  const listPath = sl.path.slice(0, sl.path.lastIndexOf('/'));
  const next = [...sl.parent];
  [next[i], next[j]] = [next[j], next[i]];
  edit([{ op: 'replace', path: listPath, value: next }], { local: () => { sl.parent.splice(0, sl.parent.length, ...next); }, parts: ['all'] });
}

// ---- scenes ---------------------------------------------------------------------------
export function addScene(after: number, copyOf?: Scene) {
  const id = uniqueSceneId();
  const fps = S.prep.fps;
  const base: Scene = copyOf ? JSON.parse(JSON.stringify(copyOf)) : {
    id, name: 'New scene', durationFrames: fps * 3, background: S.project.scenes[after]?.background ?? '{color.bg}', transitionIn: { preset: 'cut.crossfade' },
    layers: [{ id: uniqueLayerId('title'), type: 'text', anchor: 'center', props: { text: 'New scene', size: 96, weight: 700, color: '{color.fg}', font: '{type.family.display}' } }],
    motions: [],
  };
  base.id = id;
  if (copyOf) { base.name = `${copyOf.name ?? copyOf.id} copy`; delete base.comments; delete base.storyboard; }
  else base.motions = [{ id: uniqueMotionId(base, `m_${base.layers[0].id}_in`), preset: 'enter.maskUp', target: base.layers[0].id, at: 4 }];
  // Layer ids must stay unique across the project.
  if (copyOf) {
    const map = new Map<string, string>();
    const walk = (l: Layer) => { const n = uniqueLayerId(l.id); map.set(l.id, n); l.id = n; l.children?.forEach(walk); };
    base.layers.forEach(walk);
    const ids = new Map<string, string>();
    for (const m of base.motions ?? []) { if (map.has(m.target)) m.target = map.get(m.target)!; const nid = uniqueMotionId(base, `${m.id}_${id}`); ids.set(m.id, nid); m.id = nid; }
    // Keep chains ("after X ends") pointing at the copied motions.
    for (const m of base.motions ?? []) if (typeof m.at === 'object') { const [ref, end] = m.at.cue.split(/(?=\.end$)/); if (ids.has(ref)) m.at = { ...m.at, cue: ids.get(ref)! + (end ?? '') }; }
    if (base.tracks) base.tracks = Object.fromEntries(Object.entries(base.tracks).map(([k, v]) => { const [lid, ...rest] = k.split('.'); return [`${map.get(lid) ?? lid}.${rest.join('.')}`, v]; }));
  }
  const next = [...S.project.scenes];
  next.splice(after + 1, 0, base);
  edit([{ op: 'replace', path: '/scenes', value: next }], { local: () => { S.project.scenes = next; }, parts: ['all'], msg: copyOf ? 'Scene duplicated' : 'Scene added' });
  return id;
}
export function deleteScene(id: string) {
  if (S.project.scenes.length <= 1) { toast('A video needs at least one scene', 'err'); return; }
  const next = S.project.scenes.filter((s) => s.id !== id);
  if (S.sel?.sceneId === id) S.sel = null;
  edit([{ op: 'replace', path: '/scenes', value: next }], { local: () => { S.project.scenes = next; }, parts: ['all'] });
  toast('Scene deleted (Ctrl+Z to undo)', 'info', 2000);
}
export function moveScene(id: string, dir: 1 | -1) {
  const i = S.project.scenes.findIndex((s) => s.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= S.project.scenes.length) return;
  const next = [...S.project.scenes];
  [next[i], next[j]] = [next[j], next[i]];
  edit([{ op: 'replace', path: '/scenes', value: next }], { local: () => { S.project.scenes = next; }, parts: ['all'] });
}
export function setSceneProp(scene: Scene, key: keyof Scene, value: unknown, debounceKey?: string) {
  const path = `/scenes/${scene.id}/${String(key)}`;
  edit([value === undefined || value === null ? { op: 'remove', path } : { op: 'add', path, value }], {
    key: debounceKey, local: () => { if (value === undefined || value === null) delete (scene as unknown as Record<string, unknown>)[key]; else (scene as unknown as Record<string, unknown>)[key] = value; }, parts: ['canvas', 'timeline', 'panel'],
  });
}
export const refreshAll = () => redraw('all');
