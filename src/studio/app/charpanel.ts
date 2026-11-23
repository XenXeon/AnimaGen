// Characters panel: the mascot library, a creator with a live preview (the real engine,
// cycling expressions and talking), Open Peeps people (CC0), your own picture, and a
// mascot designed from a reference image. "Use" puts the character in the video.
import type { CharacterSpec, Project } from '../../schema/types.js';
import { prepare } from '../../core/evaluate.js';
import { S, currentScene, redraw } from './state.js';
import { h, toast } from './ui.js';
import { getJSON, postJSON } from './api.js';
import { cpuCanvas, drawAt, measurer, loadLibImages } from './engine.js';

interface Parts { bodies: string[]; species: string[]; eyes: string[]; hair: string[]; accessories: string[]; expressions: string[]; gestures: string[]; peeps: { head: string[]; skin: string[]; accessories: string[]; facialHair: string[] } }
interface LibEntry { id: string; spec: CharacterSpec; starter: boolean }

let parts: Parts | null = null;
let draft: CharacterSpec | null = null;
let draftId = '';
let tab: 'design' | 'peeps' | 'picture' | 'reference' = 'design';
const SHOW = ['happy', 'joyful', 'surprised', 'thinking', 'excited', 'worried', 'laugh', 'curious', 'love', 'determined'];

/** A tiny project that shows one character (optionally cycling expressions and talking). */
function miniProject(spec: CharacterSpec, live: boolean): Project {
  const base = S.project;
  const fmt = { ...base.formats[0], id: 'pv', w: 600, h: 600 };
  const fps = base.timebase.fps;
  const keys = SHOW.map((e, i) => ({ f: Math.round(i * fps * 1.6), v: e, ease: 'hold' }));
  const words = live ? Array.from({ length: 40 }, (_, i) => ({ text: ['hello', 'this', 'is', 'how', 'it', 'talks', 'about', 'things', 'okay'][i % 9], f0: Math.round(i * fps * 0.62), f1: Math.round(i * fps * 0.62 + fps * 0.42) })) : [];
  return {
    ...base, formats: [fmt], characters: { c: spec }, cues: { words }, audio: { tracks: [] }, style: undefined,
    scenes: [{ id: 'pv', durationFrames: fps * 16, background: '#232540', layers: [{ id: 'c', type: 'character', props: { character: 'c', h: 520, x: 300, y: 575, expression: 'happy' } }],
      motions: live ? [{ id: 'w', preset: 'char.wave', target: 'c', at: 8 }, { id: 'p', preset: 'char.point', target: 'c', at: Math.round(fps * 4.8) }, { id: 'j', preset: 'char.celebrate', target: 'c', at: Math.round(fps * 9.6) }] : [],
      ...(live ? { tracks: { 'c.expression': keys } } : {}) }],
  } as Project;
}

