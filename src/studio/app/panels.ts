// Left library panels: Scenes, Add, Animate (live previews), Style, Sound, Claude.
import type { Layer } from '../../schema/types.js';
import { PRESETS } from '../../core/presets.js';
import { KITS } from '../../core/styles.js';
import { prepare } from '../../core/evaluate.js';
import { S, currentScene, edit, redraw, selectedLayer, appendOp, sceneAtTime } from './state.js';
import { CATEGORY, PRESET_NAMES, KIT_NAMES, STAGE_INFO, STATUS_INFO, type Category } from './names.js';
import { h, icon, toast, fmtTime, fmtAgo, whoName, confirmBox, promptBox } from './ui.js';
import { cpuCanvas, ctx2d, drawAt, measurer, miniProject } from './engine.js';
import { addLayer, addMotion, addScene, deleteScene, moveScene } from './actions.js';
import { seek, select } from './editor.js';
import { field, numberCtl, selectCtl } from './inspector.js';
import { getJSON } from './api.js';
import { soundBoxes } from './soundpanel.js';
import { charactersPanel } from './charpanel.js';

export function openAnimate() {
  S.panel = 'animate';
  document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.p === 'animate'));
  redraw('panel');
}

export function renderPanel(el: HTMLElement) {
  el.innerHTML = '';
  if (!S.prep) return;
  stopPreviews();
  void ({ scenes: scenesPanel, add: addPanel, animate: animatePanel, characters: charactersPanel, style: stylePanel, sound: soundPanel, claude: claudePanel })[S.panel](el);
}
const head = (title: string, sub?: string) => h('div', { class: 'p-head' }, h('h3', null, title), sub ? h('p', { class: 'muted small' }, sub) : null);

// ---- scenes ----------------------------------------------------------------------------
function scenesPanel(el: HTMLElement) {
  el.append(head('Scenes', 'Click a scene to jump to it. Each scene is one idea.'));
  const list = h('div', { class: 'scene-list' });
  const cur = sceneAtTime(Math.floor(S.time)).scene.id;
  S.prep.scenes.forEach((ps, i) => {
    const s = ps.scene;
    const c = cpuCanvas(160, Math.round((160 * S.prep.format.h) / S.prep.format.w));
    try { drawAt(c, S.prep, ps.start + Math.round(s.durationFrames * 0.7), { style: S.styleOn }); } catch { /* ignore */ }
    list.appendChild(h('div', { class: `scene-card${s.id === cur ? ' on' : ''}`, onclick: () => { select(null); seek(ps.start); } },
      h('span', { class: 'num' }, String(i + 1)), c,
      h('div', { class: 'sc-meta' }, h('b', null, s.name ?? s.id), h('span', { class: 'muted tiny' }, `${(s.durationFrames / S.prep.fps).toFixed(1)} s · ${s.layers.length} element${s.layers.length === 1 ? '' : 's'}`)),
      h('div', { class: 'sc-actions' },
        h('button', { class: 'icon-btn', title: 'Move up', onclick: (e: Event) => { e.stopPropagation(); moveScene(s.id, -1); } }, icon('up', 14)),
        h('button', { class: 'icon-btn', title: 'Move down', onclick: (e: Event) => { e.stopPropagation(); moveScene(s.id, 1); } }, icon('down', 14)),
        h('button', { class: 'icon-btn', title: 'Duplicate', onclick: (e: Event) => { e.stopPropagation(); addScene(i, s); } }, icon('copy', 14)),
        h('button', { class: 'icon-btn danger', title: 'Delete', onclick: async (e: Event) => { e.stopPropagation(); if (await confirmBox('Delete scene?', `"${s.name ?? s.id}" and everything in it. Ctrl+Z brings it back.`, 'Delete', true)) deleteScene(s.id); } }, icon('trash', 14)))));
  });
  el.append(list, h('button', { class: 'add-anim', onclick: () => { const i = S.prep.scenes.findIndex((p) => p.scene.id === cur); addScene(i); } }, icon('plus', 15), 'Add a scene after this one'));
}

