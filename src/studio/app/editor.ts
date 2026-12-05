// The editor screen: top bar, left library, canvas stage + transport, timeline,
// inspector. Owns playback, selection on the canvas, notes and live reloads.
import { evaluate } from '../../core/evaluate.js';
import { screenBoxes } from '../../core/geometry.js';
import type { Finding } from '../../project/validate.js';
import { ProjectClient, getJSON } from './api.js';
import { cpuCanvas, ctx2d, drawAt, imageSize, loadImages, loadWebBakes, measurer, prepareProject, setWebRedraw, webBakeOf } from './engine.js';
import { resolveViewport, webTime } from '../../core/webtime.js';
import { S, redraw, sceneAtTime, selectedLayer, currentScene, edit, applyLocal, type PanelId } from './state.js';
import { h, icon, toast, fmtTime, promptBox, whoName, modal, esc } from './ui.js';
import { renderTimeline } from './timeline.js';
import { renderInspector } from './inspector.js';
import { renderPanel } from './panels.js';
import { askBar } from './askbar.js';
import { refreshAudio, preloadAudio, playAudio, stopAudio, audioClock, isMuted, setMuted, describeSound } from './audio.js';
import { exportDialog } from './export.js';
import { duplicateLayer, deleteLayer } from './actions.js';

let events: EventSource | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;
let resizeObs: ResizeObserver | null = null;

export async function showEditor(root: HTMLElement, id: string) {
  events?.close();
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  resizeObs?.disconnect();
  S.id = id;
  S.sel = null; S.selMotion = null; S.time = 0; S.playing = false; S.noteMode = false;
  S.client = new ProjectClient(id, () => void reload());
  root.innerHTML = '';
  root.appendChild(layout());
  try { await reload(true); } catch (e) {
    root.innerHTML = '';
    root.appendChild(h('div', { class: 'empty big' }, h('p', null, `Can't open this video: ${(e as Error).message}`), h('a', { href: '#/' }, 'Back to your videos')));
    return;
  }
  events = new EventSource(`/api/p/${encodeURIComponent(id)}/events`);
  events.addEventListener('changed', () => void reload());
  events.addEventListener('job', (e) => onJob(JSON.parse((e as MessageEvent).data)));
  keyHandler = onKey;
  window.addEventListener('keydown', keyHandler);
  resizeObs = new ResizeObserver(() => { sizeCanvas(); redraw('canvas'); });
  resizeObs.observe(stage);
}

// ---- layout -------------------------------------------------------------------
let stage: HTMLElement, view: HTMLCanvasElement, overlay: HTMLElement, transport: HTMLElement;
const RAIL: [PanelId, string, string][] = [['scenes', 'scenes', 'Scenes'], ['add', 'add', 'Add'], ['animate', 'motion', 'Animate'], ['characters', 'mascot', 'Characters'], ['style', 'style', 'Style'], ['sound', 'sound', 'Sound'], ['claude', 'claude', 'Claude']];

function layout() {
  view = cpuCanvas(320, 180);
  view.className = 'view';
  overlay = h('div', { class: 'overlay' });
  stage = h('div', { class: 'stage' }, h('div', { class: 'canvas-wrap' }, view, overlay));
  transport = h('div', { class: 'transport' });
  const rail = h('nav', { class: 'rail', 'aria-label': 'Library' }, RAIL.map(([pid, ic, label]) =>
    h('button', { class: `rail-btn${S.panel === pid ? ' on' : ''}`, 'data-p': pid, title: label, onclick: () => { S.panel = pid; redraw('panel'); document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.p === pid)); } },
      icon(ic, 20), h('span', null, label))));
  const panel = h('aside', { class: 'panel', id: 'panel' });
  const insp = h('aside', { class: 'inspector', id: 'inspector' });
  const tl = h('section', { class: 'timeline', id: 'timeline' });
  const top = h('header', { class: 'topbar', id: 'topbar' });
  S.views.top = () => renderTop(top);
  S.views.panel = () => renderPanel(panel);
  S.views.inspector = () => renderInspector(insp);
  S.views.timeline = () => renderTimeline(tl);
  S.views.canvas = () => { draw(); drawOverlay(); updateTransport(); };
  wireStage();
  return h('div', { class: 'editor' }, top, h('div', { class: 'ed-body' }, rail, panel, h('div', { class: 'center' }, stage, transport, askBar()), insp), tl);
}

