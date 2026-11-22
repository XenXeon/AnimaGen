// Review page app: live playback with the same engine the exporter uses,
// storyboard board, pinned comments, lint, and the human-only stage gates.
import type { Layer, Project, StageName } from '../schema/types.js';
import { PRESETS } from '../core/presets.js';
import { applyStyle } from '../core/styles.js';
import type { Finding } from '../project/validate.js';
import { evaluate, prepare, type Prepared } from '../core/evaluate.js';
import { drawFrame, ctxMeasurer, type DrawOpts, type ImageLike, type Ctx } from '../core/draw.js';
import { screenBoxes } from '../core/geometry.js';
import { clearEaseCache } from '../core/easing.js';
import { GlyphText, specOf, type FaceInfo, type LoadedFace } from '../core/fonts.js';
import { glyphMeasurer } from '../core/text.js';
import opentype from 'opentype.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $<HTMLCanvasElement>('view');
// CPU-backed canvases on purpose: Chrome's GPU canvas draws small concave paths
// (glyph outlines) through a cached-mask atlas at quantized scales, so slowly
// zooming text stair-steps (measured R 1.93 vs 0.60 on the CPU raster).
const cpuCanvas = (w: number, h: number) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  c.getContext('2d', { willReadFrequently: true });
  return c;
};
const ctx = view.getContext('2d', { willReadFrequently: true })!;

// Vector glyph text with the same font files the exporter uses.
const familyFaces = new Map<string, LoadedFace[]>();
const glyphs = new GlyphText({ faces: (f) => familyFaces.get(f.toLowerCase()) ?? [] }, Path2D);
const measurer = glyphMeasurer(glyphs, ctxMeasurer(document.createElement('canvas').getContext('2d') as unknown as Ctx));

const familyLoads = new Map<string, Promise<void>>();
function loadFamily(fam: string): Promise<void> {
  const key = fam.toLowerCase();
  let p = familyLoads.get(key);
  if (!p) {
    p = (async () => {
      const infos: FaceInfo[] = await (await fetch(`/fonts/family?name=${encodeURIComponent(fam)}`)).json();
      const faces = (await Promise.all(infos.map(async (info) => {
        try {
          const buf = await (await fetch(`/fonts/file?key=${encodeURIComponent(info.key)}`)).arrayBuffer();
          return { ...info, font: opentype.parse(buf) } as LoadedFace;
        } catch { return null; }
      }))).filter((x): x is LoadedFace => !!x);
      familyFaces.set(key, faces);
      if (!faces.length) toast(`font "${fam}" not found; using canvas text`);
    })();
    familyLoads.set(key, p);
  }
  return p;
}

async function loadFonts(p: Prepared) {
  const families = new Set<string>(['Segoe UI']);
  for (const ps of p.scenes) for (const [id, props] of ps.base) if (ps.layers.get(id)?.layer.type === 'text') families.add(specOf(props).family);
  await Promise.all([...families].map(loadFamily));
  glyphs.invalidate();
}

let project: Project;
let prep: Prepared;
let opts: DrawOpts;
let human = 'human';
let frame = 0;
let playing = false;
let playStart = 0, playFrom = 0;
let selectedStage: StageName = 'brief';
const images = new Map<string, ImageLike>();
const audios: HTMLAudioElement[] = [];

function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => (t.style.display = 'none'), 2600);
}

// Writes are serialized and chain revisions, so fast successive edits never collide with each other.
let postChain: Promise<unknown> = Promise.resolve();
function post(path: string, data: Record<string, unknown>): Promise<boolean> {
  const run = async () => {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, expectRev: project.meta.rev }) });
    const j = await r.json();
    if (!r.ok) { toast(j.error ?? 'failed'); await reload(); return false; }
    if (typeof j.rev === 'number') project.meta.rev = j.rev;
    return true;
  };
  const p = postChain.then(run, run);
  postChain = p;
  return p;
}

async function loadImages() {
  for (const [id, a] of Object.entries(project.assets ?? {})) {
    if (a.kind === 'audio' || a.kind === 'font' || /\.(wav|mp3|m4a|ogg)$/i.test(a.path) || images.has(id)) continue;
    const img = new Image();
    img.src = `/files/${a.path}`;
    try { await img.decode(); images.set(id, img as unknown as ImageLike); } catch { /* missing asset shows in lint */ }
  }
  audios.splice(0).forEach((x) => x.pause());
  for (const t of project.audio?.tracks ?? []) {
    const el = new Audio(`/files/${t.path}`);
    el.dataset.start = String(t.startFrame ?? 0);
    el.volume = Math.min(1, Math.pow(10, (t.gainDb ?? 0) / 20));
    audios.push(el);
  }
}