function preview(spec: CharacterSpec, size: number, live: boolean): HTMLCanvasElement {
  const c = cpuCanvas(size, size);
  void loadLibImages(spec).then(() => {
    let prep: ReturnType<typeof prepare>;
    try { prep = prepare(miniProject(spec, live), { measurer }); } catch { return; }
    if (!live) { drawAt(c, prep, 20, { style: false }); return; }
    const t0 = performance.now();
    const loop = (now: number) => {
      if (!c.isConnected && performance.now() - t0 > 500) return; // panel closed
      const t = (((now - t0) / 1000) * prep.fps) % prep.total;
      try { drawAt(c, prep, t, { style: false }); } catch { /* ignore */ }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  return c;
}

const sel = (label: string, options: string[], cur: string | undefined, on: (v: string) => void, names?: (v: string) => string) => {
  const s = h('select', null);
  for (const o of options) s.add(new Option(names ? names(o) : o || '(none)', o, false, o === cur));
  s.addEventListener('change', () => on(s.value));
  return h('label', { class: 'c-field' }, h('span', null, label), s);
};
const color = (label: string, cur: string | undefined, on: (v: string) => void) => {
  const i = h('input', { type: 'color', value: cur && /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#5b8cff' });
  i.addEventListener('input', () => on(i.value));
  return h('label', { class: 'c-field' }, h('span', null, label), i);
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function useCharacter(id: string, scene: 'this' | 'all') {
  const r = await postJSON<{ ok: boolean; layers?: string[]; error?: string }>(`${S.client.base()}/character-add`, { character: id, scene: scene === 'all' ? 'all' : currentScene().scene.id });
  if (r.ok) toast(scene === 'all' ? `Added to all ${S.project.scenes.length} scenes` : 'Added to this scene', 'ok');
  else toast(r.error ?? 'Could not add it', 'err');
}

export async function charactersPanel(el: HTMLElement) {
  el.append(h('div', { class: 'p-head' }, h('h3', null, 'Characters'), h('p', { class: 'muted small' }, 'A presenter or mascot that talks, blinks, reacts and gestures. Pick one, design your own, or bring a picture.')));
  parts ??= await getJSON<Parts>('/api/characters/parts');
  const lib = await getJSON<LibEntry[]>('/api/characters');
  // In this video.
  const here = Object.entries(S.project.characters ?? {});
  if (here.length) el.append(h('h4', { class: 'p-sub' }, 'In this video'), h('p', { class: 'hint' }, here.map(([id, c]) => c.name ?? id).join(', '), '. Select one on the canvas to change its expression or add gestures.'));
  // Library.
  el.append(h('h4', { class: 'p-sub' }, 'Library'));
  const grid = h('div', { class: 'char-grid' });
  for (const e of lib) {
    const card = h('div', { class: `char-card${draftId === e.id ? ' on' : ''}`, title: e.spec.source?.from ?? e.spec.name ?? e.id },
      preview(e.spec, 116, false), h('b', null, e.spec.name ?? e.id),
      h('div', { class: 'row2' },
        h('button', { class: 'mini', title: 'Add to the scene at the playhead', onclick: () => void useCharacter(e.id, 'this') }, 'Use'),
        h('button', { class: 'mini', title: 'Add to every scene', onclick: () => void useCharacter(e.id, 'all') }, 'All'),
        h('button', { class: 'mini', title: e.starter ? 'Edit a copy' : 'Edit', onclick: () => { draft = JSON.parse(JSON.stringify(e.spec)); draftId = e.starter ? '' : e.id; if (draft!.kind === 'procedural') tab = 'design'; redraw('panel'); } }, 'Edit'),
        e.starter ? null : h('button', { class: 'mini danger', title: 'Delete from the library', onclick: async () => { await postJSON('/api/characters/delete', { id: e.id }); redraw('panel'); } }, '×')));
    grid.appendChild(card);
  }
  el.append(grid);
  // Make one.
  el.append(h('h4', { class: 'p-sub' }, 'Make a character'));
  const tabs = h('div', { class: 'seg small' }, ([['design', 'Design'], ['peeps', 'Open Peeps'], ['picture', 'Your picture'], ['reference', 'From a reference']] as const).map(([k, label]) =>
    h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; redraw('panel'); } }, label)));
  el.append(tabs);
  if (tab === 'design') designTab(el);
  else if (tab === 'peeps') peepsTab(el);
  else if (tab === 'picture') pictureTab(el);
  else referenceTab(el);
}

function designTab(el: HTMLElement) {
  const P = parts!;
  if (!draft || draft.kind !== 'procedural') draft = { kind: 'procedural', name: 'Mascot', body: 'bean', species: 'none', eyes: 'round', hair: 'none', accessories: [], colors: { body: '#5b8cff', belly: '#a9c6ff', accent: '#ffcc33' } };
  const d = draft;
  const box = h('div', { class: 'creator' });
  const view = h('div', { class: 'creator-view' }, preview(d, 230, true));
  const refresh = () => { view.innerHTML = ''; view.appendChild(preview(d, 230, true)); };
  const set = (k: keyof CharacterSpec) => (v: string) => { (d as unknown as Record<string, unknown>)[k] = v; refresh(); };
  const setC = (k: string) => (v: string) => { d.colors = { ...(d.colors ?? {}), [k]: v }; refresh(); };
  const name = h('input', { type: 'text', value: d.name ?? '', placeholder: 'Name' });
  name.addEventListener('input', () => { d.name = name.value; });
  const accs = h('div', { class: 'chips' }, P.accessories.map((a) => {
    const on = (d.accessories ?? []).includes(a);
    return h('button', { class: `chip${on ? ' on' : ''}`, onclick: (ev: Event) => { const list = new Set(d.accessories ?? []); if (list.has(a)) list.delete(a); else list.add(a); d.accessories = [...list].slice(0, 4); (ev.currentTarget as HTMLElement).classList.toggle('on'); refresh(); } }, a);
  }));
  const belly = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.colors?.belly, onchange: (ev: Event) => { setC('belly')((ev.target as HTMLInputElement).checked ? '#ffffff' : ''); redraw('panel'); } }), 'Belly patch');
  box.append(view, h('div', { class: 'creator-ctl' },
    h('label', { class: 'c-field' }, h('span', null, 'Name'), name),
    sel('Body', P.bodies, d.body, set('body'), cap),
    sel('Species', P.species, d.species, set('species'), (v) => v === 'none' ? 'None' : cap(v)),
    sel('Eyes', P.eyes, d.eyes, set('eyes'), cap),
    sel('Hair', P.hair, d.hair, set('hair'), (v) => v === 'none' ? 'None' : cap(v)),
    sel('Look', ['vector', 'pixel'], d.render ?? 'vector', set('render'), (v) => v === 'pixel' ? 'Pixel art' : 'Smooth'),
    h('div', { class: 'c-colors' }, color('Body', d.colors?.body, setC('body')), d.colors?.belly ? color('Belly', d.colors.belly, setC('belly')) : null, color('Accent', d.colors?.accent, setC('accent')),
      d.body === 'human' ? color('Skin', d.colors?.skin ?? '#f2c29b', setC('skin')) : null, d.hair && d.hair !== 'none' ? color('Hair', d.colors?.hair, setC('hair')) : null),
    belly,
    h('span', { class: 'muted tiny' }, 'Accessories'), accs));
  el.append(box, h('div', { class: 'row2' },
    h('button', { title: 'Roll a random character', onclick: async () => { draft = await getJSON<CharacterSpec>(`/api/characters/random?seed=${Date.now()}`); draftId = ''; redraw('panel'); } }, '🎲 Random'),
    h('button', { class: 'primary', onclick: () => void saveDraft() }, draftId ? 'Save changes' : 'Save to library')));
}