function renderTop(el: HTMLElement) {
  el.innerHTML = '';
  const p = S.project;
  const errs = S.lintCount.error, warns = S.lintCount.warn;
  const openNotes = p.scenes.reduce((n, s) => n + (s.comments ?? []).filter((c) => c.status === 'open').length, 0);
  const running = [...S.jobs.values()].filter((j) => j.status === 'running');
  el.append(
    h('a', { class: 'icon-btn', href: '#/', title: 'All videos' }, icon('back')),
    h('button', { class: 'title-btn', title: 'Rename', onclick: async () => {
      const t = await promptBox('Rename video', 'Name', p.meta.title);
      if (t) edit([{ op: 'replace', path: '/meta/title', value: t }], { local: () => { p.meta.title = t; }, parts: ['top'] });
    } }, p.meta.title),
    h('span', { class: 'muted small', title: `Version ${p.meta.rev}` }, `Saved · ${whoName(p.meta.updatedBy) === 'you' ? 'your edit' : `last change by ${whoName(p.meta.updatedBy)}`}`),
    h('div', { class: 'grow' }),
    (p.extensions as { generator?: unknown } | undefined)?.generator ? h('a', { class: 'chip-btn', href: `#/plan/${encodeURIComponent(S.id)}`, title: 'The plan this video was generated from: edit it and rebuild' }, icon('sparkle', 14), 'Plan') : '',
    h('button', { class: 'icon-btn', title: 'Undo (Ctrl+Z)', onclick: undo }, icon('undo')),
    h('button', { class: 'icon-btn', title: 'Redo (Ctrl+Shift+Z)', onclick: redo }, icon('redo')),
    h('span', { class: 'sep' }),
    running.length ? h('span', { class: 'job-chip', title: running[0].message }, h('span', { class: 'spinner' }), running[0].kind === 'render' && running[0].total ? `Rendering ${Math.round((running[0].done / running[0].total) * 100)}%` : running[0].kind === 'render' ? 'Rendering…' : 'Working…') : '',
    h('button', { class: `chip-btn${errs ? ' err' : warns ? ' warn' : ' ok'}`, title: 'Automatic checks: readability, timing, safe areas…', onclick: checksDialog }, icon(errs || warns ? 'help' : 'check', 15), errs ? `${errs} problem${errs > 1 ? 's' : ''}` : warns ? `${warns} suggestion${warns > 1 ? 's' : ''}` : 'Checks pass'),
    h('button', { class: `chip-btn${openNotes ? ' warn' : ''}`, title: 'Notes for Claude', onclick: () => { S.panel = 'claude'; document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.p === 'claude')); redraw('panel'); } }, icon('note', 15), openNotes ? `${openNotes} note${openNotes > 1 ? 's' : ''}` : 'Notes'),
    h('button', { class: 'primary', onclick: () => exportDialog() }, icon('export'), 'Export'));
}

async function undo() { const r = await S.client.post('undo', {}); if (r) toast('Undone', 'ok', 1200); }
async function redo() { const r = await S.client.post('redo', {}); if (r) toast('Redone', 'ok', 1200); }

// ---- loading --------------------------------------------------------------------
let reloading: Promise<void> | null = null;
let pendingReload = false;
async function reload(first = false): Promise<void> {
  if (reloading) { pendingReload = true; return reloading; }
  reloading = (async () => {
    const j = await getJSON<{ project: typeof S.project; human: string; jobs: typeof S.jobs extends Map<string, infer V> ? V[] : never }>(`/api/p/${encodeURIComponent(S.id)}/project`);
    const prevRev = S.project?.meta.rev;
    const prevWho = j.project.meta.updatedBy;
    S.project = j.project;
    S.human = j.human;
    S.client.rev = j.project.meta.rev;
    for (const job of j.jobs ?? []) S.jobs.set(job.id, job);
    S.prep = await prepareProject(S.project, S.id);
    await loadImages(S.project, S.id);
    await loadWebBakes(S.project, S.id);
    setWebRedraw(() => { if (!S.playing) redraw('canvas'); });
    if (S.sel && !selectedLayer()) { S.sel = null; S.selMotion = null; }
    S.time = Math.min(S.time, S.prep.total - 1);
    if (first) sizeCanvas();
    redraw('all');
    void refreshLint();
    void refreshAudio().then(() => { preloadAudio(); updateTransport(); redraw('timeline'); });
    if (!first && prevRev !== undefined && prevRev !== S.project.meta.rev && prevWho && !prevWho.startsWith('human:')) toast(`${whoName(prevWho)} updated the video`, 'info');
  })();
  try { await reloading; } finally {
    reloading = null;
    if (pendingReload) { pendingReload = false; void reload(); }
  }
}

let lintFindings: Finding[] = [];
async function refreshLint() {
  try {
    lintFindings = await getJSON<Finding[]>(`/api/p/${encodeURIComponent(S.id)}/lint`);
    S.lintCount = { error: lintFindings.filter((f) => f.severity === 'error').length, warn: lintFindings.filter((f) => f.severity === 'warn').length };
    redraw('top');
  } catch { /* ignore */ }
}

function checksDialog() {
  void modal('Automatic checks', (close) => h('div', { class: 'checks' },
    h('p', { class: 'muted small' }, 'AnimaGen checks readability, timing, safe areas and motion habits. Problems block the final render; suggestions are optional.'),
    lintFindings.length ? lintFindings.filter((f) => f.severity !== 'info').concat(lintFindings.filter((f) => f.severity === 'info')).map((f) =>
      h('button', { class: `finding ${f.severity}`, onclick: () => { if (f.frame !== undefined) { seek(f.frame); close(null); } } },
        h('b', null, f.severity === 'error' ? 'Problem' : f.severity === 'warn' ? 'Suggestion' : 'Note'),
        h('span', null, f.message), f.fix ? h('span', { class: 'muted small' }, `Try: ${f.fix}`) : null,
        h('span', { class: 'muted tiny' }, `${f.code}${f.frame !== undefined ? ` · ${fmtTime(f.frame / S.prep.fps)}` : ''}`))) : h('p', null, 'Everything looks good.')), { wide: true });
}

