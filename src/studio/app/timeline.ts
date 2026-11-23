// Timeline: ruler, scene blocks (drag the edge to change length), one track
// per element of the current scene with draggable animation bars (drag to
// retime, drag the right edge to change length), camera and voice rows.
import type { Layer, MotionInstance } from '../../schema/types.js';
import { PRESETS } from '../../core/presets.js';
import { S, currentScene, edit, redraw, sceneById, motionsOf, isRig } from './state.js';
import { CATEGORY, PRESET_NAMES, presetName, layerKindName, TRANSITION_NAMES } from './names.js';
import { h, icon, fmtTime } from './ui.js';
import { seek, select } from './editor.js';
import { infoOf, waveOfPath, clipLength } from './audio.js';
import { lanesOf, laneOf } from '../../core/audiomix.js';
import type { AudioClip } from '../../schema/types.js';

const LABEL_W = 184;
let zoom = 1;
let host: HTMLElement | null = null;
let ppf = 1; // px per frame

document.addEventListener('ag-time', () => placePlayhead());

function placePlayhead() {
  if (!host) return;
  const ph = host.querySelector<HTMLElement>('.tl-playhead');
  if (ph) ph.style.left = `${LABEL_W + S.time * ppf}px`;
  // Keep the playhead visible while playing when zoomed in.
  const sc = host.querySelector<HTMLElement>('.tl-scroll');
  if (sc && S.playing && zoom > 1) {
    const x = S.time * ppf;
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - LABEL_W - 40) sc.scrollLeft = Math.max(0, x - 60);
  }
}

const kindColor = (preset: string) => CATEGORY[PRESET_NAMES[preset]?.cat ?? 'other'].color;

