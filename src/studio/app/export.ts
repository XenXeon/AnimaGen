// Export dialog: quality, resolution, frame rate, progress, and past renders.
import { S } from './state.js';
import { h, icon, modal, fmtAgo, toast } from './ui.js';
import { getJSON, postJSON } from './api.js';

interface Render { name: string; size: number; mtime: number; url: string }

export function exportDialog() {
  void modal('Export video', (close) => {
    const fmt = S.prep.format;
    const portrait = fmt.h > fmt.w;
    let quality: 'draft' | 'final' = 'final', res = '1080p', fps = S.prep.fps >= 60 ? 60 : 60;
    const seg = <T extends string | number>(opts: [T, string, string?][], cur: T, on: (v: T) => void) => {
      const w = h('div', { class: 'seg-tiles small' });
      for (const [v, label, sub] of opts) {
        const b = h('button', { class: `seg-tile${v === cur ? ' on' : ''}`, onclick: () => { w.querySelectorAll('.seg-tile').forEach((x) => x.classList.toggle('on', x === b)); on(v); } }, h('b', null, label), sub ? h('span', { class: 'muted tiny' }, sub) : null);
        w.appendChild(b);
      }
      return w;
    };
    const audio = h('input', { type: 'checkbox', checked: (S.project.audio?.tracks ?? []).length > 0 });
    const progress = h('div', { class: 'progress', style: 'display:none' }, h('div', { class: 'bar' }), h('span', { class: 'small' }));
    const result = h('div', { class: 'result' });
    const startBtn = h('button', { class: 'primary', onclick: () => void start(false) }, icon('export', 16), 'Export');
    const list = h('div', { class: 'render-list' });
    const loadList = async () => {
      const rs = await getJSON<Render[]>(`${S.client.base()}/renders`);
      list.innerHTML = '';
      if (!rs.length) { list.appendChild(h('p', { class: 'hint' }, 'No exports yet.')); return; }
      for (const r of rs.slice(0, 8)) list.appendChild(h('div', { class: 'render-row' },
        h('button', { class: 'link', onclick: () => play(r.url, r.name) }, icon('film', 14), r.name),
        h('span', { class: 'muted tiny' }, `${(r.size / 1e6).toFixed(1)} MB · ${fmtAgo(new Date(r.mtime).toISOString())}`),
        h('button', { class: 'icon-btn', title: 'Show in folder', onclick: () => void postJSON(`${S.client.base()}/reveal`, { file: r.name }) }, icon('folder', 14))));
    };
    const play = (url: string, name: string) => {
      result.innerHTML = '';
      result.append(h('video', { class: 'player', src: url, controls: true, autoplay: true }), h('div', { class: 'row2' }, h('span', { class: 'muted small' }, name), h('button', { class: 'mini', onclick: () => void postJSON(`${S.client.base()}/reveal`, { file: name }) }, icon('folder', 12), 'Show in folder')));
    };
    let jobId = '';
    const onJob = (e: Event) => {
      const j = (e as CustomEvent).detail as { id: string; status: string; done: number; total: number; message: string; result?: { url: string; name: string } };
      if (j.id !== jobId) return;
      const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
      (progress.querySelector('.bar') as HTMLElement).style.width = `${j.status === 'done' ? 100 : pct}%`;
      (progress.querySelector('span') as HTMLElement).textContent = j.status === 'running' ? `${j.message} ${j.total ? `${j.done}/${j.total} frames` : ''}` : j.message;
      if (j.status !== 'running') { startBtn.disabled = false; progress.classList.toggle('err', j.status === 'error'); if (j.result) play(j.result.url, j.result.name); void loadList(); }
    };
    document.addEventListener('ag-job', onJob);
    const start = async (force: boolean) => {
      startBtn.disabled = true;
      result.innerHTML = '';
      const r = await postJSON<{ ok: boolean; job?: { id: string; message: string }; blocked?: { message: string; frame?: number }[] }>(`${S.client.base()}/render`, { quality, res, fps, audio: audio.checked, force });
      if (r.blocked) {
        startBtn.disabled = false;
        result.append(h('div', { class: 'blocked' }, h('b', null, `${r.blocked.length} problem${r.blocked.length > 1 ? 's' : ''} found`), h('ul', null, r.blocked.slice(0, 6).map((f) => h('li', null, f.message))),
          h('div', { class: 'row2' }, h('button', { onclick: () => close(null) }, 'Fix them first'), h('button', { class: 'danger', onclick: () => void start(true) }, 'Export anyway'))));
        return;
      }
      if (r.job) { jobId = r.job.id; progress.style.display = ''; progress.classList.remove('err'); (progress.querySelector('span') as HTMLElement).textContent = r.job.message; (progress.querySelector('.bar') as HTMLElement).style.width = '0%'; toast('Export started: you can keep editing', 'info'); }
    };
    void loadList();
    const sizes: [string, string, string][] = [['720p', '720p', portrait ? '720×1280' : '1280×720'], ['1080p', '1080p', portrait ? '1080×1920' : '1920×1080'], ['1440p', '1440p', portrait ? '1440×2560' : '2560×1440'], ['4k', '4K', portrait ? '2160×3840' : '3840×2160']];
    const box = h('div', { class: 'form export' },
      h('div', { class: 'field' }, h('span', null, 'Quality'), seg<'draft' | 'final'>([['draft', 'Quick preview', 'fast, no motion blur'], ['final', 'Final', 'motion blur, best quality']], quality, (v) => { quality = v; })),
      h('div', { class: 'field' }, h('span', null, 'Resolution'), seg(sizes, res, (v) => { res = v; })),
      h('div', { class: 'field' }, h('span', null, 'Frame rate'), seg<number>([[30, '30 fps', 'standard'], [60, '60 fps', 'buttery smooth']], fps, (v) => { fps = v; })),
      h('label', { class: 'check' }, audio, 'Include sound'),
      h('div', { class: 'modal-actions' }, h('span', { class: 'muted small grow' }, 'Saved in the project’s renders folder.'), startBtn),
      progress, result,
      h('h4', { class: 'p-sub' }, 'Previous exports'), list);
    const obs = new MutationObserver(() => { if (!box.isConnected) { document.removeEventListener('ag-job', onJob); obs.disconnect(); } });
    queueMicrotask(() => obs.observe(document.body, { childList: true }));
    return box;
  }, { wide: true });
}