function onJob(j: { id: string; kind: string; status: string; done: number; total: number; message: string; result?: unknown }) {
  const prev = S.jobs.get(j.id);
  S.jobs.set(j.id, j);
  redraw('top');
  document.dispatchEvent(new CustomEvent('ag-job', { detail: j }));
  if (prev?.status === 'running' && j.status !== 'running') toast(j.message, j.status === 'done' ? 'ok' : 'err', 6000);
  // A finished bake: pick up its frames.
  if (j.kind === 'web-bake' && j.status === 'done') void loadWebBakes(S.project, S.id).then(() => redraw('canvas', 'inspector'));
}

// ---- live web pages: the real page in an iframe over the canvas while scrubbing ----
let webLive = false;
const liveFrames = new Map<string, HTMLIFrameElement>();
let liveChip: HTMLElement | null = null;
export const isWebLive = () => webLive;
export function setWebLive(on: boolean) { webLive = on; updateLive(); }
function updateLive() {
  const wrap = view.parentElement as HTMLElement;
  const keep = new Set<string>();
  if (webLive && S.prep) {
    const ps = sceneAtTime(Math.floor(S.time));
    const local = S.time - ps.start;
    for (const b of boxesNow()) {
      const ly = ps.layers.get(b.id)?.layer;
      if (!ly || ly.type !== 'web' || !ly.web?.src || b.depth !== 0) continue;
      keep.add(b.id);
      let f = liveFrames.get(b.id);
      const src = `/api/p/${encodeURIComponent(S.id)}/files/${ly.web.src}`;
      if (!f || f.dataset.src !== src) {
        f?.remove();
        f = h('iframe', { class: 'web-live', style: 'position:absolute;border:0;background:transparent;pointer-events:none;transform-origin:0 0;color-scheme:light' }) as HTMLIFrameElement;
        f.dataset.src = src; f.src = src;
        f.addEventListener('load', () => updateLive());
        wrap.append(f);
        liveFrames.set(b.id, f);
      }
      const [x, y, w, hh] = b.box;
      const [vw, vh] = resolveViewport(ly.web, w, hh);
      const k = Math.min(w / vw, hh / vh) * cssScale;
      Object.assign(f.style, { left: `${(x + (w - vw * k / cssScale) / 2) * cssScale}px`, top: `${(y + (hh - vh * k / cssScale) / 2) * cssScale}px`, width: `${vw}px`, height: `${vh}px`, transform: `scale(${k})`, opacity: String(b.opacity) });
      const t = webTime(ly.web, local, S.prep.fps, webBakeOf(ly.id)?.duration ?? 1e9);
      try {
        const win = f.contentWindow as (Window & { __hf?: { seek?: (t: number) => unknown }; __player?: { renderSeek?: (t: number) => unknown; seek?: (t: number) => unknown } }) | null;
        if (win?.__hf?.seek) win.__hf.seek(t); else (win?.__player?.renderSeek ?? win?.__player?.seek)?.call(win?.__player, t);
      } catch { /* the page isn't ready yet */ }
    }
  }
  for (const [id, f] of liveFrames) if (!keep.has(id)) { f.remove(); liveFrames.delete(id); }
  if (webLive && !liveChip) { liveChip = h('span', { class: 'live-chip', style: 'position:absolute;left:8px;top:8px;padding:2px 8px;border-radius:6px;background:rgba(20,24,40,.8);color:#cfd6ff;font-size:12px;pointer-events:none;z-index:5' }, 'Live page (stacking approximate)'); wrap.append(liveChip); }
  if (!webLive && liveChip) { liveChip.remove(); liveChip = null; }
}

// ---- canvas --------------------------------------------------------------------
let cssScale = 1; // CSS px per design px
let qualityFactor = 1;
const frameCosts: number[] = [];

function sizeCanvas() {
  if (!S.prep) return;
  const W = S.prep.format.w, H = S.prep.format.h;
  const r = stage.getBoundingClientRect();
  const availW = Math.max(120, r.width - 32), availH = Math.max(80, r.height - 24);
  cssScale = Math.min(availW / W, availH / H);
  const cw = Math.round(W * cssScale), ch = Math.round(H * cssScale);
  view.style.width = `${cw}px`; view.style.height = `${ch}px`;
  (view.parentElement as HTMLElement).style.width = `${cw}px`;
  (view.parentElement as HTMLElement).style.height = `${ch}px`;
  setBacking();
}
function setBacking() {
  const W = S.prep.format.w;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const q = S.quality === 'half' ? 0.5 : S.quality === 'full' ? 1 : S.playing ? qualityFactor : 1;
  const bw = Math.max(64, Math.round(W * cssScale * dpr * q));
  const bh = Math.round(bw * S.prep.format.h / W);
  if (view.width !== bw || view.height !== bh) { view.width = bw; view.height = bh; }
}

