// Home: all videos, new video, how-it-works.
import { h, icon, modal, toast, fmtAgo, whoName, confirmBox, fmtTime } from './ui.js';
import { getJSON, postJSON } from './api.js';
import { KIT_NAMES } from './names.js';
import { generatorPanel } from './generate.js';

interface Card { gen?: string; idea?: string; id: string; title: string; w: number; h: number; fps: number; seconds: number; scenes: number; rev: number; updatedAt?: string; updatedBy?: string; openNotes: number; renders: { name: string; size: number; mtime: number }[]; style?: string; error?: string }

let events: EventSource | null = null;

export async function showHome(root: HTMLElement) {
  events?.close();
  root.innerHTML = '';
  const grid = h('div', { class: 'cards' });
  const page = h('div', { class: 'home' },
    h('header', { class: 'home-top' },
      h('div', { class: 'brand' }, icon('star', 22), h('span', null, 'AnimaGen'), h('em', null, 'Studio')),
      h('div', { class: 'grow' }),
      h('button', { class: 'ghost', onclick: () => howItWorks() }, icon('help'), 'How it works'),
      h('button', { class: 'primary', onclick: () => newVideo() }, icon('plus'), 'New video')),
    h('main', { class: 'home-main' },
      generatorPanel(),
      h('section', { class: 'starts' },
        h('h2', null, 'Or start from scratch'),
        h('div', { class: 'start-row' },
          startTile('Landscape', '16:9 · YouTube, presentations', 16, 9, () => newVideo({ aspect: '16x9' })),
          startTile('Vertical', '9:16 · Shorts, Reels, TikTok', 9, 16, () => newVideo({ aspect: '9x16' })),
          startTile('Square', '1:1 · feeds', 1, 1, () => newVideo({ aspect: '1x1' })),
          h('button', { class: 'start-tile script', onclick: () => newVideo({ start: 'script' }) },
            h('div', { class: 'tile-art' }, icon('text', 34)), h('b', null, 'From a script'), h('span', null, 'One scene per paragraph, words animate in')),
          h('button', { class: 'start-tile script', onclick: () => recreateDialog() },
            h('div', { class: 'tile-art' }, icon('film', 34)), h('b', null, 'Recreate a video'), h('span', null, 'Rebuild a motion-graphics clip as editable shapes, then restyle it')))),
      h('section', null, h('div', { class: 'sec-head' }, h('h2', null, 'Your videos')), grid)));
  root.appendChild(page);

  const refresh = async () => {
    const list = await getJSON<Card[]>('/api/projects');
    grid.innerHTML = '';
    if (!list.length) grid.appendChild(h('div', { class: 'empty' }, h('p', null, 'No videos yet.'), h('button', { class: 'primary', onclick: () => newVideo() }, 'Make your first video')));
    for (const c of list) grid.appendChild(card(c, refresh));
  };
  await refresh();
  events = new EventSource('/api/events');
  let t = 0;
  events.addEventListener('changed', () => { clearTimeout(t); t = window.setTimeout(refresh, 400); });
}

function startTile(title: string, sub: string, w: number, hh: number, on: () => void) {
  const s = 46 / Math.max(w, hh);
  return h('button', { class: 'start-tile', onclick: on },
    h('div', { class: 'tile-art' }, h('div', { class: 'frame-shape', style: `width:${w * s}px;height:${hh * s}px` })),
    h('b', null, title), h('span', null, sub));
}

