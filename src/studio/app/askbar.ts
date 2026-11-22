// The editor's ask bar: describe a change, pick what it applies to and which
// model does it, and it's applied live (Ctrl+Z undoes it like any edit).
import { S, sceneAtTime } from './state.js';
import { h, icon, toast } from './ui.js';

const MODELS: [string, string, string][] = [
  ['sonnet', 'Claude Sonnet', 'Balanced: good edits in ~10-20 s'],
  ['opus', 'Claude Opus', 'Best for big or creative changes; slower'],
  ['haiku', 'Claude Haiku', 'Fastest, for simple tweaks'],
  ['local', 'Built-in AI', 'Offline; changes scene plans only; slower'],
];
const KEY = 'animagen.askModel';
const EXAMPLES = ['make the headline bigger', 'turn this scene into a bar chart', 'add more going on in this scene', 'make the title slide in from the left', 'use a pain-scale gauge here', 'make it calmer and slower'];

let busyJob = '';

export function askBar(): HTMLElement {
  const input = h('textarea', { rows: 1, class: 'ask-input', placeholder: `Ask AI to change something… e.g. "${EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]}"` });
  const scope = h('select', { class: 'mini', title: 'What the change applies to' },
    h('option', { value: 'auto' }, 'Auto'), h('option', { value: 'element' }, 'Selected element'), h('option', { value: 'scene' }, 'This scene'), h('option', { value: 'video' }, 'Whole video'));
  const model = h('select', { class: 'mini', title: 'Which model makes the edit' }, MODELS.map(([v, l, t]) => h('option', { value: v, title: t }, l)));
  try { const m = localStorage.getItem(KEY); if (m) model.value = m; } catch { /* ignore */ }
  model.addEventListener('change', () => { try { localStorage.setItem(KEY, model.value); } catch { /* ignore */ } });
  const status = h('div', { class: 'ask-status' });
  const send = h('button', { class: 'primary', title: 'Apply (Enter)' }, icon('sparkle', 15), 'Apply');
  const go = async () => {
    const prompt = input.value.trim();
    if (!prompt || busyJob) return;
    const ps = sceneAtTime(Math.floor(S.time));
    const sc = scope.value === 'auto' ? (S.sel ? 'element' : 'scene') : scope.value;
    if (sc === 'element' && !S.sel) { toast('Select something in the frame first (or choose "This scene")', 'err'); return; }
    send.disabled = true;
    const r = await S.client.post<{ ok: boolean; job: { id: string; message: string } }>('ai-edit', { prompt, model: model.value, scope: sc, sceneId: S.sel?.sceneId ?? ps.scene.id, layerId: S.sel?.layerId, frame: Math.round(S.time) });
    if (!r?.job) { send.disabled = false; return; }
    busyJob = r.job.id;
    status.innerHTML = '';
    status.append(h('span', { class: 'spinner' }), h('span', null, r.job.message));
    status.className = 'ask-status busy';
  };
  send.addEventListener('click', () => void go());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void go(); }
    e.stopPropagation(); // typing never triggers editor shortcuts
  });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(110, input.scrollHeight)}px`; });
  document.addEventListener('ag-job', (e) => {
    const j = (e as CustomEvent).detail as { id: string; kind: string; status: string; message: string };
    if (j.kind !== 'ai-edit' || j.id !== busyJob) return;
    status.innerHTML = '';
    if (j.status === 'running') { status.append(h('span', { class: 'spinner' }), h('span', null, j.message)); return; }
    busyJob = '';
    send.disabled = false;
    if (j.status === 'done') {
      status.className = 'ask-status ok';
      status.append(icon('check', 14), h('span', null, j.message), h('button', { class: 'mini', onclick: async (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; if (await S.client.post('undo', {})) { toast('Undone', 'ok', 1200); status.innerHTML = ''; status.className = 'ask-status'; } } }, 'Undo'));
      input.value = '';
      input.style.height = 'auto';
    } else {
      status.className = 'ask-status err';
      status.append(icon('help', 14), h('span', null, j.message));
    }
  });
  return h('div', { class: 'askbar' }, h('div', { class: 'ask-row' }, icon('sparkle', 18), input, scope, model, send), status);
}