function draw() {
  if (!S.prep) return;
  const t0 = performance.now();
  drawAt(view, S.prep, S.time, { style: S.styleOn });
  if (webLive || liveFrames.size) updateLive();
  const cx = ctx2d(view);
  const W = S.prep.format.w, H = S.prep.format.h;
  const k = view.width / W;
  if (S.overlays.grid || S.overlays.safe) {
    cx.save();
    cx.setTransform(k, 0, 0, k, 0, 0);
    if (S.overlays.grid) {
      cx.strokeStyle = 'rgba(120,220,255,.35)'; cx.lineWidth = 1 / k;
      cx.beginPath();
      for (let i = 1; i < 3; i++) { cx.moveTo((i * W) / 3, 0); cx.lineTo((i * W) / 3, H); cx.moveTo(0, (i * H) / 3); cx.lineTo(W, (i * H) / 3); }
      cx.stroke();
    }
    if (S.overlays.safe) {
      const key = S.prep.format.safe?.replace(/[{}]/g, '') ?? 'layout.safe.16x9';
      const inset = (S.prep.tokens.get(key) as { inset: number[] } | undefined)?.inset ?? [0.05, 0.05, 0.05, 0.05];
      const [tt, rr, bb, ll] = inset;
      cx.strokeStyle = 'rgba(255,200,0,.8)'; cx.setLineDash([12, 8]); cx.lineWidth = 2 / k;
      cx.strokeRect(ll * W, tt * H, W * (1 - ll - rr), H * (1 - tt - bb)); cx.setLineDash([]);
    }
    cx.restore();
  }
  const cost = performance.now() - t0;
  if (S.playing && S.quality === 'auto') {
    frameCosts.push(cost);
    if (frameCosts.length > 8) frameCosts.shift();
    const avg = frameCosts.reduce((a, b) => a + b, 0) / frameCosts.length;
    // Keep each frame comfortably inside a 60 Hz refresh: lower the preview resolution, never the frame rate.
    if (frameCosts.length >= 4 && avg > 12 && qualityFactor > 0.45) { qualityFactor = Math.max(0.45, qualityFactor * 0.8); frameCosts.length = 0; setBacking(); }
    else if (frameCosts.length >= 8 && avg < 5 && qualityFactor < 1) { qualityFactor = Math.min(1, qualityFactor * 1.15); frameCosts.length = 0; setBacking(); }
  }
}

/**
 * One box per top-level layer (groups = union of their parts), so a click selects
 * the whole illustration, not one of its shapes, like groups in any design tool.
 */
export function topBoxes() {
  const sc = sceneAtTime(Math.floor(S.time)).scene;
  const top = new Map<string, string>();
  const walk = (l: { id: string; children?: { id: string; children?: unknown[] }[] }, root: string) => { top.set(l.id, root); (l.children as typeof l[]) ?.forEach((c) => walk(c, root)); };
  for (const l of sc.layers) walk(l, l.id);
  const out = new Map<string, ReturnType<typeof boxesNow>[number]>();
  for (const b of boxesNow()) {
    const t = top.get(b.id) ?? b.id;
    const ex = out.get(t);
    if (!ex) { out.set(t, { ...b, id: t, depth: 0, role: sc.layers.find((l) => l.id === t)?.role ?? b.role, type: sc.layers.find((l) => l.id === t)?.type ?? b.type }); continue; }
    const x0 = Math.min(ex.box[0], b.box[0]), y0 = Math.min(ex.box[1], b.box[1]);
    const x1 = Math.max(ex.box[0] + ex.box[2], b.box[0] + b.box[2]), y1 = Math.max(ex.box[1] + ex.box[3], b.box[1] + b.box[3]);
    ex.box = [x0, y0, x1 - x0, y1 - y0];
    ex.opacity = Math.max(ex.opacity, b.opacity);
  }
  // A clipped group shows only its mask's area, however far its (zoomed) contents reach.
  const all = boxesNow();
  for (const l of sc.layers) {
    const b = out.get(l.id);
    const mask = l.type === 'group' && l.clip ? all.find((x) => x.id === l.children?.[0]?.id) : undefined;
    if (b && mask) b.box = [...mask.box] as typeof b.box;
  }
  // Keep draw order (later = on top).
  return sc.layers.map((l) => out.get(l.id)).filter((b): b is NonNullable<typeof b> => !!b);
}

function boxesNow() {
  return screenBoxes(evaluate(S.prep, S.time).current, S.prep.format.w, S.prep.format.h, measurer, imageSize);
}

function drawOverlay() {
  overlay.innerHTML = '';
  if (!S.prep) return;
  const W = S.prep.format.w, H = S.prep.format.h;
  // Pinned notes near this moment.
  let n = 0;
  for (const s of S.project.scenes) for (const c of s.comments ?? []) {
    if (c.status !== 'open' || c.frame === undefined) continue;
    n++;
    if (!c.box || Math.abs(c.frame - S.time) > S.prep.fps * 0.75) continue;
    const [x, y, w, hh] = c.box;
    overlay.appendChild(h('div', { class: 'note-box', title: c.text, style: `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${hh * 100}%` }, h('span', { class: 'note-pin' }, String(n)), h('span', { class: 'note-text' }, c.text)));
  }
  if (S.playing || S.noteMode) return;
  const sl = selectedLayer();
  if (!sl || !S.sel || sceneAtTime(Math.floor(S.time)).scene.id !== S.sel.sceneId) return;
  const b = topBoxes().find((x) => x.id === S.sel!.layerId) ?? nestedBox(S.sel!.layerId);
  if (!b) return;
  let [x, y, w, hh] = b.box;
  // Keep the handles clear of tiny elements.
  const minD = 30 / cssScale;
  if (w < minD) { x -= (minD - w) / 2; w = minD; }
  if (hh < minD) { y -= (minD - hh) / 2; hh = minD; }
  const box = h('div', { class: 'sel-box', style: `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(hh / H) * 100}%` },
    h('span', { class: 'sel-label' }, sl.layer.name ?? sl.layer.id),
    ...['nw', 'ne', 'sw', 'se'].map((c) => h('span', { class: `handle ${c}`, 'data-h': c })));
  if (b.opacity < 0.05) box.classList.add('invisible');
  overlay.appendChild(box);
}