// ---- add ---------------------------------------------------------------------------------
const STAR = 'M0,-100 C14,-24 24,-14 100,0 C24,14 14,24 0,100 C-14,24 -24,14 -100,0 C-24,-14 -14,-24 0,-100 Z';
const ARROW = 'M-120,-18 L40,-18 L40,-60 L120,0 L40,60 L40,18 L-120,18 Z';
function addPanel(el: HTMLElement) {
  const fmt = S.prep.format;
  const k = Math.min(fmt.w, fmt.h) / 1080;
  const text = (label: string, size: number, weight: number, color: string, font: string, sample: string) => h('button', { class: 'add-item text', onclick: () => addLayer({ type: 'text', anchor: 'center', name: label, props: { text: sample, size: Math.round(size * k), weight, color, font, ...(size < 60 ? { maxWidth: Math.round(fmt.w * 0.7) } : {}) } }, size >= 90 ? 'enter.maskUp' : 'enter.perWord') },
    h('span', { style: `font-size:${Math.min(26, size / 4)}px;font-weight:${weight}` }, label));
  const shape = (label: string, ic: string, layer: Omit<Layer, 'id'>, entrance = 'enter.popIn') => h('button', { class: 'add-item', onclick: () => addLayer(layer, entrance) }, icon(ic, 26), h('span', null, label));
  const file = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    const path = await S.client.upload(f);
    if (!path) return;
    const aid = path.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '_');
    const img = new Image(); img.src = URL.createObjectURL(f); await img.decode().catch(() => {});
    const scale = Math.min(1, (fmt.w * 0.5) / (img.width || 1), (fmt.h * 0.5) / (img.height || 1));
    await S.client.post('patch', { ops: [{ op: 'add', path: `/assets/${aid}`, value: { path, kind: 'image' } }] });
    addLayer({ type: 'image', anchor: 'center', asset: aid, name: f.name, props: { w: Math.round((img.width || 400) * scale), h: Math.round((img.height || 300) * scale) } }, 'enter.scaleSettle');
  });
  el.append(head('Add', 'Adds to the current scene, centred, with an entrance at the playhead.'),
    h('h4', { class: 'p-sub' }, 'Text'),
    h('div', { class: 'add-grid one' },
      text('Title', 120, 750, '{color.fg}', '{type.family.display}', 'Big idea'),
      text('Subtitle', 64, 600, '{color.fg}', '{type.family.display}', 'A supporting line'),
      text('Body', 44, 500, '{color.muted}', '{type.family.body}', 'A sentence that explains it in plain words.'),
      text('Highlight', 72, 800, '{color.accent}', '{type.family.display}', 'Wow.')),
    h('h4', { class: 'p-sub' }, 'Shapes'),
    h('div', { class: 'add-grid' },
      shape('Rectangle', 'rect', { type: 'rect', anchor: 'center', props: { w: Math.round(420 * k), h: Math.round(260 * k), radius: Math.round(24 * k), fill: '{color.accent}' } }, 'enter.scaleSettle'),
      shape('Circle', 'circle', { type: 'ellipse', anchor: 'center', props: { w: Math.round(240 * k), h: Math.round(240 * k), fill: '{color.accent}' } }),
      shape('Star', 'star', { type: 'path', anchor: 'center', props: { d: STAR, fill: '{color.accent}', scale: +k.toFixed(2) } }),
      shape('Arrow', 'arrow', { type: 'path', anchor: 'center', props: { d: ARROW, fill: '{color.fg}', scale: +k.toFixed(2) } }, 'enter.slide'),
      shape('Line', 'line', { type: 'rect', anchor: 'center', props: { w: Math.round(360 * k), h: Math.max(2, Math.round(6 * k)), radius: 3, fill: '{color.fg}' } }, 'enter.slide'),
      h('button', { class: 'add-item', onclick: () => file.click() }, icon('image', 26), h('span', null, 'Image…'))),
    h('h4', { class: 'p-sub' }, 'Web'),
    h('div', { class: 'add-grid one' },
      h('button', { class: 'add-item', title: 'A starter HTML page in the project folder (web/<name>/index.html). Edit it with any web technology; AnimaGen captures it frame by frame.', onclick: async () => {
        const name = await promptBox('New web page', 'Name', 'page');
        if (!name) return;
        const r = await S.client.post<{ layer?: string; file?: string }>('web-new', { name, scene: currentScene().scene.id });
        if (r?.layer) toast(`Added "${r.layer}": edit ${r.file} and press Bake in the inspector.`, 'ok', 6000);
      } }, icon('web', 26), h('span', null, 'Web page…')),
      h('button', { class: 'add-item', title: 'A ready-made block from the HyperFrames registry (Apache-2.0, credited in the upload kit). Browse names at hyperframes.heygen.com.', onclick: async () => {
        const name = await promptBox('From the HyperFrames registry', 'Block or component name', 'data-chart');
        if (!name) return;
        const r = await S.client.post<{ layer?: string; credit?: string }>('web-add', { name, scene: currentScene().scene.id });
        if (r?.layer) toast(`Added ${r.credit ?? r.layer}. Press Bake in the inspector to capture it.`, 'ok', 7000);
      } }, icon('web', 26), h('span', null, 'From the HyperFrames registry…'))),
    file);
}