export function renderTimeline(el: HTMLElement) {
  host = el;
  const keepScroll = el.querySelector<HTMLElement>('.tl-scroll')?.scrollLeft ?? 0;
  el.innerHTML = '';
  if (!S.prep) return;
  const total = S.prep.total, fps = S.prep.fps;
  const width = Math.max(200, el.clientWidth - LABEL_W - 16);
  ppf = (width * zoom) / total;
  const trackW = Math.ceil(total * ppf);
  const ps = currentScene();
  const scene = ps.scene;

  const head = h('div', { class: 'tl-head' },
    h('span', { class: 'tl-title' }, 'Timeline'),
    h('span', { class: 'muted small' }, `Showing: ${scene.name ?? scene.id}`),
    h('div', { class: 'grow' }),
    h('span', { class: 'muted tiny' }, 'Drag bars to retime · drag edges to change length'),
    h('button', { class: 'icon-btn', title: 'Zoom out', onclick: () => { zoom = Math.max(1, zoom / 1.5); renderTimeline(el); } }, '−'),
    h('button', { class: 'mini', title: 'Fit the whole video', onclick: () => { zoom = 1; renderTimeline(el); } }, 'Fit'),
    h('button', { class: 'icon-btn', title: 'Zoom in', onclick: () => { zoom = Math.min(40, zoom * 1.5); renderTimeline(el); } }, '+'));

  const rows = h('div', { class: 'tl-rows', style: `width:${LABEL_W + trackW}px` });
  // Ruler
  const ruler = h('div', { class: 'tl-track ruler', style: `width:${trackW}px` });
  const secs = total / fps;
  const step = pickStep(secs / zoom);
  for (let s = 0; s <= secs + 1e-6; s += step) {
    ruler.appendChild(h('span', { class: 'tick', style: `left:${s * fps * ppf}px` }, h('i', null, fmtTime(s, false).replace(/^0:/, '') + (step < 1 ? '' : 's'))));
  }
  for (const sc of S.project.scenes) for (const c of sc.comments ?? []) if (c.status === 'open' && c.frame !== undefined) {
    ruler.appendChild(h('button', { class: 'tl-note', title: `Note: ${c.text}`, style: `left:${c.frame * ppf}px`, onclick: (e: Event) => { e.stopPropagation(); seek(c.frame!); } }, icon('note', 11)));
  }
  scrubber(ruler);
  rows.appendChild(row(h('span', { class: 'muted tiny' }, 'time'), ruler, 'ruler-row'));

  // Scenes
  const scenesTrack = h('div', { class: 'tl-track scenes', style: `width:${trackW}px` });
  for (const p of S.prep.scenes) {
    const s = p.scene;
    const block = h('div', { class: `tl-scene${s.id === scene.id ? ' on' : ''}`, title: `${s.name ?? s.id} · ${(s.durationFrames / fps).toFixed(2)} s`, style: `left:${p.start * ppf}px;width:${Math.max(4, s.durationFrames * ppf - 2)}px`,
      onmousedown: (e: MouseEvent) => { if ((e.target as HTMLElement).classList.contains('edge')) return; seek(p.start + Math.max(0, Math.round((e.offsetX) / ppf))); if (S.sel) select(null); } },
      h('span', { class: 'nm' }, s.name ?? s.id), h('span', { class: 'len' }, `${(s.durationFrames / fps).toFixed(1)}s`),
      h('span', { class: 'edge', title: 'Drag to change the scene length' }));
    if (p.index > 0 && s.transitionIn && s.transitionIn.preset !== 'cut') block.appendChild(h('span', { class: 'tr-mark', title: `Transition: ${TRANSITION_NAMES[s.transitionIn.preset]?.name ?? s.transitionIn.preset}` }));
    edgeDrag(block.querySelector('.edge') as HTMLElement, s.durationFrames, (d) => {
      const nd = Math.max(Math.round(fps * 0.3), d);
      edit([{ op: 'replace', path: `/scenes/${s.id}/durationFrames`, value: nd }], { local: () => { s.durationFrames = nd; }, parts: ['canvas', 'timeline', 'inspector'] });
    }, (d) => { block.style.width = `${Math.max(4, Math.max(Math.round(fps * 0.3), d) * ppf - 2)}px`; (block.querySelector('.len') as HTMLElement).textContent = `${(Math.max(Math.round(fps * 0.3), d) / fps).toFixed(1)}s`; });
    scenesTrack.appendChild(block);
  }
  rows.appendChild(row(h('span', { class: 'lbl-main' }, icon('scenes', 14), 'Scenes'), scenesTrack, 'scene-row'));
  soundRows(rows, trackW, fps);

  // Element tracks of the current scene (top of the list = drawn on top).
  const flat: { layer: Layer; depth: number }[] = [];
  const walk = (ls: Layer[], d: number) => [...ls].reverse().forEach((l) => { flat.push({ layer: l, depth: d }); if (l.children && d < 2 && !isRig(l)) walk(l.children, d + 1); });
  walk(scene.layers.filter((l) => l.role !== 'caption' && l.role !== 'ambient'), 0);
  for (const { layer, depth } of flat) {
    const track = h('div', { class: 'tl-track', style: `width:${trackW}px` });
    track.appendChild(h('div', { class: 'scene-span', style: `left:${ps.start * ppf}px;width:${scene.durationFrames * ppf}px` }));
    const lanes = laneBars(motionsOf(scene, layer.id), ps, track);
    track.style.height = `${lanes * 22 + 4}px`;
    track.addEventListener('mousedown', (e) => { if (e.target === track || (e.target as HTMLElement).classList.contains('scene-span')) { select(scene.id, layer.id); seek(Math.round(e.offsetX / ppf)); } });
    const selected = S.sel?.layerId === layer.id;
    const label = h('div', { class: 'lbl', style: `padding-left:${8 + depth * 12}px` },
      h('button', { class: `eye${layer.hidden ? ' off' : ''}`, title: layer.hidden ? 'Show' : 'Hide', onclick: (e: Event) => {
        e.stopPropagation();
        const path = layerPath(scene.id, layer.id);
        if (!path) return;
        edit([layer.hidden ? { op: 'remove', path: `${path}/hidden` } : { op: 'add', path: `${path}/hidden`, value: true }], { local: () => { if (layer.hidden) delete layer.hidden; else layer.hidden = true; }, parts: ['canvas', 'timeline'] });
      } }, icon('eye', 13)),
      h('span', { class: 'kind' }, layerKindName(layer.type, layer.role)),
      h('span', { class: 'nm', title: layer.id }, layer.name ?? (layer.type === 'text' ? String(layer.props.text ?? layer.id).slice(0, 22) : layer.id)));
    label.addEventListener('click', () => { select(scene.id, layer.id); if (S.time < ps.start || S.time >= ps.start + scene.durationFrames) seek(ps.start + Math.min(scene.durationFrames - 1, Math.round(scene.durationFrames * 0.6))); });
    rows.appendChild(row(label, track, selected ? 'sel' : ''));
  }
  // Captions: one row, one block per caption (they are many small text layers).
  const caps = scene.layers.filter((l) => l.role === 'caption');
  if (caps.length) {
    const ct = h('div', { class: 'tl-track', style: `width:${trackW}px` });
    for (const c of caps) {
      const m = (scene.motions ?? []).filter((x) => x.target === c.id);
      const spans = m.map((x) => ps.expansions.get(x.id)?.exp.span).filter(Boolean) as [number, number][];
      if (!spans.length) continue;
      const a = Math.min(...spans.map((sp) => sp[0])), b2 = Math.max(...spans.map((sp) => sp[1]));
      ct.appendChild(h('span', { class: 'cap-block', title: String(c.props.text ?? ''), style: `left:${(ps.start + a) * ppf}px;width:${Math.max(3, (b2 - a) * ppf - 1)}px`, onmousedown: (e: MouseEvent) => { e.stopPropagation(); select(scene.id, c.id); seek(ps.start + a + 2); } }, ppf * (b2 - a) > 40 ? String(c.props.text ?? '') : ''));
    }
    rows.appendChild(row(h('span', { class: 'lbl-main' }, icon('cc', 14), `Captions (${caps.length})`), ct, ''));
  }
  // Camera
  const camMotions = (scene.motions ?? []).filter((m) => m.target === 'camera');
  const camTrack = h('div', { class: 'tl-track', style: `width:${trackW}px` }, h('div', { class: 'scene-span', style: `left:${ps.start * ppf}px;width:${scene.durationFrames * ppf}px` }));
  camTrack.style.height = `${laneBars(camMotions, ps, camTrack) * 22 + 4}px`;
  rows.appendChild(row(h('span', { class: 'lbl-main' }, icon('film', 14), 'Camera'), camTrack, 'cam-row'));
  rows.appendChild(h('div', { class: 'tl-playhead', style: `left:${LABEL_W + S.time * ppf}px` }));
  const scroll = h('div', { class: 'tl-scroll' }, rows);
  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom = Math.max(1, Math.min(40, zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
    renderTimeline(el);
  }, { passive: false });
  el.append(head, scroll);
  scroll.scrollLeft = keepScroll;
}