function updateTransport() {
  if (!S.prep) return;
  const total = S.prep.total;
  const ps = sceneAtTime(Math.floor(S.time));
  transport.innerHTML = '';
  transport.append(
    h('div', { class: 't-left' },
      h('button', { class: 'icon-btn', title: 'Previous scene', onclick: () => { const i = Math.max(0, ps.index - (S.time - ps.start < 3 ? 1 : 0)); seek(S.prep.scenes[i].start); } }, icon('back', 16)),
      h('button', { class: 'play-btn', title: 'Play / pause (Space)', onclick: () => setPlaying(!S.playing) }, icon(S.playing ? 'pause' : 'play', 20)),
      h('button', { class: 'icon-btn flip', title: 'Next scene', onclick: () => { const nx = S.prep.scenes[ps.index + 1]; seek(nx ? nx.start : total - 1); } }, icon('back', 16)),
      h('span', { class: 'tc' }, h('b', null, fmtTime(S.time / S.prep.fps)), ` / ${fmtTime(total / S.prep.fps)}`),
      soundButton(),
      h('span', { class: 'muted small' }, `${ps.scene.name ?? ps.scene.id}`)),
    h('div', { class: 't-right' },
      toggle('loop', 'Loop', S.loop, () => { S.loop = !S.loop; updateTransport(); }),
      toggle('grid', 'Thirds grid', S.overlays.grid, () => { S.overlays.grid = !S.overlays.grid; redraw('canvas'); }),
      toggle('eye', 'Safe area', S.overlays.safe, () => { S.overlays.safe = !S.overlays.safe; redraw('canvas'); }),
      S.project.style || S.project.scenes.some((s) => s.style) ? toggle('style', 'Show the style', S.styleOn, () => { S.styleOn = !S.styleOn; redraw('canvas'); }) : null,
      h('button', { class: `icon-btn${S.noteMode ? ' on' : ''}`, title: 'Leave a note for Claude (N): drag a box on the frame', onclick: () => setNoteMode(!S.noteMode) }, icon('note', 16)),
      qualitySelect()));
}
/** Shows whether the video has sound, and mutes the preview (exports keep the sound). */
function soundButton() {
  const d = describeSound();
  if (!d.has) return h('button', { class: 'sound-btn none', title: d.text, onclick: () => { S.panel = 'sound'; document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.p === 'sound')); redraw('panel'); } }, icon('mute', 15), 'No sound');
  const m = isMuted();
  return h('button', { class: `sound-btn${m ? ' off' : ''}`, title: `${d.text}. Click to ${m ? 'unmute' : 'mute'} the preview (M).`, 'aria-pressed': String(!m), onclick: () => setMuted(!m) }, icon(m ? 'mute' : 'sound', 15), m ? 'Muted' : 'Sound');
}
function toggle(ic: string, title: string, on: boolean, fn: () => void) {
  return h('button', { class: `icon-btn${on ? ' on' : ''}`, title, 'aria-pressed': String(on), onclick: fn }, icon(ic, 16));
}
function qualitySelect() {
  const s = h('select', { class: 'mini', title: 'Preview quality. Auto lowers the preview resolution while playing so motion stays smooth. Exports are always full quality.' },
    h('option', { value: 'auto' }, 'Auto'), h('option', { value: 'full' }, 'Full'), h('option', { value: 'half' }, 'Half'));
  s.value = S.quality;
  s.onchange = () => { S.quality = s.value as typeof S.quality; setBacking(); redraw('canvas'); };
  return s;
}

// ---- playback --------------------------------------------------------------------
let playStart = 0, playFrom = 0;
function syncAudio(play: boolean) {
  if (play) void playAudio(S.time / S.prep.fps); else stopAudio();
}
document.addEventListener('ag-audio', () => { if (transport) { updateTransport(); redraw('timeline'); } });
export function setPlaying(p: boolean) {
  if (p === S.playing) return;
  S.playing = p;
  if (p) {
    if (S.time >= S.prep.total - 1) S.time = 0;
    playFrom = S.time; playStart = performance.now();
    qualityFactor = 1; frameCosts.length = 0;
    syncAudio(true);
    requestAnimationFrame(tick);
  } else {
    syncAudio(false);
    setBacking();
  }
  redraw('canvas', 'timeline');
}
function tick(now: number) {
  if (!S.playing) return;
  // Fractional time at the display refresh: real in-betweens, like a 60 fps export.
  let t = playFrom + ((now - playStart) / 1000) * S.prep.fps;
  // With sound playing, the picture follows the audio clock: they can't drift apart.
  const ac = audioClock();
  if (ac !== null) t = ac * S.prep.fps;
  if (t >= S.prep.total - 1) {
    if (S.loop) { playFrom = 0; playStart = now; t = 0; syncAudio(true); }
    else { S.time = S.prep.total - 1; setPlaying(false); return; }
  }
  S.time = t;
  draw();
  updatePlayhead();
  if (sceneAtTime(Math.floor(t)).scene.id !== shownScene) followScene();
  if (Math.floor(t) % 6 === 0) updateTransportTime();
  requestAnimationFrame(tick);
}
function updateTransportTime() { const b = transport.querySelector('.tc b'); if (b) b.textContent = fmtTime(S.time / S.prep.fps); }
function updatePlayhead() { document.dispatchEvent(new CustomEvent('ag-time')); }