// ---- animate -----------------------------------------------------------------------------
/** Cancels the live animation previews (one stop function per card, not one entry per frame). */
let previewStops: (() => void)[] = [];
function stopPreviews() { previewStops.forEach((f) => f()); previewStops = []; }

function animatePanel(el: HTMLElement) {
  const sl = selectedLayer();
  const layer = sl?.layer ?? null;
  const isText = layer?.type === 'text';
  const isChar = layer?.type === 'character';
  el.append(head('Animate', layer ? `Hover to preview on “${layer.name ?? layer.id}”, click to add it at the playhead.` : 'Select something in the frame to animate it. Camera moves work on the whole scene.'));
  const cats: Category[] = [...(isChar ? ['character' as Category] : []), 'entrance', 'text', 'emphasis', 'move', 'exit', 'camera'];
  for (const cat of cats) {
    const items = Object.values(PRESETS).filter((p) => (PRESET_NAMES[p.id]?.cat ?? 'other') === cat && (cat === 'camera' ? true : layer && (p.targets === 'any' || (p.targets === 'text' && isText) || (p.targets === 'character' && isChar))));
    if (cat === 'camera') items.splice(0, items.length, ...Object.values(PRESETS).filter((p) => p.id === 'ambient.push' || p.id === 'move.camera'));
    if (!items.length) continue;
    el.appendChild(h('h4', { class: 'p-sub', style: `--c:${CATEGORY[cat].color}` }, h('span', { class: 'dot' }), CATEGORY[cat].label, h('span', { class: 'muted tiny' }, ` · ${CATEGORY[cat].hint}`)));
    const grid = h('div', { class: 'anim-grid' });
    for (const p of items) {
      const target = cat === 'camera' ? 'camera' : layer!.id;
      const needsVoice = p.id === 'text.speak' && !(S.project.cues?.words?.length);
      const c = cpuCanvas(144, Math.round((144 * S.prep.format.h) / S.prep.format.w));
      const card = h('button', { class: `anim-card${needsVoice ? ' disabled' : ''}`, title: `${PRESET_NAMES[p.id]?.blurb ?? p.description}${needsVoice ? '\n(Needs a voiceover: add one in Sound.)' : ''}\nEngine id: ${p.id}`,
        onclick: () => { if (needsVoice) { toast('Add a voiceover in Sound first', 'err'); return; } addMotion(p.id, target, p.id === 'morph.to' && layer ? morphDefault(layer) : p.id === 'move.camera' ? { zoom: 1.15 } : undefined); } },
        c, h('b', null, PRESET_NAMES[p.id]?.name ?? p.id));
      // Live preview: the selected element (or a sample) playing this animation.
      let raf = 0;
      let mini: ReturnType<typeof prepare> | null = null;
      const still = () => { try { mini ??= prepare(miniProject(S.project, layer, { preset: p.id, params: p.id === 'morph.to' && layer ? morphDefault(layer) : p.id === 'move.camera' ? { zoom: 1.2 } : undefined, target: cat === 'camera' ? 'camera' : undefined }), { measurer }); drawAt(c, mini, Math.min(mini.total - 1, 44), { style: false }); } catch { ctx2d(c).clearRect(0, 0, c.width, c.height); } };
      const play = () => {
        if (!mini) still();
        if (!mini) return;
        const t0 = performance.now();
        const loop = (now: number) => {
          const t = ((now - t0) / 1000) * mini!.fps % mini!.total;
          try { drawAt(c, mini!, t, { style: false }); } catch { /* ignore */ }
          raf = requestAnimationFrame(loop);
        };
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      };
      previewStops.push(() => cancelAnimationFrame(raf));
      card.addEventListener('mouseenter', play);
      card.addEventListener('mouseleave', () => { cancelAnimationFrame(raf); still(); });
      requestAnimationFrame(still);
      grid.appendChild(card);
    }
    el.appendChild(grid);
  }
}
function morphDefault(layer: Layer): Record<string, unknown> {
  if (layer.type === 'text') return { to: 'New words' };
  return { to: STAR };
}