function card(c: Card, refresh: () => void) {
  if (c.error) return h('div', { class: 'card broken' }, h('b', null, c.id), h('p', { class: 'muted' }, `Can't open: ${c.error}`));
  const pending = c.gen && c.gen !== 'built';
  const open = () => { location.hash = pending ? `#/plan/${encodeURIComponent(c.id)}` : `#/p/${encodeURIComponent(c.id)}`; };
  const portrait = c.h > c.w;
  const latest = c.renders[0];
  const img = h('img', { alt: '', loading: 'lazy', src: `/api/p/${encodeURIComponent(c.id)}/thumb.png?w=480&rev=${c.rev}` });
  const menu = h('div', { class: 'card-menu' },
    latest ? h('button', { title: 'Watch the latest render', onclick: (e: Event) => { e.stopPropagation(); watch(c, latest.name); } }, icon('film'), 'Watch') : null,
    h('button', { title: 'Make a copy', onclick: async (e: Event) => { e.stopPropagation(); const r = await postJSON<{ id: string }>(`/api/p/${encodeURIComponent(c.id)}/duplicate`, {}); toast('Copied'); void refresh(); void r; } }, icon('copy')),
    h('button', { title: 'Show in folder', onclick: (e: Event) => { e.stopPropagation(); void postJSON(`/api/p/${encodeURIComponent(c.id)}/reveal`, {}); } }, icon('folder')),
    h('button', { title: 'Move to trash', class: 'danger', onclick: async (e: Event) => {
      e.stopPropagation();
      if (!(await confirmBox('Move to trash?', `"${c.title}" moves to the projects/.trash folder. You can restore it from there.`, 'Move to trash', true))) return;
      try { await postJSON(`/api/p/${encodeURIComponent(c.id)}/trash`, {}); toast('Moved to trash'); void refresh(); } catch (err) { toast((err as Error).message, 'err'); }
    } }, icon('trash')));
  return h('div', { class: 'card', tabindex: 0, onclick: open, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') open(); } },
    h('div', { class: `thumb${portrait ? ' portrait' : ''}`, style: `aspect-ratio:${portrait ? '16/9' : `${c.w}/${c.h}`}` }, img,
      c.openNotes ? h('span', { class: 'badge warn', title: 'Open notes for Claude' }, icon('note', 13), String(c.openNotes)) : null,
      c.style ? h('span', { class: 'badge', title: 'Style' }, KIT_NAMES[c.style] ?? c.style) : null,
      pending ? h('span', { class: 'badge gen' }, c.gen === 'planning' ? 'Writing the plan…' : c.gen === 'building' ? 'Building…' : c.gen === 'error' ? 'Needs attention' : 'Plan ready: review it') : null),
    h('div', { class: 'card-body' },
      h('b', { class: 'card-title' }, c.title),
      h('span', { class: 'muted small' }, `${fmtTime(c.seconds, false)} · ${c.w > c.h ? 'Landscape' : c.w < c.h ? 'Vertical' : 'Square'} · ${c.scenes} scene${c.scenes === 1 ? '' : 's'}`),
      h('span', { class: 'muted small' }, `Edited ${fmtAgo(c.updatedAt)}${c.updatedBy ? ` by ${whoName(c.updatedBy)}` : ''}`)),
    menu);
}

function watch(c: Card, name: string) {
  void modal(c.title, () => h('div', null,
    h('video', { class: 'player', src: `/api/p/${encodeURIComponent(c.id)}/files/renders/${encodeURIComponent(name)}`, controls: true, autoplay: true }),
    h('p', { class: 'muted small' }, name)), { wide: true });
}

export async function newVideo(pre: { aspect?: string; start?: string } = {}) {
  const r = await modal<{ id: string }>('New video', (close) => {
    let aspect = pre.aspect ?? '16x9';
    let start = pre.start ?? 'blank';
    const title = h('input', { type: 'text', placeholder: 'e.g. How vaccines work', value: '' });
    const fps = h('select', null, h('option', { value: '30' }, '30 fps (standard)'), h('option', { value: '60' }, '60 fps (extra smooth)'));
    const script = h('textarea', { rows: 7, placeholder: 'Paste your script. Each paragraph becomes a scene.\n\nYou can add a voice for it later in Sound.' });
    const scriptWrap = h('label', { class: 'field', style: start === 'script' ? '' : 'display:none' }, h('span', null, 'Script'), script);
    const shapes = h('div', { class: 'seg-tiles' });
    const shape = (id: string, label: string, w: number, hh: number) => {
      const b = h('button', { class: `seg-tile${aspect === id ? ' on' : ''}`, onclick: () => { aspect = id; shapes.querySelectorAll('.seg-tile').forEach((x) => x.classList.toggle('on', x === b)); } },
        h('div', { class: 'frame-shape', style: `width:${w}px;height:${hh}px` }), h('span', null, label));
      return b;
    };
    shapes.append(shape('16x9', 'Landscape', 48, 27), shape('9x16', 'Vertical', 20, 36), shape('1x1', 'Square', 30, 30));
    const starts = h('div', { class: 'seg' });
    const startBtn = (id: string, label: string) => {
      const b = h('button', { class: start === id ? 'on' : '', onclick: () => { start = id; starts.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); scriptWrap.style.display = id === 'script' ? '' : 'none'; } }, label);
      return b;
    };
    starts.append(startBtn('blank', 'Blank'), startBtn('script', 'From a script'));
    const go = async () => {
      try {
        const j = await postJSON<{ id: string }>('/api/projects', { title: title.value, aspect, fps: Number(fps.value), start, script: script.value });
        close(j);
      } catch (e) { toast((e as Error).message, 'err'); }
    };
    return h('div', { class: 'form' },
      h('label', { class: 'field' }, h('span', null, 'Name'), title),
      h('div', { class: 'field' }, h('span', null, 'Shape'), shapes),
      h('div', { class: 'field' }, h('span', null, 'Start with'), starts),
      scriptWrap,
      h('label', { class: 'field' }, h('span', null, 'Frame rate'), fps),
      h('div', { class: 'modal-actions' }, h('button', { onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary', onclick: go }, 'Create video')));
  });
  if (r) location.hash = `#/p/${encodeURIComponent(r.id)}`;
}

export function howItWorks() {
  void modal('How AnimaGen works', () => h('div', { class: 'explain' },
    h('div', { class: 'explain-grid' },
      h('div', null, h('h3', null, icon('add'), 'You edit here'),
        h('p', null, 'Click anything in the frame to change it. Add text and shapes, pick animations from the library, drag bars on the timeline to change timing. Every change is saved instantly, and Ctrl+Z undoes it.')),
      h('div', null, h('h3', null, icon('claude'), 'Claude edits from Claude Code'),
        h('p', null, 'Ask Claude in Claude Code, e.g. "make a 30-second explainer about black holes" or "in demo-intro, make the cards snappier". Claude changes the same project file. This page updates live, and you can see who changed what.')),
      h('div', null, h('h3', null, icon('note'), 'Notes for Claude'),
        h('p', null, 'Leave a note pinned to a moment ("this zoom feels slow"). Notes are a to-do list: nothing changes until you ask Claude to "address my notes". Claude marks each one done and says what it changed.')),
      h('div', null, h('h3', null, icon('lock'), 'Checkpoints (optional)'),
        h('p', null, 'When Claude directs a whole video it pauses at checkpoints (brief, story, look, storyboard, timing, animation) for your OK. Approving locks that part so it isn\'t changed by accident. You never need checkpoints for your own edits.'))),
    h('p', { class: 'muted small' }, 'Everything runs on your computer: no account, no API key, no upload.')), { wide: true });
}

/** Phase 6: a reference clip rebuilt as an editable, restylable project. */
export function recreateDialog() {
  void modal('Recreate a video', (close) => {
    const file = h('input', { type: 'file', accept: 'video/*,.gif' }) as HTMLInputElement;
    const rights = h('input', { type: 'checkbox' }) as HTMLInputElement;
    const keep = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
    const status = h('div', { class: 'progress', style: 'display:none' }, h('div', { class: 'bar' }), h('span', { class: 'small' }));
    const go = h('button', { class: 'primary', disabled: true }, icon('film', 16), 'Recreate') as HTMLButtonElement;
    const sync = () => { go.disabled = !file.files?.length || !rights.checked; };
    file.addEventListener('change', sync);
    rights.addEventListener('change', sync);
    let src: EventSource | null = null;
    go.onclick = async () => {
      const f = file.files?.[0];
      if (!f) return;
      go.disabled = true;
      status.style.display = '';
      const label = status.querySelector('span') as HTMLElement, bar = status.querySelector('.bar') as HTMLElement;
      label.textContent = `Uploading ${f.name}…`; bar.style.width = '5%';
      const r = await fetch(`/api/reverse?name=${encodeURIComponent(f.name)}&keepAudio=${keep.checked ? 1 : 0}`, { method: 'POST', body: f }).then((x) => x.json()).catch((e) => ({ error: String(e) }));
      if (!r.job) { label.textContent = r.error ?? 'Could not start'; status.classList.add('err'); go.disabled = false; return; }
      label.textContent = r.job.message; bar.style.width = '30%';
      src = new EventSource('/api/events');
      src.addEventListener('job', (e) => {
        const j = JSON.parse((e as MessageEvent).data) as { id: string; status: string; message: string; result?: { project?: string } };
        if (j.id !== r.job.id) return;
        label.textContent = j.message;
        if (j.status === 'done') { bar.style.width = '100%'; src?.close(); toast('Recreated: opening it', 'ok'); close(null); location.hash = `#/p/${encodeURIComponent(j.result?.project ?? r.project)}`; }
        if (j.status === 'error') { status.classList.add('err'); src?.close(); go.disabled = false; }
      });
    };
    return h('div', { class: 'form' },
      h('p', null, 'AnimaGen measures the clip: where the shots cut, its colours and background, every flat shape and how it moves. It then rebuilds it as editable layers with keyframes. After that you can restyle it (pixel, riso, ink…), recolour it, retime it, or replace the shapes.'),
      h('div', { class: 'field' }, h('span', null, 'Video'), file),
      h('label', { class: 'check' }, rights, 'I made this video or have the rights to use it'),
      h('label', { class: 'check' }, keep, 'Keep its sound (for timing and beats)'),
      h('p', { class: 'hint' }, 'Best for flat motion graphics: solid shapes, simple backgrounds, titles. Text comes back as placeholder blocks for you to type. Photos and footage do not convert. Everything runs on this computer; nothing is uploaded anywhere.'),
      h('div', { class: 'modal-actions' }, h('span', { class: 'grow' }), go),
      status);
  });
}