export function seek(t: number) {
  const was = S.playing;
  if (was) { S.playing = false; syncAudio(false); }
  S.time = Math.max(0, Math.min(S.prep.total - 1, t));
  if (was) { S.playing = false; setPlaying(true); }
  redraw('canvas');
  updatePlayhead();
  followScene();
}

/** When the playhead enters another scene, the timeline and inspector follow it. */
let shownScene = '';
function followScene() {
  const id = sceneAtTime(Math.floor(S.time)).scene.id;
  if (id === shownScene) return;
  shownScene = id;
  if (S.sel && S.sel.sceneId !== id) { S.sel = null; S.selMotion = null; }
  redraw('inspector', 'timeline', 'canvas');
}

// ---- pointer on the stage ----------------------------------------------------------
function designPoint(e: MouseEvent): [number, number] {
  const r = view.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * S.prep.format.w, ((e.clientY - r.top) / r.height) * S.prep.format.h];
}
function hitTest(x: number, y: number) {
  // 8 screen pixels of slack so small elements are easy to grab; the smallest box wins ties.
  const tol = 8 / cssScale;
  const bs = topBoxes().filter((b) => b.role !== 'ambient' && b.opacity > 0.02 && x >= b.box[0] - tol && x <= b.box[0] + b.box[2] + tol && y >= b.box[1] - tol && y <= b.box[1] + b.box[3] + tol);
  const exact = bs.filter((b) => x >= b.box[0] && x <= b.box[0] + b.box[2] && y >= b.box[1] && y <= b.box[1] + b.box[3]);
  // Smallest box under the pointer wins (a label over a big card), else the topmost.
  const pool = exact.length ? exact : bs;
  return [...pool].sort((p, q) => p.box[2] * p.box[3] - q.box[2] * q.box[3])[0] ?? null;
}
// ---- inside groups ------------------------------------------------------------------
// Double-click enters a group (like any design tool): it selects the element under the
// pointer inside it, so parts of illustrations, screenshot highlights and the like can be
// moved and edited. Escape goes back up one level.
type LNode = { id: string; children?: LNode[] };
/** Ancestor ids of `id` in the current scene, outermost first (empty for a top-level layer). */
function ancestorsOf(id: string): string[] {
  const sc = sceneAtTime(Math.floor(S.time)).scene;
  const find = (ls: LNode[], trail: string[]): string[] | null => {
    for (const l of ls) {
      if (l.id === id) return trail;
      const r = l.children ? find(l.children, [...trail, l.id]) : null;
      if (r) return r;
    }
    return null;
  };
  return find(sc.layers as LNode[], []) ?? [];
}
function descendantsOf(id: string): Set<string> {
  const sc = sceneAtTime(Math.floor(S.time)).scene;
  const out = new Set<string>();
  const add = (l: LNode) => { for (const c of l.children ?? []) { out.add(c.id); add(c); } };
  const find = (ls: LNode[]): void => { for (const l of ls) { if (l.id === id) add(l); else if (l.children) find(l.children); } };
  find(sc.layers as LNode[]);
  return out;
}
/** The element to select inside `root` under the point: the smallest part, climbed to its group when that group is barely bigger (box + label = one highlight). */
function hitInside(root: string, x: number, y: number) {
  const inside = descendantsOf(root);
  // Clip masks aren't drawn: never pick one.
  const sc = sceneAtTime(Math.floor(S.time)).scene;
  const masks = new Set<string>();
  const findMasks = (ls: LNode[]) => { for (const l of ls as (LNode & { clip?: boolean })[]) { if (l.clip && l.children?.[0]) masks.add(l.children[0].id); if (l.children) findMasks(l.children); } };
  findMasks(sc.layers as LNode[]);
  for (const m of masks) inside.delete(m);
  const all = boxesNow();
  const within = (b: (typeof all)[number]) => x >= b.box[0] && x <= b.box[0] + b.box[2] && y >= b.box[1] && y <= b.box[1] + b.box[3];
  const area = (b: (typeof all)[number]) => Math.max(1, b.box[2] * b.box[3]);
  const cands = all.filter((b) => inside.has(b.id) && b.opacity > 0.02 && within(b)).sort((p, q) => area(p) - area(q));
  let pick = cands[0];
  if (!pick) return null;
  // Groups have no box of their own: theirs is the union of their parts.
  const unionOf = (gid: string) => {
    const ids = descendantsOf(gid);
    const bs = all.filter((b) => ids.has(b.id) && !masks.has(b.id));
    if (!bs.length) return undefined;
    const x0 = Math.min(...bs.map((b) => b.box[0])), y0 = Math.min(...bs.map((b) => b.box[1]));
    const x1 = Math.max(...bs.map((b) => b.box[0] + b.box[2])), y1 = Math.max(...bs.map((b) => b.box[1] + b.box[3]));
    return { ...bs[0], id: gid, box: [x0, y0, x1 - x0, y1 - y0] as typeof bs[0]['box'] };
  };
  for (const a of ancestorsOf(pick.id).reverse()) {
    if (a === root || !inside.has(a)) break;
    const ab = all.find((b) => b.id === a) ?? unionOf(a);
    if (!ab || area(ab) > area(pick) * 2.2) break;
    pick = ab;
  }
  return pick;
}
/** Screen box of any layer, nested or not (a group's is the union of its parts). */
function nestedBox(id: string) {
  const all = boxesNow();
  const own = all.find((b) => b.id === id);
  if (own) return own;
  const ids = descendantsOf(id);
  const bs = all.filter((b) => ids.has(b.id));
  if (!bs.length) return undefined;
  const x0 = Math.min(...bs.map((b) => b.box[0])), y0 = Math.min(...bs.map((b) => b.box[1]));
  const x1 = Math.max(...bs.map((b) => b.box[0] + b.box[2])), y1 = Math.max(...bs.map((b) => b.box[1] + b.box[3]));
  return { ...bs[0], id, box: [x0, y0, x1 - x0, y1 - y0] as (typeof bs)[0]['box'] };
}
/** Combined scale of the groups around `id` (a drag in the frame becomes a move in the parent's space). */
function parentScale(id: string): number {
  const chain = ancestorsOf(id);
  if (!chain.length) return 1;
  const nodes = evaluate(S.prep, S.time).current.nodes;
  let k = 1;
  const walk = (ns: typeof nodes, depth: number): boolean => {
    for (const n of ns) {
      if (n.id !== chain[depth]) continue;
      k *= Number(n.props.scale ?? 1) * Number(n.props.scaleX ?? 1);
      return depth + 1 >= chain.length ? true : walk(n.children ?? [], depth + 1);
    }
    return false;
  };
  walk(nodes, 0);
  return k || 1;
}