async function reload() {
  const j = await (await fetch('/project')).json();
  project = j.project;
  human = j.human;
  clearEaseCache();
  try {
    // Fonts first (layout depends on their metrics), then prepare for real.
    await loadFonts(prepare(project, { measurer }));
    prep = prepare(project, { measurer });
  } catch (e) { toast(`project error: ${(e as Error).message}`); return; }
  await loadImages();
  opts = { scale: 1, tokens: prep.tokens, images, Path2D, glyphs, makeCanvas: (w, h) => cpuCanvas(w, h) as never };
  const W = prep.format.w, H = prep.format.h;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.min(W, $('wrap').parentElement!.clientWidth - 28);
  view.width = Math.round(cssW * dpr);
  view.height = Math.round((cssW * H / W) * dpr);
  view.style.width = `${cssW}px`;
  opts.scale = view.width / W;
  $<HTMLInputElement>('scrub').max = String(prep.total - 1);
  frame = Math.min(frame, prep.total - 1);
  $('title').textContent = project.meta.title;
  $('rev').textContent = `rev ${project.meta.rev} · ${project.meta.updatedBy ?? ''} · ${prep.total} frames @ ${prep.fps}fps · ${W}×${H}`;
  if (prep.errors.length) toast(prep.errors[0]);
  renderStages();
  renderTimeline();
  renderBoard();
  renderComments();
  renderBrief();
  renderInspector();
  void renderLint();
  draw(showTime || frame);
}

/** Exact time being shown (fractional during smooth playback). */
let showTime = 0;

function draw(time: number = frame) {
  if (!prep) return;
  showTime = time;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const fstate = evaluate(prep, time);
  drawFrame(ctx as unknown as Ctx, fstate, opts);
  if (fstate.style && fstate.style.kit !== 'none' && $<HTMLInputElement>('styleOn').checked) {
    const img = ctx.getImageData(0, 0, view.width, view.height);
    applyStyle(img.data, view.width, view.height, fstate.style, time);
    ctx.putImageData(img, 0, 0);
  }
  const W = prep.format.w, H = prep.format.h;
  ctx.save();
  ctx.setTransform(opts.scale, 0, 0, opts.scale, 0, 0);
  if ($<HTMLInputElement>('ovGrid').checked) {
    ctx.strokeStyle = 'rgba(0,255,200,.45)'; ctx.lineWidth = 1 / opts.scale; ctx.fillStyle = 'rgba(0,255,200,.8)'; ctx.font = '16px Segoe UI';
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(i * W / 6, 0); ctx.lineTo(i * W / 6, H); ctx.moveTo(0, i * H / 6); ctx.lineTo(W, i * H / 6); ctx.stroke(); }
    for (let c = 0; c < 6; c++) for (let r = 0; r < 6; r++) ctx.fillText(String.fromCharCode(65 + c) + (r + 1), c * W / 6 + 6, r * H / 6 + 20);
  }
  if ($<HTMLInputElement>('ovSafe').checked) {
    const key = prep.format.safe?.replace(/[{}]/g, '') ?? 'layout.safe.16x9';
    const [t, r, b, l] = (prep.tokens.get(key) as { inset: number[] }).inset;
    ctx.strokeStyle = 'rgba(255,200,0,.8)'; ctx.setLineDash([12, 8]); ctx.lineWidth = 2 / opts.scale;
    ctx.strokeRect(l * W, t * H, W * (1 - l - r), H * (1 - t - b)); ctx.setLineDash([]);
  }
  if ($<HTMLInputElement>('ovIds').checked) {
    const fs = evaluate(prep, showTime);
    ctx.font = '600 15px Segoe UI';
    for (const b of screenBoxes(fs.current, W, H, measurer, (id) => { const i = images.get(id); return i ? [i.width, i.height] : undefined; })) {
      if (b.opacity < 0.05) continue;
      ctx.strokeStyle = 'rgba(255,60,200,.9)'; ctx.lineWidth = 1.5 / opts.scale; ctx.strokeRect(...b.box);
      ctx.fillStyle = 'rgba(255,60,200,.9)'; ctx.fillRect(b.box[0], b.box[1] - 19, ctx.measureText(b.id).width + 8, 19);
      ctx.fillStyle = '#fff'; ctx.fillText(b.id, b.box[0] + 4, b.box[1] - 5);
    }
  }
  // Selected element outline.
  if (selected && mode === 'edit') {
    const b = boxesAt(showTime).find((x) => x.id === selected!.layerId);
    if (b) {
      ctx.strokeStyle = '#4cc9f0'; ctx.lineWidth = 2 / opts.scale; ctx.setLineDash([8 / opts.scale, 5 / opts.scale]);
      ctx.strokeRect(b.box[0] - 4, b.box[1] - 4, b.box[2] + 8, b.box[3] + 8); ctx.setLineDash([]);
    }
  }
  // Pinned comment boxes for this frame (±0.5s).
  for (const s of project.scenes) for (const c of s.comments ?? []) {
    if (!c.box || c.frame === undefined || c.status !== 'open' || Math.abs(c.frame - frame) > prep.fps / 2) continue;
    const [x, y, w, h] = c.box;
    ctx.strokeStyle = '#f2b33d'; ctx.lineWidth = 3 / opts.scale; ctx.strokeRect(x * W, y * H, w * W, h * H);
  }
  ctx.restore();
  const s = prep.scenes.reduce((acc, ps) => (ps.start <= frame ? ps : acc), prep.scenes[0]);
  $<HTMLInputElement>('scrub').value = String(frame);
  $('readout').textContent = `f${frame} · ${(frame / prep.fps).toFixed(2)}s · ${s.scene.id} +${frame - s.start}`;
  const ph = document.querySelector<HTMLElement>('.timeline .ph');
  if (ph) ph.style.left = `${(frame / prep.total) * 100}%`;
}