/** Sound lanes for the whole video, right under the scenes: Voice, Music, Sound effects and
 *  any custom lane, each with its clips (waveform, words, beats), mute/solo and an add button. */
function soundRows(rows: HTMLElement, trackW: number, fps: number) {
  const p = S.project;
  const clips = p.audio?.tracks ?? [];
  const words = p.cues?.words ?? [];
  const lanes = lanesOf(p);
  const anySolo = lanes.some((l) => l.solo);
  const snaps = () => [S.time, ...S.prep.scenes.map((x) => x.start), ...(p.cues?.beats?.frames ?? []), ...words.map((w) => w.f0)];
  for (const lane of lanes) {
    const mine = clips.filter((c) => laneOf(c) === lane.id);
    if (!mine.length && lane.id !== 'voice' && lane.id !== 'music' && lane.id !== 'sfx') continue;
    const tr = h('div', { class: `tl-track sound lane-${lane.id}${lane.muted || (anySolo && !lane.solo) ? ' silent' : ''}`, style: `width:${trackW}px` });
    tr.addEventListener('mousedown', (e) => { if (e.target === tr) { S.selClip = null; seek(Math.round(e.offsetX / ppf)); redraw('inspector', 'timeline'); } });
    for (const c of mine) tr.appendChild(clipBlock(c, fps, snaps));
    if (lane.id === 'voice') for (const w of words) tr.appendChild(h('span', { class: 'word', title: `"${w.text}" at ${fmtTime(w.f0 / fps)}`, style: `left:${w.f0 * ppf}px;width:${Math.max(2, (w.f1 - w.f0) * ppf - 1)}px` }, ppf * (w.f1 - w.f0) > 24 ? w.text : ''));
    const bm = p.cues?.beats;
    if (bm && lane.id === 'music') {
      const down = new Set(bm.downbeats);
      const every = ppf * (bm.frames[1] - bm.frames[0] || 1) < 4 ? 4 : 1;
      bm.frames.forEach((fr, i) => { if (down.has(fr) || i % every === 0) tr.appendChild(h('span', { class: `beat${down.has(fr) ? ' down' : ''}`, style: `left:${fr * ppf}px` })); });
    }
    if (!mine.length) tr.appendChild(h('span', { class: 'lane-empty' }, lane.id === 'voice' ? 'No voice yet: generate or record one in Sound' : lane.id === 'music' ? 'No music: compose some or add a file in Sound' : 'No sound effects: add them in Sound, or let AnimaGen place them'));
    const setLane = (patch: Record<string, unknown>) => {
      const cur = p.audio?.lanes ?? [];
      const next = cur.some((l) => l.id === lane.id) ? cur.map((l) => (l.id === lane.id ? { ...l, ...patch } : l)) : [...cur, { id: lane.id, ...patch }];
      edit([p.audio ? { op: 'add', path: '/audio/lanes', value: next } : { op: 'add', path: '/audio', value: { tracks: [], lanes: next } }], { local: () => { (p.audio ??= { tracks: [] }).lanes = next; }, parts: ['timeline'] });
    };
    const label = h('span', { class: 'lbl-main lane-lbl' },
      icon(lane.id === 'voice' ? 'mic' : lane.id === 'music' ? 'music' : 'sound', 14),
      h('span', { class: 'nm' }, lane.name ?? lane.id),
      h('button', { class: `lane-btn${lane.muted ? ' on' : ''}`, title: lane.muted ? 'Unmute this lane' : 'Mute this lane', onclick: (e: Event) => { e.stopPropagation(); setLane({ muted: !lane.muted }); } }, 'M'),
      h('button', { class: `lane-btn${lane.solo ? ' on' : ''}`, title: lane.solo ? 'Stop soloing' : 'Hear only this lane', onclick: (e: Event) => { e.stopPropagation(); setLane({ solo: !lane.solo }); } }, 'S'),
      h('button', { class: 'lane-btn', title: 'Add a sound to this lane', onclick: (e: Event) => { e.stopPropagation(); document.dispatchEvent(new CustomEvent('ag-add-sound', { detail: { lane: lane.id } })); } }, '+'));
    rows.appendChild(row(label, tr, 'sound-row'));
  }
}