export function select(sceneId: string | null, layerId?: string) {
  S.sel = sceneId && layerId ? { sceneId, layerId } : null;
  S.selMotion = null;
  if (S.sel) S.selClip = null;
  redraw('canvas', 'inspector', 'timeline', 'panel');
}

function setNoteMode(on: boolean) {
  S.noteMode = on;
  stage.classList.toggle('noting', on);
  if (on) { setPlaying(false); toast('Drag a box around what the note is about', 'info', 2400); }
  redraw('canvas');
}

function wireStage() {
  let drag: null | { kind: 'move' | 'scale' | 'note'; start: [number, number]; base: [number, number]; baseScale: number; zoom: number; moved: boolean; center?: [number, number]; startDist?: number; noteEl?: HTMLElement; startPct?: [number, number] } = null;
  stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !S.prep) return;
    const r = view.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (S.noteMode) {
      if (!inside) return;
      const px: [number, number] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      const el = h('div', { class: 'note-drag' });
      overlay.appendChild(el);
      drag = { kind: 'note', start: [0, 0], base: [0, 0], baseScale: 1, zoom: 1, moved: false, noteEl: el, startPct: px };
      e.preventDefault();
      return;
    }
    if (S.playing) setPlaying(false);
    const handle = (e.target as HTMLElement).dataset?.h;
    const [x, y] = designPoint(e);
    const sl0 = selectedLayer();
    if (handle && sl0) {
      const b = topBoxes().find((bb) => bb.id === S.sel!.layerId);
      if (b) {
        const c: [number, number] = [b.box[0] + b.box[2] / 2, b.box[1] + b.box[3] / 2];
        drag = { kind: 'scale', start: [x, y], base: [0, 0], baseScale: Number(sl0.layer.props.scale ?? 1), zoom: 1, moved: false, center: c, startDist: Math.hypot(x - c[0], y - c[1]) || 1 };
        e.preventDefault();
        return;
      }
    }
    if (!inside) return;
    let hit = hitTest(x, y);
    if (!hit) { select(null); return; }
    // Inside a group already: clicks stay at that level (pick the part under the pointer).
    if (S.sel && S.sel.layerId !== hit.id && ancestorsOf(S.sel.layerId)[0] === hit.id) hit = hitInside(hit.id, x, y) ?? hit;
    const ps = sceneAtTime(Math.floor(S.time));
    if (!S.sel || S.sel.layerId !== hit.id) select(ps.scene.id, hit.id);
    const sl = selectedLayer();
    if (sl) {
      const cam = evaluate(S.prep, S.time).current.camera;
      // Parts inside zoomed groups move by the pointer's distance in their group's own units.
      drag = { kind: 'move', start: [x, y], base: [Number(sl.layer.props.x ?? 0), Number(sl.layer.props.y ?? 0)], baseScale: 1, zoom: (cam.zoom || 1) * parentScale(sl.layer.id), moved: false };
    }
    e.preventDefault();
  });
  stage.addEventListener('dblclick', (e) => {
    if (!S.prep || S.noteMode) return;
    // Into a group: select the part under the pointer.
    const [x, y] = designPoint(e);
    const sl = selectedLayer();
    if (sl && (sl.layer.children?.length ?? 0) > 0) {
      const inner = hitInside(sl.layer.id, x, y);
      if (inner) { select(sceneAtTime(Math.floor(S.time)).scene.id, inner.id); toast('Inside the group: drag to move this part. Esc goes back up.', 'info', 2200); return; }
    }
    const ta = document.querySelector<HTMLTextAreaElement>('#inspector textarea[data-k=text]');
    if (ta) { ta.focus(); ta.select(); }
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag || !S.prep) return;
    if (drag.kind === 'note') {
      const r = view.getBoundingClientRect();
      const px = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      const [sx, sy] = drag.startPct!;
      Object.assign(drag.noteEl!.style, { left: `${Math.min(px[0], sx) * 100}%`, top: `${Math.min(px[1], sy) * 100}%`, width: `${Math.abs(px[0] - sx) * 100}%`, height: `${Math.abs(px[1] - sy) * 100}%` });
      return;
    }
    const [x, y] = designPoint(e);
    const sl = selectedLayer();
    if (!sl) return;
    if (drag.kind === 'move') {
      let dx = (x - drag.start[0]) / drag.zoom, dy = (y - drag.start[1]) / drag.zoom;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      drag.moved = true;
      sl.layer.props.x = Math.round(drag.base[0] + dx);
      sl.layer.props.y = Math.round(drag.base[1] + dy);
    } else {
      const d = Math.hypot(x - drag.center![0], y - drag.center![1]);
      drag.moved = true;
      sl.layer.props.scale = +Math.max(0.05, drag.baseScale * (d / drag.startDist!)).toFixed(3);
    }
    applyLocal(() => {}, ['canvas']);
  });
  window.addEventListener('mouseup', async (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.kind === 'note') {
      const r = view.getBoundingClientRect();
      const px = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      const [sx, sy] = d.startPct!;
      const box = [Math.min(px[0], sx), Math.min(px[1], sy), Math.abs(px[0] - sx), Math.abs(px[1] - sy)].map((v) => +Math.max(0, Math.min(1, v)).toFixed(4)) as [number, number, number, number];
      const text = await promptBox('Note for Claude', 'What should change here?', '', { multiline: true, ok: 'Add note', hint: 'Claude reads your notes the next time you ask it in Claude Code (e.g. "address my notes"). Nothing changes until then.' });
      d.noteEl!.remove();
      if (text) {
        const ps = sceneAtTime(Math.floor(S.time));
        if (await S.client.post('comment', { sceneId: ps.scene.id, frame: Math.round(S.time), box: box[2] > 0.01 && box[3] > 0.01 ? box : undefined, text })) toast('Note added for Claude', 'ok');
      }
      setNoteMode(false);
      return;
    }
    const sl = selectedLayer();
    if (!d.moved || !sl) return;
    const ops = d.kind === 'move'
      ? [{ op: 'add' as const, path: `${sl.path}/props/x`, value: sl.layer.props.x }, { op: 'add' as const, path: `${sl.path}/props/y`, value: sl.layer.props.y }]
      : [{ op: 'add' as const, path: `${sl.path}/props/scale`, value: sl.layer.props.scale }];
    edit(ops, { local: () => {}, parts: ['canvas', 'inspector'] });
  });
}