function tick(now: number) {
  if (!playing) return;
  const t = playFrom + ((now - playStart) / 1000) * prep.fps;
  frame = Math.floor(t);
  if (frame >= prep.total - 1) { frame = prep.total - 1; setPlaying(false); draw(); return; }
  // Smooth: evaluate the exact display time (fluid like a 60 fps export). Off: the project's own frame cadence.
  draw($<HTMLInputElement>('smoothPlay').checked ? t : frame);
  if (playing) requestAnimationFrame(tick);
}

function setPlaying(p: boolean) {
  playing = p;
  $('play').textContent = p ? '❚❚ Pause' : '▶ Play';
  if (p) {
    if (frame >= prep.total - 1) frame = 0;
    playFrom = frame;
    playStart = performance.now();
    for (const a of audios) {
      const start = Number(a.dataset.start) / prep.fps;
      const t = frame / prep.fps - start;
      if (t >= 0) { a.currentTime = t; void a.play(); }
    }
    requestAnimationFrame(tick);
  } else audios.forEach((a) => a.pause());
}

function seek(f: number) { frame = Math.max(0, Math.min(prep.total - 1, f)); if (playing) setPlaying(true); draw(); }

function renderStages() {
  const el = $('stages');
  el.innerHTML = '';
  for (const s of project.pipeline.order) {
    const st = project.pipeline.stages[s]?.status ?? 'not_started';
    const b = document.createElement('span');
    b.className = 'chip' + (s === selectedStage ? ' sel' : '');
    b.dataset.s = st;
    b.textContent = `${s} · ${st.replace('_', ' ')}`;
    b.onclick = () => { selectedStage = s; renderStages(); };
    el.appendChild(b);
  }
  const st = project.pipeline.stages[selectedStage];
  const box = $('stagebox');
  const status = st?.status ?? 'not_started';
  const approvals = (project.approvals ?? []).filter((a) => a.stage === selectedStage);
  box.innerHTML = `<div><b>${selectedStage}</b> <span class="muted">· ${status.replace('_', ' ')}</span></div>
    <div class="muted">${approvals.length ? `Approved by ${approvals[approvals.length - 1].by} at ${new Date(approvals[approvals.length - 1].at).toLocaleString()}` : 'Not approved yet.'}${st?.locks?.length ? `<br>Locks on approval: ${st.locks.join(', ')}` : ''}</div>
    <div class="row"><button class="primary" id="btnApprove">Approve ${selectedStage}</button><button class="danger" id="btnChanges">Request changes</button></div>`;
  $('btnApprove').onclick = async () => {
    if (!confirm(`Approve "${selectedStage}" as ${human}? Approved content gets locked; later edits need a change request.`)) return;
    if (await post('/approve', { stage: selectedStage })) toast(`${selectedStage} approved`);
  };
  $('btnChanges').onclick = async () => {
    const note = prompt(`What should change in "${selectedStage}"?`);
    if (!note) return;
    const s = prep.scenes.reduce((acc, ps) => (ps.start <= frame ? ps : acc), prep.scenes[0]);
    if (await post('/request-changes', { stage: selectedStage, note, sceneId: s.scene.id, frame })) toast('change request sent');
  };
}

