// Sound panel boxes: automatic music + effects, the built-in effects library, your own
// files on any lane, and openly licensed sounds found online.
import { S, edit, appendOp } from './state.js';
import { h, icon, toast } from './ui.js';
import { lanesOf } from '../../core/audiomix.js';
import type { AudioClip } from '../../schema/types.js';

interface Catalog { sfx: { id: string; name: string; category: string; tags: string[]; seconds: number }[]; moods: { id: string; name: string; blurb: string }[] }
let catalog: Catalog | null = null;
let filter = 'all';
let addLane = 'sfx';
let lastResults: { id: string; title: string; creator?: string; license: string; duration?: number }[] = [];
let lastQuery = '';

let ctx: AudioContext | null = null;
async function play(url: string) {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  try {
    const b = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start();
  } catch { toast('Could not play that sound', 'err'); }
}

const CATS: [string, string][] = [['all', 'All'], ['transition', 'Transitions'], ['ui', 'Pops & clicks'], ['impact', 'Hits'], ['riser', 'Risers'], ['notify', 'Chimes'], ['magic', 'Magic'], ['counter', 'Counters'], ['foley', 'Foley']];

export function soundBoxes(redrawPanel: () => void): HTMLElement[] {
  const p = S.project;
  if (!catalog) void fetch('/api/sounds').then((r) => r.json()).then((c) => { catalog = c; redrawPanel(); });
  const running = [...S.jobs.values()].find((j) => j.status === 'running' && /^sound-/.test(j.kind));

  // ---- automatic -----------------------------------------------------------------------------------
  const mood = h('select', { class: 'block' }, h('option', { value: 'auto' }, 'Auto (from the topic)'), ...(catalog?.moods ?? []).map((m) => h('option', { value: m.id, title: m.blurb }, m.name))) as HTMLSelectElement;
  const wantMusic = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const wantSfx = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const blurb = h('p', { class: 'hint' });
  const showBlurb = () => { blurb.textContent = catalog?.moods.find((m) => m.id === mood.value)?.blurb ?? 'Chooses a mood from what the video is about.'; };
  mood.addEventListener('change', showBlurb); showBlurb();
  const hasGenerated = (p.audio?.tracks ?? []).some((c) => c.source?.library === 'animagen');
  const auto = h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('sparkle', 15), 'Music and effects, automatically'),
    h('div', { class: 'field' }, h('span', null, 'Mood'), mood), blurb,
    h('label', { class: 'check' }, wantMusic, 'Background music (composed for this video)'),
    h('label', { class: 'check' }, wantSfx, 'Sound effects on the moments that matter'),
    h('button', { class: 'primary block', disabled: !!running, onclick: async () => {
      if (!wantMusic.checked && !wantSfx.checked) { toast('Tick music, effects, or both', 'err'); return; }
      if (await S.client.post('sound-design', { mood: mood.value, music: wantMusic.checked, sfx: wantSfx.checked })) { toast('Composing… this takes a few seconds', 'info', 4000); redrawPanel(); }
    } }, running ? h('span', { class: 'spinner' }) : icon('music', 16), running ? running.message : hasGenerated ? 'Make them again' : 'Add music and effects'),
    h('p', { class: 'hint' }, 'Everything is made on this computer and is yours to use. The music dips under the voice and ends on the end card. Effects go on transitions, the title, key arrivals and numbers, never on every move.'),
    hasGenerated ? h('button', { class: 'block', onclick: async () => { if (await S.client.post('sound-clear', {})) toast('Removing…', 'info'); } }, 'Remove generated music and effects') : null);

  // ---- library ---------------------------------------------------------------------------------------
  const lanes = lanesOf(p);
  const laneSel = h('select', { class: 'mini' }, ...lanes.map((l) => h('option', { value: l.id, selected: l.id === addLane }, l.name ?? l.id))) as HTMLSelectElement;
  laneSel.addEventListener('change', () => { addLane = laneSel.value; });
  const chips = h('div', { class: 'chips' }, ...CATS.map(([id, label]) => h('button', { class: `chip-btn${filter === id ? ' on' : ''}`, onclick: () => { filter = id; redrawPanel(); } }, label)));
  const list = h('div', { class: 'sfx-list' });
  for (const s of (catalog?.sfx ?? []).filter((x) => filter === 'all' || x.category === filter)) {
    list.appendChild(h('div', { class: 'sfx-row', title: s.tags.join(', ') },
      h('button', { class: 'icon-btn', title: 'Listen', onclick: () => void play(`/api/sounds/preview?id=${s.id}`) }, icon('play', 13)),
      h('span', { class: 'nm' }, s.name), h('span', { class: 'muted tiny' }, `${s.seconds.toFixed(1)}s`),
      h('button', { class: 'mini', title: 'Add at the playhead', onclick: async () => { if (await S.client.post('sound-add', { id: s.id, at: Math.round(S.time), lane: addLane })) toast(`Adding ${s.name} at the playhead`, 'info', 1500); } }, '+ Add')));
  }
  const lib = h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('sound', 15), 'Sound effects library'),
    h('p', { class: 'hint' }, `${catalog?.sfx.length ?? '…'} effects made in code, each with variations. Listen, then add at the playhead (move it on the timeline after).`),
    h('div', { class: 'row2' }, h('span', { class: 'small' }, 'Add to lane'), laneSel), chips, list);

  // ---- your files ------------------------------------------------------------------------------------
  const file = h('input', { type: 'file', accept: 'audio/*', style: 'display:none' }) as HTMLInputElement;
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    const path = await S.client.upload(f);
    if (!path) return;
    const tracks = p.audio?.tracks ?? [];
    let n = tracks.length + 1; while (tracks.some((t) => t.id === `${addLane}${n}`)) n++;
    const music = addLane === 'music';
    const tr: AudioClip = { id: `${addLane}${n}`, lane: addLane, name: f.name.replace(/\.[a-z0-9]+$/i, ''), path, startFrame: music ? 0 : Math.round(S.time), gainDb: music ? -14 : -6, ...(music ? { duck: true, fadeIn: 1, fadeOut: 2 } : {}) };
    edit([p.audio ? appendOp('/audio/tracks', p.audio.tracks, tr) : { op: 'add', path: '/audio', value: { tracks: [tr] } }], { local: () => { (p.audio ??= { tracks: [] }).tracks.push(tr); }, parts: ['panel', 'timeline'], msg: `Added to ${addLane}` });
    file.value = '';
  });
  const own = h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('folder', 15), 'Your own sound files'),
    h('p', { class: 'hint' }, 'WAV, MP3 or M4A. Music starts at 0 and dips under the voice; anything else lands at the playhead. Pick the lane above.'),
    h('button', { class: 'block', onclick: () => file.click() }, 'Add a file…'), file);

  // ---- online ----------------------------------------------------------------------------------------
  const q = h('input', { type: 'text', placeholder: 'e.g. rain, applause, calm piano', value: lastQuery }) as HTMLInputElement;
  q.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') void search(); });
  const kind = h('select', { class: 'mini' }, h('option', { value: 'sound_effect' }, 'Effects'), h('option', { value: 'music' }, 'Music'), h('option', { value: '' }, 'Any')) as HTMLSelectElement;
  const res = h('div', { class: 'sfx-list' });
  const fill = () => {
    res.innerHTML = '';
    for (const r of lastResults) res.appendChild(h('div', { class: 'sfx-row', title: `${r.title}${r.creator ? ` by ${r.creator}` : ''} · ${r.license}` },
      h('button', { class: 'icon-btn', title: 'Listen', onclick: () => void play(`/api/sounds/online-preview?id=${encodeURIComponent(r.id)}`) }, icon('play', 13)),
      h('span', { class: 'nm' }, r.title), h('span', { class: 'muted tiny' }, `${r.license}${r.duration ? ` · ${Math.round(r.duration)}s` : ''}`),
      h('button', { class: 'mini', onclick: async () => { if (await S.client.post('sound-add', { id: `ov:${r.id}`, at: Math.round(S.time), lane: addLane, music: addLane === 'music' })) toast('Fetching the sound…', 'info', 2000); } }, '+ Add')));
    if (!lastResults.length && lastQuery) res.appendChild(h('p', { class: 'hint' }, 'Nothing found. Try simpler words.'));
  };
  const search = async () => {
    lastQuery = q.value.trim();
    if (!lastQuery) return;
    res.innerHTML = ''; res.appendChild(h('span', { class: 'spinner' }));
    try { lastResults = await (await fetch(`/api/sounds/search?q=${encodeURIComponent(lastQuery)}&kind=${kind.value}`)).json(); if (!Array.isArray(lastResults)) throw new Error((lastResults as unknown as { error: string }).error); }
    catch (e) { lastResults = []; toast(`Search failed: ${(e as Error).message}`, 'err'); }
    fill();
  };
  fill();
  const online = h('div', { class: 'p-box' }, h('h4', { class: 'p-sub' }, icon('search', 15), 'Find sounds online'),
    h('p', { class: 'hint' }, 'Free-to-use sounds from Openverse (CC0 and CC BY). The credit is saved with the sound; CC BY needs it in your description.'),
    h('div', { class: 'row2' }, q, kind, h('button', { onclick: () => void search() }, 'Search')), res);

  return [auto, lib, own, online];
}

// A lane's "+" on the timeline opens this panel, set to add to that lane.
document.addEventListener('ag-add-sound', (e) => {
  addLane = ((e as CustomEvent).detail as { lane: string }).lane;
  S.panel = 'sound';
  document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.p === 'sound'));
  S.views.panel?.();
});
