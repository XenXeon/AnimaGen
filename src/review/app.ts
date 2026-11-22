// Review page app: live playback with the same engine the exporter uses,
// storyboard board, pinned comments, lint, and the human-only stage gates.
import type { Project, StageName } from '../schema/types.js';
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
const ctx = view.getContext('2d')!;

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

async function post(path: string, data: Record<string, unknown>) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, expectRev: project.meta.rev }) });
  const j = await r.json();
  if (!r.ok) { toast(j.error ?? 'failed'); await reload(); return false; }
  return true;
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
  opts = { scale: 1, tokens: prep.tokens, images, Path2D, glyphs, makeCanvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }) as never };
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
  void renderLint();
  draw();
}

/** Exact time being shown (fractional during smooth playback). */
let showTime = 0;

function draw(time: number = frame) {
  if (!prep) return;
  showTime = time;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawFrame(ctx as unknown as Ctx, evaluate(prep, time), opts);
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
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((w * prep.format.h) / prep.format.w);
  drawFrame(c.getContext('2d') as unknown as Ctx, evaluate(prep, f), { ...opts, scale: w / prep.format.w });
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

// ---- comment dragging --------------------------------------------------------
let dragStart: [number, number] | null = null;
const drag = $('drag');
view.addEventListener('mousedown', (e) => {
  if (playing) return;
  const r = view.getBoundingClientRect();
  dragStart = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
});
view.addEventListener('mousemove', (e) => {
  if (!dragStart) return;
  const r = view.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  Object.assign(drag.style, { display: 'block', left: `${Math.min(x, dragStart[0]) * 100}%`, top: `${Math.min(y, dragStart[1]) * 100}%`, width: `${Math.abs(x - dragStart[0]) * 100}%`, height: `${Math.abs(y - dragStart[1]) * 100}%` });
});
window.addEventListener('mouseup', async (e) => {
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

// ---- wiring ------------------------------------------------------------------
$('play').onclick = () => setPlaying(!playing);
$<HTMLInputElement>('scrub').oninput = (e) => seek(Number((e.target as HTMLInputElement).value));
for (const id of ['ovGrid', 'ovSafe', 'ovIds']) $(id).onchange = () => draw(showTime);
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${b.dataset.tab}`));
}));
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
  if (e.code === 'ArrowRight') seek(frame + (e.shiftKey ? prep.fps : 1));
  if (e.code === 'ArrowLeft') seek(frame - (e.shiftKey ? prep.fps : 1));
});
window.addEventListener('resize', () => void reload());
new EventSource('/events').addEventListener('changed', () => { void reload().then(() => toast(`updated → rev ${project.meta.rev} by ${project.meta.updatedBy}`)); });
void reload();