function renderTimeline() {
  const tl = $('timeline');
  tl.innerHTML = '';
  for (const ps of prep.scenes) {
    const d = document.createElement('div');
    d.className = 'sc';
    d.style.left = `${(ps.start / prep.total) * 100}%`;
    d.style.width = `${(ps.scene.durationFrames / prep.total) * 100}%`;
    d.textContent = ps.scene.name ?? ps.scene.id;
    tl.appendChild(d);
    for (const k of ps.scene.storyboard?.keyframes ?? []) {
      const m = document.createElement('div');
      m.className = 'kf';
      m.title = k.title;
      m.style.left = `${((ps.start + k.frame) / prep.total) * 100}%`;
      tl.appendChild(m);
    }
    for (const c of ps.scene.comments ?? []) if (c.status === 'open' && c.frame !== undefined) {
      const m = document.createElement('div');
      m.className = 'cm';
      m.title = c.text;
      m.style.left = `${(c.frame / prep.total) * 100}%`;
      tl.appendChild(m);
    }
  }
  const ph = document.createElement('div');
  ph.className = 'ph';
  tl.appendChild(ph);
  tl.onclick = (e) => { const r = tl.getBoundingClientRect(); seek(Math.round(((e.clientX - r.left) / r.width) * prep.total)); };
}

function thumb(f: number, w = 340): HTMLCanvasElement {
  const c = cpuCanvas(w, Math.round((w * prep.format.h) / prep.format.w));
  const cx = c.getContext('2d')!;
  const fstate = evaluate(prep, f);
  drawFrame(cx as unknown as Ctx, fstate, { ...opts, scale: w / prep.format.w });
  if (fstate.style && fstate.style.kit !== 'none') {
    const img = cx.getImageData(0, 0, c.width, c.height);
    applyStyle(img.data, c.width, c.height, fstate.style, f);
    cx.putImageData(img, 0, 0);
  }
  return c;
}

function renderBoard() {
  const el = $('board');
  el.innerHTML = '';
  let n = 0;
  for (const ps of prep.scenes) for (const k of ps.scene.storyboard?.keyframes ?? []) {
    n++;
    const f = ps.start + k.frame;
    const card = document.createElement('div');
    card.className = 'card';
    card.appendChild(thumb(f));
    card.insertAdjacentHTML('beforeend', `<div class="t"><span class="num">${n}</span>${k.title}</div><div class="s">${ps.scene.id} · ${(f / prep.fps).toFixed(2)}s${k.reads ? `\nreads: ${k.reads}` : ''}${k.sound ? `\nsound: ${k.sound}` : ''}${k.status ? `\n${k.status}` : ''}</div>`);
    card.onclick = () => seek(f);
    el.appendChild(card);
  }
  if (!n) el.innerHTML = '<p class="muted">No storyboard keyframes yet. Claude adds them in the storyboard stage.</p>';
}

function renderComments() {
  const el = $('tab-comments');
  const all = project.scenes.flatMap((s) => (s.comments ?? []).map((c) => ({ ...c, scene: s.id })));
  el.innerHTML = all.length ? '' : '<p class="muted">No comments. Pause and drag on the frame to add one.</p>';
  for (const c of all.reverse()) {
    const d = document.createElement('div');
    d.className = 'cm-item' + (c.status === 'resolved' ? ' resolved' : '');
    d.innerHTML = `<div class="muted">${c.author} · ${c.scene}${c.frame !== undefined ? ` · f${c.frame}` : ''} · ${c.status}</div><div style="white-space:pre-wrap"></div>`;
    (d.lastElementChild as HTMLElement).textContent = c.text;
    if (c.status === 'open') {
      const b = document.createElement('button');
      b.textContent = 'Resolve';
      b.onclick = async (e) => { e.stopPropagation(); if (await post('/resolve', { id: c.id })) toast('resolved'); };
      d.appendChild(b);
    }
    if (c.frame !== undefined) d.onclick = () => seek(c.frame!);
    el.appendChild(d);
  }
}

async function renderLint() {
  const el = $('tab-lint');
  el.innerHTML = '<p class="muted">Linting…</p>';
  const fs: Finding[] = await (await fetch('/lint')).json();
  const n = (s: string) => fs.filter((f) => f.severity === s).length;
  el.innerHTML = `<p class="muted">${n('error')} errors · ${n('warn')} warnings · ${n('info')} info</p>`;
  for (const f of fs) {
    const d = document.createElement('div');
    d.className = `f ${f.severity}`;
    d.innerHTML = `<code>${f.code}${f.frame !== undefined ? ` · f${f.frame}` : ''}</code><div></div>${f.fix ? '<div class="fix"></div>' : ''}`;
    (d.children[1] as HTMLElement).textContent = f.message;
    if (f.fix) (d.children[2] as HTMLElement).textContent = `fix: ${f.fix}`;
    if (f.frame !== undefined) d.onclick = () => seek(f.frame!);
    el.appendChild(d);
  }
}