/** One sound clip on its lane: drag to move (snaps to cuts, beats, words and the playhead), drag edges to trim. */
function clipBlock(c: AudioClip, fps: number, snaps: () => number[]): HTMLElement {
  const info = infoOf(c.id);
  const sel = S.selClip === c.id;
  const x0 = (c.startFrame ?? 0) * ppf;
  const est = c.durationFrames ?? Math.round(fps * 2);
  const el = h('div', { class: `clip${sel ? ' sel' : ''}${c.muted ? ' muted' : ''}${info && !info.exists ? ' missing' : ''}`, title: `${c.name ?? c.path}${c.gainDb ? ` · ${c.gainDb} dB` : ''}${c.duck ? ' · ducks under the voice' : ''}`, style: `left:${x0}px;width:${Math.max(6, est * ppf)}px` },
    h('span', { class: 'clip-name' }, c.name ?? c.path.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '')),
    h('span', { class: 'edge l', title: 'Drag to trim the start' }), h('span', { class: 'edge r', title: 'Drag to change the length' }));
  if (info && !info.exists) (el.querySelector('.clip-name') as HTMLElement).textContent = `File missing: ${c.path}`;
  void (async () => {
    const [w, len] = await Promise.all([waveOfPath(c.path), clipLength(c)]);
    if (len > 0) el.style.width = `${Math.max(6, len * fps * ppf)}px`;
    if (w) { el.style.backgroundImage = `url(${w.img})`; el.style.backgroundSize = `${w.seconds * fps * ppf}px 100%`; el.style.backgroundPositionX = `${-(c.trimStart ?? 0) * fps * ppf}px`; }
  })();
  const snap = (f: number) => { let best = f, bd = 7 / ppf; for (const s of snaps()) { const d = Math.abs(s - f); if (d < bd) { bd = d; best = s; } } return Math.round(best); };
  const commit = (ops: { op: 'add' | 'remove'; path: string; value?: unknown }[], local: () => void) => edit(ops, { local, parts: ['timeline', 'inspector'] });
  el.addEventListener('mousedown', (e) => {
    const t = e.target as HTMLElement;
    e.stopPropagation(); e.preventDefault();
    if (S.selClip !== c.id) {
      S.selClip = c.id; S.sel = null; S.selMotion = null;
      redraw('inspector', 'canvas');
      document.querySelectorAll('.clip.sel').forEach((o) => o.classList.remove('sel'));
      el.classList.add('sel');
    }
    const sx = e.clientX, start0 = c.startFrame ?? 0, trim0 = c.trimStart ?? 0, w0 = el.getBoundingClientRect().width;
    const mode = t.classList.contains('edge') ? (t.classList.contains('l') ? 'l' : 'r') : 'move';
    let nf = start0, nTrim = trim0, nLen = Math.round(w0 / ppf), moved = false;
    const mv = (ev: MouseEvent) => {
      const df = (ev.clientX - sx) / ppf;
      if (Math.abs(ev.clientX - sx) > 2) moved = true;
      if (mode === 'move') { nf = Math.max(0, snap(start0 + df)); el.style.left = `${nf * ppf}px`; }
      else if (mode === 'r') { nLen = Math.max(2, snap(start0 + w0 / ppf + df) - start0); el.style.width = `${nLen * ppf}px`; }
      else {
        const ns = Math.max(0, Math.min(snap(start0 + df), start0 + w0 / ppf - 2));
        nTrim = Math.max(0, trim0 + (ns - start0) / fps);
        nf = start0 + Math.round((nTrim - trim0) * fps);
        el.style.left = `${nf * ppf}px`; el.style.width = `${(w0 / ppf - (nf - start0)) * ppf}px`;
      }
    };
    const up = () => {
      window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
      if (!moved) return;
      const base = `/audio/tracks/${c.id}`;
      if (mode === 'move' && nf !== start0) commit([{ op: 'add', path: `${base}/startFrame`, value: nf }], () => { c.startFrame = nf; });
      if (mode === 'r') commit([{ op: 'add', path: `${base}/durationFrames`, value: nLen }], () => { c.durationFrames = nLen; });
      if (mode === 'l' && nf !== start0) {
        const d = nf - start0;
        const ops: { op: 'add'; path: string; value: unknown }[] = [{ op: 'add', path: `${base}/startFrame`, value: nf }, { op: 'add', path: `${base}/trimStart`, value: +nTrim.toFixed(3) }];
        if (c.durationFrames) ops.push({ op: 'add', path: `${base}/durationFrames`, value: Math.max(2, c.durationFrames - d) });
        commit(ops, () => { c.startFrame = nf; c.trimStart = +nTrim.toFixed(3); if (c.durationFrames) c.durationFrames = Math.max(2, c.durationFrames - d); });
      }
    };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  });
  return el;
}