// ---- style ----------------------------------------------------------------------------------
let styleScope: 'video' | 'scene' = 'video';
function stylePanel(el: HTMLElement) {
  const ps = currentScene();
  const scene = ps.scene;
  const cur = styleScope === 'scene' ? scene.style : S.project.style;
  el.append(head('Style', 'Restyle the whole video in one click. Your scenes stay exactly as they are, so you can switch back any time.'),
    h('div', { class: 'seg small block' },
      h('button', { class: styleScope === 'video' ? 'on' : '', onclick: () => { styleScope = 'video'; redraw('panel'); } }, 'Whole video'),
      h('button', { class: styleScope === 'scene' ? 'on' : '', onclick: () => { styleScope = 'scene'; redraw('panel'); } }, `Only “${scene.name ?? scene.id}”`)));
  // Brand: a company's colours and fonts, read from its website, become the palette.
  const site = h('input', { type: 'text', placeholder: 'yourcompany.com' }) as HTMLInputElement;
  site.addEventListener('keydown', (e) => e.stopPropagation());
  el.append(h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('style', 15), 'Brand colours from a website'),
    h('div', { class: 'row2' }, site, h('button', { onclick: async () => {
      if (!site.value.trim()) { toast('Type the website first', 'err'); return; }
      if (await S.client.post('brand', { url: site.value.trim() })) toast('Reading the website’s colours and fonts…', 'info', 4000);
    } }, 'Apply')),
    h('p', { class: 'hint' }, 'Reads the site’s colours, fonts and logo on this computer and recolours the video with them. Undo puts the old colours back.')));
  const grid = h('div', { class: 'style-grid' });
  const W = 320, H = Math.round((W * S.prep.format.h) / S.prep.format.w);
  // A fully built moment of this scene (not mid-transition).
  const t = ps.start + Math.round(scene.durationFrames * 0.7);
  const base = cpuCanvas(W, H);
  drawAt(base, S.prep, t, { style: false });
  // Same background-brightness hint the renderer gives kits (they auto-invert on dark designs).
  const px = ctx2d(base).getImageData(0, 0, W, H).data;
  let lum = 0;
  for (let i = 0; i < px.length; i += 16) lum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
  const bgLum = lum / (px.length / 16);
  const kits = ['none', ...Object.keys(KITS)];
  for (const k of kits) {
    const c = cpuCanvas(W, H);
    const cx = ctx2d(c);
    cx.drawImage(base, 0, 0);
    if (k !== 'none') {
      const img = cx.getImageData(0, 0, W, H);
      try { KITS[k].apply(img.data, W, H, { ...Object.fromEntries(Object.entries(KITS[k].params).map(([pk, d]) => [pk, d.default])), _bgLum: bgLum }, t); } catch { /* ignore */ }
      cx.putImageData(img, 0, 0);
    }
    const on = (cur?.kit ?? 'none') === k;
    grid.appendChild(h('button', { class: `style-card${on ? ' on' : ''}`, title: k === 'none' ? 'The scenes exactly as designed' : KITS[k].description, onclick: () => setStyle(k === 'none' ? null : k, undefined) }, c, h('b', null, KIT_NAMES[k] ?? k)));
  }
  el.appendChild(grid);
  if (cur && KITS[cur.kit]) {
    const kit = KITS[cur.kit];
    const params = { ...(cur.params ?? {}) };
    const box = h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, `${KIT_NAMES[cur.kit] ?? cur.kit} settings`));
    for (const [pk, d] of Object.entries(kit.params)) {
      const v = params[pk] ?? d.default;
      const on = (nv: unknown) => { if (nv === null || nv === undefined) delete params[pk]; else params[pk] = nv; setStyle(cur.kit, params, true); };
      let ctl: Node;
      if (d.type === 'number') ctl = numberCtl(Number(v), { min: d.min ?? 0, max: d.max ?? Math.max(1, Number(d.default) * 4), step: (d.max ?? 10) - (d.min ?? 0) <= 2 ? 0.01 : 1, def: Number(d.default) }, on);
      else if (d.type === 'enum') ctl = selectCtl((d.options ?? []).map((o) => ({ value: o, label: o })), String(v), on);
      else if (d.type === 'boolean') { const cb = h('input', { type: 'checkbox', checked: !!v }); cb.addEventListener('change', () => on(cb.checked)); ctl = cb; }
      else if (d.type === 'color') { const ci = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : '#000000' }); ci.addEventListener('input', () => on(ci.value)); ctl = ci; }
      else { const ti = h('input', { type: 'text', value: Array.isArray(v) ? v.join(', ') : String(v ?? '') }); ti.addEventListener('change', () => on(d.type === 'colors' ? ti.value.split(',').map((s) => s.trim()).filter(Boolean) : ti.value)); ctl = ti; }
      box.appendChild(field(pk.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), ctl, d.description));
    }
    el.appendChild(box);
  }
  el.appendChild(h('p', { class: 'hint' }, 'Styles show live in the preview; switch "Show the style" off under the canvas to compare.'));

  function setStyle(kit: string | null, params?: Record<string, unknown>, debounced = false) {
    const body = { kit, params, scene: styleScope === 'scene' ? scene.id : undefined };
    const apply = () => {
      const target = styleScope === 'scene' ? scene : S.project;
      if (kit) (target as { style?: unknown }).style = { kit, ...(params && Object.keys(params).length ? { params } : {}) }; else delete (target as { style?: unknown }).style;
      S.prep = prepare(S.project, { measurer });
      S.styleOn = true;
      redraw('canvas', debounced ? 'top' : 'panel');
    };
    apply();
    const send = () => void S.client.post('style', body);
    if (debounced) { clearTimeout((setStyle as unknown as { t?: number }).t); (setStyle as unknown as { t?: number }).t = window.setTimeout(send, 300); } else send();
  }
}