function renderBrief() {
  const el = $('tab-brief');
  const b = project.brief ?? {};
  const st = project.story ?? {};
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  el.innerHTML = `<dl>
    <dt>One true thing</dt><dd>${esc(b.oneTrueThing) || '—'}</dd>
    <dt>Audience</dt><dd>${esc(b.audience) || '—'}</dd>
    <dt>Duration</dt><dd>${b.durationTargetSec ? `${b.durationTargetSec}s target` : '—'} · actual ${(prep.total / prep.fps).toFixed(1)}s</dd>
    <dt>Tone</dt><dd>${esc((b.tone ?? []).join(', ')) || '—'}</dd>
    <dt>Assumptions</dt><dd>${esc(b.assumptions) || '—'}</dd>
    <dt>Storyline</dt><dd>${esc(st.storylines?.find((s) => s.id === st.chosen)?.name) || '—'}</dd>
    <dt>Beats</dt><dd>${(st.beats ?? []).map((x) => `<div>• <b>${esc(x.id)}</b> ${esc(x.intent)}${x.vo ? `<br><span class="muted">VO: ${esc(x.vo)}</span>` : ''}</div>`).join('') || '—'}</dd>
  </dl>`;
}

// ---- editing (Phase 2) -------------------------------------------------------
let mode: 'edit' | 'comment' = 'edit';
let selected: { sceneId: string; layerId: string } | null = null;

const sizer = (id: string): [number, number] | undefined => { const i = images.get(id); return i ? [i.width, i.height] : undefined; };
function boxesAt(t: number) { return screenBoxes(evaluate(prep, t).current, prep.format.w, prep.format.h, measurer, sizer); }
function sceneOfTime(t: number) { return prep.scenes.reduce((acc, ps) => (ps.start <= t ? ps : acc), prep.scenes[0]); }
function designPoint(e: MouseEvent): [number, number] {
  const r = view.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * prep.format.w, ((e.clientY - r.top) / r.height) * prep.format.h];
}
function findLayer(layers: Layer[], id: string, base: string): { layer: Layer; path: string } | null {
  for (const l of layers) {
    const p = `${base}/${l.id}`;
    if (l.id === id) return { layer: l, path: p };
    if (l.children) { const f = findLayer(l.children, id, `${p}/children`); if (f) return f; }
  }
  return null;
}
function selectedLayer() {
  if (!selected) return null;
  const s = project.scenes.find((x) => x.id === selected!.sceneId);
  return s ? findLayer(s.layers, selected.layerId, `/scenes/${s.id}/layers`) : null;
}
/** Optimistic local change so the frame updates instantly; the server copy arrives via SSE. */
function applyLocal(mutate: () => void) {
  mutate();
  try { prep = prepare(project, { measurer }); opts.tokens = prep.tokens; } catch { /* server will reject */ }
  draw(showTime);
}
function hitTest(x: number, y: number) {
  const bs = boxesAt(showTime).filter((b) => b.opacity > 0.05 && x >= b.box[0] && x <= b.box[0] + b.box[2] && y >= b.box[1] && y <= b.box[1] + b.box[3]);
  // Topmost non-group first (later = drawn on top), then groups.
  return [...bs].reverse().find((b) => b.type !== 'group') ?? [...bs].reverse()[0] ?? null;
}

let moving: { start: [number, number]; base: [number, number]; zoom: number; moved: boolean; path: string } | null = null;

let dragStart: [number, number] | null = null;
const drag = $('drag');
view.addEventListener('mousedown', (e) => {
  if (playing) return;
  if (mode === 'edit') {
    const [x, y] = designPoint(e);
    const hit = hitTest(x, y);
    if (!hit) { selected = null; renderInspector(); draw(showTime); return; }
    const ps = sceneOfTime(showTime);
    selected = { sceneId: ps.scene.id, layerId: hit.id };
    const sl = selectedLayer();
    if (sl) {
      const cam = evaluate(prep, showTime).current.camera;
      moving = { start: [x, y], base: [Number(sl.layer.props.x ?? 0), Number(sl.layer.props.y ?? 0)], zoom: cam.zoom || 1, moved: false, path: sl.path };
    }
    renderInspector(true);
    document.querySelector<HTMLButtonElement>('.tabs button[data-tab=edit]')!.click();
    draw(showTime);
    return;
  }
  const r = view.getBoundingClientRect();
  dragStart = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
});
view.addEventListener('mousemove', (e) => {
  if (moving) {
    const [x, y] = designPoint(e);
    const dx = (x - moving.start[0]) / moving.zoom, dy = (y - moving.start[1]) / moving.zoom;
    if (!moving.moved && Math.hypot(dx, dy) < 3) return;
    moving.moved = true;
    const sl = selectedLayer();
    if (sl) applyLocal(() => { sl.layer.props.x = Math.round(moving!.base[0] + dx); sl.layer.props.y = Math.round(moving!.base[1] + dy); });
    return;
  }
  if (!dragStart) return;
  const r = view.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  Object.assign(drag.style, { display: 'block', left: `${Math.min(x, dragStart[0]) * 100}%`, top: `${Math.min(y, dragStart[1]) * 100}%`, width: `${Math.abs(x - dragStart[0]) * 100}%`, height: `${Math.abs(y - dragStart[1]) * 100}%` });
});
window.addEventListener('mouseup', async (e) => {
  if (moving) {
    const m = moving;
    moving = null;
    const sl = selectedLayer();
    if (m.moved && sl) {
      if (await post('/patch', { ops: [
        { op: 'add', path: `${m.path}/props/x`, value: sl.layer.props.x },
        { op: 'add', path: `${m.path}/props/y`, value: sl.layer.props.y },
      ] })) toast(`moved ${sl.layer.id}`);
    }
    return;
  }
  if (!dragStart) return;
  const r = view.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const box: [number, number, number, number] = [Math.min(x, dragStart[0]), Math.min(y, dragStart[1]), Math.abs(x - dragStart[0]), Math.abs(y - dragStart[1])].map((v) => +Math.max(0, Math.min(1, v)).toFixed(4)) as never;
  dragStart = null;
  drag.style.display = 'none';
  if (box[2] < 0.01 || box[3] < 0.01) return;
  const text = prompt('Comment on this spot:');
  if (!text) return;
  const s = prep.scenes.reduce((acc, ps) => (ps.start <= frame ? ps : acc), prep.scenes[0]);
  if (await post('/comment', { sceneId: s.scene.id, frame, box, text })) toast('comment added');
});