/** Places bars in as few lanes as possible so overlapping animations stay visible. Returns the lane count. */
function laneBars(ms: MotionInstance[], ps: ReturnType<typeof currentScene>, track: HTMLElement): number {
  const ends: number[] = [];
  const sorted = [...ms].sort((x, y) => (ps.expansions.get(x.id)?.exp.span[0] ?? 0) - (ps.expansions.get(y.id)?.exp.span[0] ?? 0));
  for (const m of sorted) {
    const [a, b] = ps.expansions.get(m.id)?.exp.span ?? [0, 0];
    const w = Math.max(b - a, 10 / ppf);
    let lane = ends.findIndex((e) => e <= a);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = a + w + 1;
    const el = bar(m, ps.start);
    el.style.top = `${2 + lane * 22}px`;
    el.style.height = '19px';
    el.style.bottom = 'auto';
    track.appendChild(el);
  }
  return Math.max(1, ends.length);
}

function row(label: Node, track: HTMLElement, cls: string) {
  const r = h('div', { class: `tl-row ${cls}` }, h('div', { class: 'tl-label', style: `width:${LABEL_W}px` }, label), track);
  if (track.style.height) r.style.height = track.style.height;
  return r;
}

function pickStep(visibleSec: number) {
  for (const s of [0.25, 0.5, 1, 2, 5, 10, 30, 60]) if (visibleSec / s <= 14) return s;
  return 120;
}