// ---- sound ------------------------------------------------------------------------------------
const VOICES: [string, string][] = [['af_heart', 'Heart (US, warm)'], ['af_bella', 'Bella (US)'], ['af_nicole', 'Nicole (US, soft)'], ['am_michael', 'Michael (US)'], ['am_adam', 'Adam (US)'], ['bf_emma', 'Emma (UK)'], ['bm_george', 'George (UK)'], ['bm_lewis', 'Lewis (UK)']];
function soundPanel(el: HTMLElement) {
  const p = S.project;
  const beatsVo = (p.story?.beats ?? []).map((b) => b.vo).filter(Boolean).join('\n\n');
  const fromBeats = !!beatsVo;
  const script = h('textarea', { rows: 6, value: beatsVo, placeholder: 'Type or paste what the voice should say…' });
  const voice = selectCtl(VOICES.map(([v, l]) => ({ value: v, label: l })), 'af_heart', () => {});
  let speed = 1;
  const speedCtl = numberCtl(1, { min: 0.7, max: 1.4, step: 0.05, def: 1 }, (v) => { speed = v ?? 1; });
  const fit = h('input', { type: 'checkbox', checked: fromBeats });
  const running = [...S.jobs.values()].find((j) => j.status === 'running' && (j.kind === 'voiceover' || j.kind === 'align'));
  const gen = h('button', { class: 'primary block', disabled: !!running, onclick: async () => {
    const text = script.value.trim();
    if (!text) { toast('Write the script first', 'err'); return; }
    const useBeats = fromBeats && text === beatsVo;
    const r = await S.client.post('voiceover', { script: useBeats ? undefined : text, voice: (voice as HTMLSelectElement).value, speed, fit: fit.checked && useBeats });
    if (r) { toast('Generating the voice… this runs on your computer (about 2 s per second of speech)', 'info', 5000); redraw('panel'); }
  } }, running ? h('span', { class: 'spinner' }) : icon('mic', 16), running ? running.message : 'Generate voiceover');
  const rec = h('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
  rec.addEventListener('change', async () => {
    const f = rec.files?.[0];
    if (!f) return;
    const path = await S.client.upload(f);
    if (!path) return;
    const r = await S.client.post('align', { file: path, script: script.value.trim() || undefined, fit: fit.checked && fromBeats && script.value.trim() === beatsVo });
    if (r) toast('Syncing your recording to the words…', 'info', 4000);
  });
  const music = h('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
  music.addEventListener('change', async () => {
    const f = music.files?.[0];
    if (!f) return;
    const path = await S.client.upload(f);
    if (!path) return;
    const tr = { id: `music${(p.audio?.tracks ?? []).filter((t) => t.id.startsWith('music')).length || ''}`, path, startFrame: 0, gainDb: -12 };
    edit([p.audio ? appendOp('/audio/tracks', p.audio.tracks, tr) : { op: 'add', path: '/audio', value: { tracks: [tr] } }], { local: () => { (p.audio ??= { tracks: [] }).tracks.push(tr); }, parts: ['panel', 'timeline'], msg: 'Music added' });
  });
  const words = p.cues?.words ?? [];
  const hasCaps = p.scenes.some((s) => s.layers.some((l) => l.id.startsWith('cap_')));
  let maxWords = 4, pos = 'bottom';
  el.append(head('Sound', 'Voice, music and captions. Everything runs offline on your computer.'),
    h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('mic', 15), 'Voiceover from a script'),
      script,
      field('Voice', voice), field('Speed', speedCtl),
      fromBeats ? field('Fit scenes to the voice', fit, 'Each scene starts just before its first spoken word') : null,
      gen,
      h('p', { class: 'hint' }, 'Words are synced automatically, so text can appear exactly when it is spoken (animation “Sync to voice”).')),
    h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('sound', 15), 'Your own recording'),
      h('p', { class: 'hint' }, 'Upload a WAV/MP3 of you reading the script above; AnimaGen finds when each word is said.'),
      h('button', { class: 'block', onclick: () => rec.click() }, 'Upload recording…'), rec),
    ...soundBoxes(() => redraw('panel')),
    (p.audio?.tracks ?? []).some((t) => (t.lane ?? (t.id === 'vo' ? 'voice' : 'music')) === 'music') ? h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('music', 15), 'Cut to the music'),
      h('p', { class: 'hint' }, 'For your own music: find its beat, then move scene cuts onto bars (never in the middle of a spoken word).'),
      h('div', { class: 'row2' },
        h('button', { title: 'Find the tempo, beats, bars and big moments of the music', onclick: async () => { if (await S.client.post('beats', {})) toast('Listening for the beat…', 'info'); } }, icon('music', 14), p.cues?.beats ? `Beat: ${p.cues.beats.bpm} BPM` : 'Find the beat'),
        p.cues?.beats ? h('button', { title: 'Move each scene cut to the nearest bar or beat', onclick: async () => { if (await S.client.post('snap', {})) toast('Moving cuts onto the beat…', 'info'); } }, 'Cut on the beat') : null)) : document.createTextNode(''),
    h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('cc', 15), 'Captions'),
      words.length ? null : h('p', { class: 'hint' }, 'Captions need a voiceover (generated or your recording) first.'),
      words.length ? field('Words per caption', numberCtl(4, { min: 1, max: 8, def: 4 }, (v) => { maxWords = v ?? 4; })) : null,
      words.length ? field('Position', selectCtl([{ value: 'bottom', label: 'Bottom' }, { value: 'center', label: 'Centre' }, { value: 'top', label: 'Top' }], 'bottom', (v) => { pos = v; })) : null,
      words.length ? h('div', { class: 'row2' },
        h('button', { class: 'primary', onclick: async () => { if (await S.client.post('captions', { maxWords, position: pos })) toast('Captions added', 'ok'); } }, hasCaps ? 'Update captions' : 'Add captions'),
        hasCaps ? h('button', { onclick: async () => { if (await S.client.post('captions', { remove: true })) toast('Captions removed', 'ok'); } }, 'Remove') : null) : null));
}