// ---- inspector ---------------------------------------------------------------
const PROP_SETS: Record<string, string[]> = {
  text: ['text', 'size', 'weight', 'color', 'font', 'letterSpacing', 'lineHeight', 'maxWidth', 'align'],
  rect: ['w', 'h', 'radius', 'fill', 'stroke', 'strokeWidth'],
  ellipse: ['w', 'h', 'fill', 'stroke', 'strokeWidth'],
  path: ['d', 'fill', 'stroke', 'strokeWidth'],
  image: ['w', 'h'],
  group: [],
};
const COMMON = ['x', 'y', 'scale', 'rotation', 'opacity'];
const RANGES: Record<string, [number, number, number]> = {
  x: [-1920, 1920, 1], y: [-1080, 1080, 1], scale: [0, 3, 0.01], rotation: [-180, 180, 0.5], opacity: [0, 1, 0.01],
  size: [8, 400, 1], w: [0, 1920, 1], h: [0, 1080, 1], radius: [0, 300, 1], strokeWidth: [0, 40, 0.5],
  letterSpacing: [-20, 120, 0.5], lineHeight: [0.7, 2.5, 0.01], maxWidth: [0, 1920, 1],
};
const COLOR_KEYS = new Set(['fill', 'stroke', 'color']);
/** What the engine uses when a prop is unset (mirrors evaluate/draw/text defaults). */
const PROP_DEFAULTS: Record<string, string | number> = {
  x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, letterSpacing: 0, lineHeight: 1.15, align: 'center', weight: 600,
  size: 64, font: 'Segoe UI', strokeWidth: 0, radius: 0, color: '#ffffff',
};
const esc2 = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const timers = new Map<string, number>();
function debounced(key: string, fn: () => void, ms = 250) {
  clearTimeout(timers.get(key));
  timers.set(key, window.setTimeout(fn, ms));
}

function toHex(v: unknown): string {
  const s = String(v ?? '');
  const resolved = s.startsWith('{') ? String(prep.tokens.resolve(s)) : s;
  return /^#[0-9a-f]{6}$/i.test(resolved) ? resolved : '#ffffff';
}