function layerPath(sceneId: string, layerId: string): string | null {
  const find = (ls: Layer[], base: string): string | null => {
    for (const l of ls) {
      const p = `${base}/${l.id}`;
      if (l.id === layerId) return p;
      if (l.children) { const f = find(l.children, `${p}/children`); if (f) return f; }
    }
    return null;
  };
  const s = sceneById(sceneId);
  return s ? find(s.layers, `/scenes/${s.id}/layers`) : null;
}

function scrubber(el: HTMLElement) {
  el.addEventListener('mousedown', (e) => {
    const r = el.getBoundingClientRect();
    const go = (x: number) => seek(Math.round((x - r.left) / ppf));
    go(e.clientX);
    const mv = (ev: MouseEvent) => go(ev.clientX);
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  });
}

/** Drag helper for a right edge: reports the new length in frames. */
function edgeDrag(edge: HTMLElement, base: number, done: (frames: number) => void, live: (frames: number) => void) {
  edge.addEventListener('mousedown', (e) => {
    e.stopPropagation(); e.preventDefault();
    const x0 = e.clientX;
    let d = base;
    const mv = (ev: MouseEvent) => { d = Math.round(base + (ev.clientX - x0) / ppf); live(d); };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); if (d !== base) done(d); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  });
}

function bar(m: MotionInstance, sceneStart: number): HTMLElement {
  const ps = currentScene();
  const exp = ps.expansions.get(m.id);
  const [a, b] = exp?.exp.span ?? [0, 0];
  const len = Math.max(0, b - a);
  const def = PRESETS[m.preset];
  const cue = typeof m.at === 'object' ? m.at : null;
  const el = h('div', {
    class: `tl-bar${S.selMotion === m.id ? ' on' : ''}${len === 0 ? ' point' : ''}`,
    style: `left:${(sceneStart + a) * ppf}px;width:${Math.max(8, len * ppf)}px;--c:${kindColor(m.preset)}`,
    title: `${presetName(m.preset)} (${m.preset})\n${(a / S.prep.fps).toFixed(2)}s → ${(b / S.prep.fps).toFixed(2)}s${cue ? `\nLinked: starts relative to ${cue.cue}` : ''}`,
  }, h('span', { class: 'nm' }, presetName(m.preset)), cue ? h('span', { class: 'link', title: 'Linked to another animation: moving it keeps the link' }, '⛓') : null);
  const resizable = !!def?.params?.dur && !exp?.exp.reveal && m.preset !== 'ambient.push';
  if (resizable) el.appendChild(h('span', { class: 'edge' }));
  el.addEventListener('mousedown', (e) => {
    e.stopPropagation(); e.preventDefault();
    if (S.sel?.layerId !== m.target && m.target !== 'camera') S.sel = { sceneId: ps.scene.id, layerId: m.target };
    S.selMotion = m.id;
    const isEdge = (e.target as HTMLElement).classList.contains('edge');
    const x0 = e.clientX;
    let delta = 0;
    const mv = (ev: MouseEvent) => {
      delta = Math.round((ev.clientX - x0) / ppf);
      if (isEdge) el.style.width = `${Math.max(8, Math.max(2, len + delta) * ppf)}px`;
      else el.style.left = `${(sceneStart + Math.max(0, a + delta)) * ppf}px`;
    };
    const up = () => {
      window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
      const scene = ps.scene;
      if (!delta) { redraw('inspector', 'timeline', 'canvas'); return; }
      const mpath = `/scenes/${scene.id}/motions/${m.id}`;
      if (isEdge) {
        const dur = Math.max(2, len + delta);
        const params = { ...(m.params ?? {}), dur };
        edit([{ op: 'add', path: `${mpath}/params`, value: params }], { local: () => { m.params = params; }, parts: ['canvas', 'timeline', 'inspector'] });
      } else {
        const at = typeof m.at === 'number' ? Math.max(0, m.at + delta) : { ...m.at, offset: (m.at.offset ?? 0) + Math.max(-a, delta) };
        edit([{ op: 'replace', path: `${mpath}/at`, value: at }], { local: () => { m.at = at; }, parts: ['canvas', 'timeline', 'inspector'] });
      }
    };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  });
  return el;
}