// ---- claude -----------------------------------------------------------------------------------
function claudePanel(el: HTMLElement) {
  const p = S.project;
  const notes = p.scenes.flatMap((s) => (s.comments ?? []).map((c) => ({ ...c, scene: s })));
  const open = notes.filter((n) => n.status === 'open');
  el.append(head('Working with Claude'),
    h('div', { class: 'p-box explain-box' },
      h('p', null, h('b', null, 'Your edits here apply instantly.'), ' Notes are different: they are a to-do list for Claude.'),
      h('p', null, 'To have Claude act on them, ask it in Claude Code, for example:'),
      h('code', { class: 'copy', title: 'Click to copy', onclick: (e: Event) => { void navigator.clipboard.writeText((e.target as HTMLElement).textContent ?? ''); toast('Copied', 'ok', 1200); } }, `Address my notes in projects/${S.id}`),
      h('p', { class: 'muted small' }, 'Claude reads the notes, makes the changes, and marks each one done with what it changed.')),
    h('div', { class: 'p-sub-row' }, h('h4', { class: 'p-sub' }, `Notes (${open.length} open)`), h('button', { class: 'mini', onclick: () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN' })) }, icon('plus', 12), 'Add note')),
    notes.length ? '' : h('p', { class: 'hint' }, 'No notes yet. Press N (or the note button under the canvas), then drag a box around what should change.'),
    ...notes.reverse().map((n) => h('div', { class: `note-item ${n.status}` },
      h('div', { class: 'muted tiny' }, `${whoName(n.author) === 'you' ? 'You' : whoName(n.author)} · ${n.scene.name ?? n.scene.id}${n.frame !== undefined ? ` · ${fmtTime(n.frame / S.prep.fps)}` : ''}${n.at ? ` · ${fmtAgo(n.at)}` : ''}`),
      h('div', { class: 'note-txt' }, n.text),
      n.status === 'resolved' ? h('div', { class: 'muted tiny' }, `Done${n.resolvedBy ? ` by ${whoName(n.resolvedBy)}` : ''}`) : null,
      h('div', { class: 'row2' },
        n.frame !== undefined ? h('button', { class: 'mini', onclick: () => seek(n.frame!) }, 'Go to') : null,
        n.status === 'open' ? h('button', { class: 'mini', onclick: async () => { if (await S.client.post('resolve', { id: n.id, note: 'resolved by the user' })) toast('Marked done', 'ok'); } }, 'Mark done') : null))));

  // Checkpoints
  const stages = p.pipeline.order;
  const any = stages.some((s) => (p.pipeline.stages[s]?.status ?? 'not_started') !== 'not_started');
  const cp = h('details', { class: 'p-box', open: any && stages.some((s) => p.pipeline.stages[s]?.status === 'in_review') },
    h('summary', null, h('b', null, 'Checkpoints'), h('span', { class: 'muted small' }, any ? ' · Claude asks for your OK at each' : ' · optional, used when Claude directs a whole video')),
    h('p', { class: 'hint' }, 'When Claude directs a video from scratch it stops at each checkpoint for your OK. Approving locks that part, so later edits to it need a reason. Your own edits are never blocked.'),
    ...stages.map((s) => {
      const st = p.pipeline.stages[s]?.status ?? 'not_started';
      const info = STAGE_INFO[s];
      const si = STATUS_INFO[st] ?? { label: st, tone: 'muted' };
      return h('div', { class: 'stage-row' },
        h('div', null, h('b', null, info?.name ?? s), h('span', { class: `pill ${si.tone}` }, si.label), h('p', { class: 'muted tiny' }, info?.what ?? '')),
        h('div', { class: 'row2' },
          st === 'in_review' || st === 'changes_requested' || st === 'in_progress' ? h('button', { class: 'mini primary', onclick: async () => {
            if (!(await confirmBox(`Approve ${info?.name ?? s}?`, `This tells Claude the ${info?.name.toLowerCase() ?? s} is right and locks it, so Claude needs a reason to change it later.`, 'Approve'))) return;
            if (await S.client.post('approve', { stage: s })) toast(`${info?.name ?? s} approved`, 'ok');
          } }, 'Approve') : null,
          st !== 'not_started' && st !== 'approved' ? h('button', { class: 'mini', onclick: async () => {
            const note = await promptBox(`Changes to ${info?.name ?? s}`, 'What should Claude change?', '', { multiline: true, ok: 'Send to Claude', hint: 'This adds a note for Claude. It is applied when you next ask Claude to work on the project.' });
            if (!note) return;
            const ps = sceneAtTime(Math.floor(S.time));
            if (await S.client.post('request-changes', { stage: s, note, sceneId: ps.scene.id, frame: Math.round(S.time) })) toast('Sent to Claude as a note', 'ok');
          } }, 'Ask for changes') : null));
    }));
  el.appendChild(cp);

  // Recent changes
  const hist = h('details', { class: 'p-box' }, h('summary', null, h('b', null, 'Recent changes')));
  hist.addEventListener('toggle', async () => {
    if (!hist.open || hist.dataset.loaded) return;
    hist.dataset.loaded = '1';
    const list = await getJSON<{ rev: number; at: string; who: string; kind: string; summary?: string[]; note?: string }[]>(`${S.client.base()}/history?last=40`);
    for (const e of list.reverse().filter((x) => x.kind !== 'begin' && x.kind !== 'end')) {
      hist.appendChild(h('div', { class: 'hist-item' }, h('span', { class: 'muted tiny' }, `v${e.rev} · ${whoName(e.who)} · ${fmtAgo(e.at)}`), h('span', { class: 'small' }, e.note ?? (e.summary ?? []).slice(0, 3).join(' · ').replace(/\/scenes\//g, '').slice(0, 140) ?? e.kind)));
    }
  });
  el.appendChild(hist);
}