async function saveDraft(spec = draft) {
  if (!spec) return;
  const r = await postJSON<{ ok: boolean; id?: string; error?: string }>('/api/characters/save', { spec, id: draftId || undefined });
  if (r.ok) { draftId = r.id!; toast(`Saved "${spec.name ?? r.id}". Use it from the library.`, 'ok'); redraw('panel'); } else toast(r.error ?? 'Could not save', 'err');
}

function peepsTab(el: HTMLElement) {
  const P = parts!.peeps;
  const o = { head: 'short2', skin: 'edb98a', clothing: '#8fa7df', accessories: '', facialHair: '', name: 'Presenter' };
  const name = h('input', { type: 'text', value: o.name });
  name.addEventListener('input', () => { o.name = name.value; });
  const go = h('button', { class: 'primary' }, 'Get this person');
  const status = h('p', { class: 'hint' }, 'Open Peeps by Pablo Stanley (CC0: free for any use), downloaded once with every facial expression (about 30 small files).');
  go.onclick = async () => {
    go.disabled = true; status.textContent = 'Downloading the faces…';
    try {
      const r = await postJSON<{ ok: boolean; id?: string; spec?: CharacterSpec; error?: string }>('/api/characters/peeps', { ...o, clothing: o.clothing.replace('#', '') });
      if (!r.ok) throw new Error(r.error ?? 'failed');
      draftId = r.id!; toast(`"${o.name}" is in your library`, 'ok'); redraw('panel');
    } catch (e) { status.textContent = `Couldn’t download: ${(e as Error).message}`; go.disabled = false; }
  };
  el.append(h('div', { class: 'creator-ctl wide' },
    h('label', { class: 'c-field' }, h('span', null, 'Name'), name),
    sel('Hair', P.head, o.head, (v) => { o.head = v; }),
    sel('Skin', P.skin, o.skin, (v) => { o.skin = v; }, (v) => ({ ffdbb4: 'Light', edb98a: 'Light-medium', d08b5b: 'Medium', ae5d29: 'Medium-dark', '694d3d': 'Dark' } as Record<string, string>)[v] ?? v),
    color('Clothes', o.clothing, (v) => { o.clothing = v; }),
    sel('Glasses', P.accessories, o.accessories, (v) => { o.accessories = v; }),
    sel('Facial hair', P.facialHair, o.facialHair, (v) => { o.facialHair = v; })), status, go);
}