function control(key: string, value: unknown, onChange: (v: unknown) => void, def?: { type?: string; min?: number; max?: number; options?: string[] }): HTMLElement {
  const wrap = document.createElement('div');
  const type = def?.type ?? (key === 'text' || key === 'd' ? 'textarea' : COLOR_KEYS.has(key) ? 'color' : key === 'align' ? 'enum' : key === 'weight' ? 'enum' : typeof value === 'number' || RANGES[key] ? 'number' : 'string');
  const opts = def?.options ?? (key === 'align' ? ['left', 'center', 'right'] : key === 'weight' ? ['300', '400', '500', '600', '650', '700', '800', '900'] : undefined);
  if (type === 'textarea') {
    const t = document.createElement('textarea'); t.value = String(value ?? '');
    t.oninput = () => onChange(t.value); wrap.appendChild(t);
  } else if (type === 'enum' || type === 'ease' || type === 'spring') {
    const s = document.createElement('select');
    const list = opts ?? (type === 'ease' ? easeOptions() : springOptions());
    const cur = value === undefined || value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Unset: say what the engine actually uses instead of showing the first option.
    if (!cur) s.add(new Option(`(default${PROP_DEFAULTS[key] !== undefined ? `: ${PROP_DEFAULTS[key]}` : ''})`, '', false, true));
    for (const o of [...new Set([cur, ...list])].filter(Boolean)) s.add(new Option(o, o, false, o === cur));
    s.onchange = () => onChange(s.value === '' ? null : key === 'weight' ? Number(s.value) : s.value);
    wrap.appendChild(s);
  } else if (type === 'color') {
    wrap.className = 'pair';
    const c = document.createElement('input'); c.type = 'color'; c.value = toHex(value);
    const t = document.createElement('input'); t.type = 'text'; t.value = String(value ?? '');
    c.oninput = () => { t.value = c.value; onChange(c.value); };
    t.onchange = () => { c.value = toHex(t.value); onChange(t.value); };
    wrap.append(t, c);
  } else if (type === 'number') {
    const [mn, mx, st] = RANGES[key] ?? [def?.min ?? 0, def?.max ?? Math.max(10, Number(value ?? 0) * 3 || 100), 0.01];
    wrap.className = 'pair';
    const r = document.createElement('input'); r.type = 'range'; r.min = String(mn); r.max = String(mx); r.step = String(st);
    const n = document.createElement('input'); n.type = 'number'; n.step = String(st);
    const num = value === null || value === undefined || value === '' ? '' : String(value);
    // Unset: park the slider at the engine default and show it as a placeholder.
    const dflt = PROP_DEFAULTS[key];
    r.value = num || String(dflt ?? mn); n.value = num;
    if (!num && dflt !== undefined) n.placeholder = String(dflt);
    r.oninput = () => { n.value = r.value; onChange(Number(r.value)); };
    n.onchange = () => { r.value = n.value; onChange(n.value === '' ? null : Number(n.value)); };
    wrap.append(r, n);
  } else {
    const t = document.createElement('input'); t.type = 'text'; t.value = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
    t.onchange = () => { let v: unknown = t.value; if (/^-?\d+(\.\d+)?$/.test(t.value)) v = Number(t.value); onChange(v === '' ? null : v); };
    wrap.appendChild(t);
  }
  return wrap;
}

function easeOptions() { return prep.tokens.list().filter((t) => t.path.startsWith('motion.ease.')).map((t) => `{${t.path}}`).concat(['linear', 'easeOutBack', 'easeInOutExpo']); }
function springOptions() { return prep.tokens.list().filter((t) => t.path.startsWith('motion.spring.')).map((t) => `{${t.path}}`); }

function row(label: string, el: HTMLElement) {
  const r = document.createElement('div'); r.className = 'row';
  const l = document.createElement('label'); l.textContent = label; l.title = label;
  r.append(l, el);
  return r;
}