// ---- keyboard ------------------------------------------------------------------------
function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  if (document.querySelector('.modal-back')) return;
  const typing = (t.tagName === 'INPUT' && !['range', 'checkbox', 'button', 'color'].includes((t as HTMLInputElement).type)) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
  if (typing) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) void redo(); else void undo(); return; }
  if (mod && e.code === 'KeyY') { e.preventDefault(); void redo(); return; }
  if (mod && e.code === 'KeyD') { e.preventDefault(); if (S.sel) duplicateLayer(); return; }
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); return; }
  if (e.code === 'Escape') {
    if (S.noteMode) setNoteMode(false);
    else if (S.sel && ancestorsOf(S.sel.layerId).length) select(S.sel.sceneId, ancestorsOf(S.sel.layerId).slice(-1)[0]); // back up one group
    else select(null);
    return;
  }
  if (e.code === 'KeyN') { setNoteMode(!S.noteMode); return; }
  if (e.code === 'KeyM' && !mod) { setMuted(!isMuted()); return; }
  if ((e.code === 'Delete' || e.code === 'Backspace') && S.selClip) {
    e.preventDefault();
    const tracks = S.project.audio?.tracks ?? [];
    const i = tracks.findIndex((c) => c.id === S.selClip);
    if (i >= 0) edit([{ op: 'remove', path: `/audio/tracks/${S.selClip}` }], { local: () => { tracks.splice(i, 1); S.selClip = null; }, parts: ['timeline', 'inspector'] });
    return;
  }
  if ((e.code === 'Delete' || e.code === 'Backspace') && S.sel) { e.preventDefault(); deleteLayer(); return; }
  if (e.code === 'Home') { seek(0); return; }
  if (e.code === 'End') { seek(S.prep.total - 1); return; }
  if (e.code === 'Comma') { seek(Math.round(S.time) - 1); return; }
  if (e.code === 'Period') { seek(Math.round(S.time) + 1); return; }
  const sl = selectedLayer();
  if (sl && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code) && !S.playing) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.code === 'ArrowLeft' ? -step : e.code === 'ArrowRight' ? step : 0;
    const dy = e.code === 'ArrowUp' ? -step : e.code === 'ArrowDown' ? step : 0;
    const nx = Math.round(Number(sl.layer.props.x ?? 0) + dx), ny = Math.round(Number(sl.layer.props.y ?? 0) + dy);
    edit(() => [{ op: 'add', path: `${sl.path}/props/x`, value: nx }, { op: 'add', path: `${sl.path}/props/y`, value: ny }], { key: `${sl.path}/nudge`, local: () => { sl.layer.props.x = nx; sl.layer.props.y = ny; }, parts: ['canvas', 'inspector'] });
    return;
  }
  if (e.code === 'ArrowRight') seek(Math.round(S.time) + (e.shiftKey ? S.prep.fps : 1));
  if (e.code === 'ArrowLeft') seek(Math.round(S.time) - (e.shiftKey ? S.prep.fps : 1));
}

export { currentScene, esc };