function upload(label: string, url: (f: File) => string, done: (r: Record<string, unknown>) => void) {
  const input = h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.svg' });
  const status = h('p', { class: 'hint' });
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    status.textContent = 'Working on it…';
    const r = await fetch(url(f), { method: 'POST', body: f }).then((x) => x.json()).catch((e) => ({ ok: false, error: String(e) }));
    if (r.ok) { status.textContent = ''; done(r); } else status.textContent = r.error ?? 'Failed';
  });
  return h('div', { class: 'upload-box' }, h('label', { class: 'c-field' }, h('span', null, label), input), status);
}

function pictureTab(el: HTMLElement) {
  el.append(h('p', { class: 'hint' }, 'Bring your own mascot (PNG with transparency, or SVG works best; a flat background is removed). It sways, squashes, tilts its head at the neck line and can get a drawn face that talks and blinks.'),
    upload('Picture', (f) => `/api/characters/import?name=${encodeURIComponent(f.name.replace(/\.[a-z0-9]+$/i, ''))}&file=${encodeURIComponent(f.name)}`, (r) => { draft = r.spec as CharacterSpec; draftId = String(r.id); redraw('panel'); }));
  if (draft?.kind !== 'image') return;
  const d = draft;
  const view = h('div', { class: 'creator-view' }, preview(d, 230, true));
  const refresh = () => { view.innerHTML = ''; view.appendChild(preview(d, 230, true)); };
  const slider = (label: string, v: number, min: number, max: number, on: (x: number) => void) => {
    const i = h('input', { type: 'range', min, max, step: 0.01, value: String(v) });
    i.addEventListener('input', () => { on(Number(i.value)); refresh(); });
    return h('label', { class: 'c-field' }, h('span', null, label), i);
  };
  const faceOn = h('input', { type: 'checkbox', checked: !!d.face });
  faceOn.addEventListener('change', () => { d.face = faceOn.checked ? { x: 0.5, y: 0.3, w: 0.5, cover: '' } : undefined; redraw('panel'); });
  el.append(h('div', { class: 'creator' }, view, h('div', { class: 'creator-ctl' },
    slider('Neck line', d.neck ?? 0.42, 0.15, 0.85, (x) => { d.neck = x; }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.arms, onchange: (ev: Event) => { d.arms = (ev.target as HTMLInputElement).checked; refresh(); } }), 'Drawn arms for gestures'),
    h('label', { class: 'check' }, faceOn, 'Draw a talking face on it'),
    d.face ? slider('Face across', d.face.x, 0, 1, (x) => { d.face!.x = x; }) : null,
    d.face ? slider('Face height', d.face.y, 0, 1, (x) => { d.face!.y = x; }) : null,
    d.face ? slider('Face size', d.face.w, 0.1, 1, (x) => { d.face!.w = x; }) : null,
    d.face ? color('Cover the old face with', d.face.cover || '#ffffff', (v) => { d.face!.cover = v; refresh(); }) : null)),
    h('button', { class: 'primary', onclick: () => void saveDraft(d) }, 'Save changes'));
}

function referenceTab(el: HTMLElement) {
  let brain = 'claude';
  el.append(h('p', { class: 'hint' }, 'Show a picture of a mascot, logo or character you like. Claude looks at it and designs a matching character from the creator’s parts (no image AI). Without Claude, the colours are taken from the picture.'),
    h('div', { class: 'row2' }, sel('Who designs it', ['claude', 'noai'], brain, (v) => { brain = v; }, (v) => v === 'claude' ? 'Claude (looks at the picture)' : 'Colours only (offline)')),
    upload('Reference picture', (f) => `/api/characters/reference?brain=${brain}&name=${encodeURIComponent(f.name)}&file=${encodeURIComponent(f.name)}`, (r) => { draft = r.spec as CharacterSpec; draftId = ''; tab = 'design'; toast('Designed: adjust it, then save', 'ok'); redraw('panel'); }),
    h('p', { class: 'hint' }, 'Want the picture itself as the character? Use “Your picture”.'));
}