function renderInspector(force = false) {
  const el = $('tab-edit');
  if (!force && el.contains(document.activeElement)) return; // don't yank inputs from under the user's cursor
  el.innerHTML = '';
  el.classList.add('insp');
  const sl = selectedLayer();
  if (!sl || !selected) { el.innerHTML = '<p class="muted">Pause and click an element in the frame to edit it. Drag it to move it.</p>'; return; }
  const { layer, path } = sl;
  const scene = project.scenes.find((s) => s.id === selected!.sceneId)!;
  el.insertAdjacentHTML('beforeend', `<div><b>${esc2(layer.id)}</b> <span class="muted">· ${layer.type} in ${scene.id}${layer.anchor ? ` · anchor ${layer.anchor}` : ''}</span></div>`);

  const setProp = (k: string) => (v: unknown) => {
    applyLocal(() => { if (v === null) delete layer.props[k]; else layer.props[k] = v as never; });
    debounced(`${path}/${k}`, () => void post('/patch', { ops: [v === null ? { op: 'remove', path: `${path}/props/${k}` } : { op: 'add', path: `${path}/props/${k}`, value: v }] }));
  };
  el.insertAdjacentHTML('beforeend', '<h4>Properties</h4>');
  for (const k of [...new Set([...(PROP_SETS[layer.type] ?? []), ...COMMON, ...Object.keys(layer.props)])]) el.appendChild(row(k, control(k, layer.props[k], setProp(k))));

  el.insertAdjacentHTML('beforeend', '<h4>Motion</h4>');
  const motions = (scene.motions ?? []).filter((m) => m.target === layer.id);
  motions.forEach((m) => {
    const def = PRESETS[m.preset];
    const card = document.createElement('div'); card.className = 'motion';
    card.innerHTML = `<div class="head"><b>${esc2(m.preset)}</b><button class="danger" title="Remove this motion">✕</button></div><div class="desc">${esc2(def?.description ?? '')}</div>`;
    (card.querySelector('button') as HTMLButtonElement).onclick = () => void post('/patch', { ops: [{ op: 'remove', path: `/scenes/${scene.id}/motions/${m.id}` }] });
    const mpath = `/scenes/${scene.id}/motions/${m.id}`;
    card.appendChild(row('starts at', control('at', typeof m.at === 'number' ? m.at : `${m.at.cue}${m.at.offset ? (m.at.offset > 0 ? '+' : '') + m.at.offset : ''}`, (v) => {
      let at: unknown = v;
      if (typeof v === 'string') { const mm = /^(.+?)([+-]\d+)?$/.exec(v.trim()); at = mm ? { cue: mm[1], ...(mm[2] ? { offset: Number(mm[2]) } : {}) } : v; }
      debounced(`${mpath}/at`, () => void post('/patch', { ops: [{ op: 'replace', path: `${mpath}/at`, value: at }] }), 500);
    }, { type: 'string' })));
    for (const [k, pd] of Object.entries(def?.params ?? {})) {
      const cur = m.params?.[k] ?? project.presets?.[m.preset]?.params?.[k]?.default ?? pd.default;
      card.appendChild(row(k, control(k, cur, (v) => {
        const params = { ...(m.params ?? {}) };
        if (v === null || v === '') delete params[k]; else params[k] = v;
        applyLocal(() => { m.params = params; });
        debounced(`${mpath}/params/${k}`, () => void post('/patch', { ops: [{ op: 'add', path: `${mpath}/params`, value: params }] }));
      }, { type: pd.type === 'duration' ? 'string' : pd.type, min: pd.min, max: pd.max, options: pd.options })));
    }
    el.appendChild(card);
  });
  // Add a motion at the playhead.
  const add = document.createElement('div'); add.className = 'addm';
  const sel = document.createElement('select');
  for (const p of Object.values(PRESETS)) if (p.targets === 'any' || (p.targets === 'text' && layer.type === 'text')) sel.add(new Option(`${p.id} (${p.kind})`, p.id));
  const btn = document.createElement('button'); btn.textContent = '+ Add at playhead';
  btn.onclick = () => {
    const ps = sceneOfTime(showTime);
    const n = (scene.motions ?? []).length + 1;
    let id = `m_${layer.id}_${n}`;
    while ((scene.motions ?? []).some((x) => x.id === id)) id += 'x';
    void post('/patch', { ops: [{ op: 'add', path: `/scenes/${scene.id}/motions${scene.motions ? '/-' : ''}`, value: scene.motions ? { id, preset: sel.value, target: layer.id, at: Math.round(showTime - ps.start) } : [{ id, preset: sel.value, target: layer.id, at: Math.round(showTime - ps.start) }] }] }).then((ok) => ok && toast(`added ${sel.value}`));
  };
  add.append(sel, btn);
  el.appendChild(add);
}

function setMode(m: 'edit' | 'comment') {
  mode = m;
  $('modeEdit').classList.toggle('on', m === 'edit');
  $('modeComment').classList.toggle('on', m === 'comment');
  $('hint').textContent = m === 'edit' ? 'Pause, click an element to edit it; drag to move.' : 'Pause, then drag a box on the frame to pin a comment.';
  view.style.cursor = m === 'edit' ? 'default' : 'crosshair';
  draw(showTime);
}

// ---- wiring ------------------------------------------------------------------
$('modeEdit').onclick = () => setMode('edit');
$('modeComment').onclick = () => setMode('comment');
$('undo').onclick = () => void post('/undo', {}).then((ok) => ok && toast('undone'));
$('play').onclick = () => setPlaying(!playing);
$<HTMLInputElement>('scrub').oninput = (e) => seek(Number((e.target as HTMLInputElement).value));
for (const id of ['ovGrid', 'ovSafe', 'ovIds', 'styleOn']) $(id).onchange = () => draw(showTime);
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${b.dataset.tab}`));
}));
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if ((tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); void post('/undo', {}).then((ok) => ok && toast('undone')); return; }
  if (e.code === 'KeyE') setMode('edit');
  if (e.code === 'KeyC') setMode('comment');
  if (e.code === 'Escape') { selected = null; renderInspector(true); draw(showTime); }
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
  if (e.code === 'ArrowRight') seek(frame + (e.shiftKey ? prep.fps : 1));
  if (e.code === 'ArrowLeft') seek(frame - (e.shiftKey ? prep.fps : 1));
});
window.addEventListener('resize', () => void reload());
new EventSource('/events').addEventListener('changed', () => { void reload().then(() => toast(`updated → rev ${project.meta.rev} by ${project.meta.updatedBy}`)); });
void reload();
// Debug/test hook (used by tests and frame-pacing diagnostics).
(window as unknown as { __ag: unknown }).__ag = { draw: (t: number) => draw(t), drawTo: (c: CanvasRenderingContext2D, t: number, scale: number) => drawFrame(c as unknown as Ctx, evaluate(prep, t), { ...opts, scale }), get prep() { return prep; }, evaluate, drawFrame, get opts() { return opts; }, get playing() { return playing; } };
