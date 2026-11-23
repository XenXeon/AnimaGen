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
    let kind: 'video' | 'prores' | 'webm' = 'video';
    let platform = portrait ? 'shorts' : 'youtube';
    const hasWords = (S.project.cues?.words ?? []).length > 0;
    const subs = h('input', { type: 'checkbox', checked: hasWords, disabled: !hasWords });
    const seg = <T extends string | number>(opts: [T, string, string?][], cur: T, on: (v: T) => void) => {
      const w = h('div', { class: 'seg-tiles small' });
      for (const [v, label, sub] of opts) {
        const b = h('button', { class: `seg-tile${v === cur ? ' on' : ''}`, onclick: () => { w.querySelectorAll('.seg-tile').forEach((x) => x.classList.toggle('on', x === b)); on(v); } }, h('b', null, label), sub ? h('span', { class: 'muted tiny' }, sub) : null);
        w.appendChild(b);
      }
      return w;
    };
    const audio = h('input', { type: 'checkbox', checked: (S.project.audio?.tracks ?? []).length > 0 });
    let jobId = '';
    const stopBtn = h('button', { class: 'mini', title: 'Stop this export', onclick: () => { stopBtn.disabled = true; void postJSON(`${S.client.base()}/stop-job`, { job: jobId }); } }, 'Stop');
    const progress = h('div', { class: 'progress', style: 'display:none' }, h('div', { class: 'bar' }), h('span', { class: 'small' }), stopBtn);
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
    const onJob = (e: Event) => {
      const j = (e as CustomEvent).detail as { id: string; status: string; done: number; total: number; message: string; result?: { url: string; name: string; subtitles?: string; check?: CheckResult } };
      if (j.id !== jobId) return;
      const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
      (progress.querySelector('.bar') as HTMLElement).style.width = `${j.status === 'done' ? 100 : pct}%`;
      (progress.querySelector('span') as HTMLElement).textContent = j.status === 'running' ? `${j.message} ${j.total ? `${j.done}/${j.total} frames` : ''}` : j.message;
      stopBtn.style.display = j.status === 'running' ? '' : 'none';
      if (j.status !== 'running') { startBtn.disabled = false; progress.classList.toggle('err', j.status === 'error'); if (j.result) { play(j.result.url, j.result.name); if (j.result.check) result.appendChild(checkView(j.result.check)); if (j.result.subtitles) result.appendChild(h('p', { class: 'hint' }, icon('cc', 13), ` Caption file saved beside it: ${j.result.subtitles}`)); } void loadList(); }
    };
    document.addEventListener('ag-job', onJob);
    const start = async (force: boolean) => {
      startBtn.disabled = true;
      result.innerHTML = '';
      const r = await postJSON<{ ok: boolean; job?: { id: string; message: string }; blocked?: { message: string; frame?: number }[] }>(`${S.client.base()}/render`, { quality, res, fps, audio: audio.checked, force, alpha: kind === 'video' ? undefined : kind, platform, subtitles: subs.checked });
      if (r.blocked) {
        startBtn.disabled = false;
        result.append(h('div', { class: 'blocked' }, h('b', null, `${r.blocked.length} problem${r.blocked.length > 1 ? 's' : ''} found`), h('ul', null, r.blocked.slice(0, 6).map((f) => h('li', null, f.message))),
          h('div', { class: 'row2' }, h('button', { onclick: () => close(null) }, 'Fix them first'), h('button', { class: 'danger', onclick: () => void start(true) }, 'Export anyway'))));
        return;
      }
      if (r.job) { jobId = r.job.id; stopBtn.disabled = false; stopBtn.style.display = ''; progress.style.display = ''; progress.classList.remove('err'); (progress.querySelector('span') as HTMLElement).textContent = r.job.message; (progress.querySelector('.bar') as HTMLElement).style.width = '0%'; toast('Export started: you can keep editing', 'info'); }
    };
    void loadList();
    const sizes: [string, string, string][] = [['720p', '720p', portrait ? '720×1280' : '1280×720'], ['1080p', '1080p', portrait ? '1080×1920' : '1920×1080'], ['1440p', '1440p', portrait ? '1440×2560' : '2560×1440'], ['4k', '4K', portrait ? '2160×3840' : '3840×2160']];
    const box = h('div', { class: 'form export' },
      h('div', { class: 'field' }, h('span', null, 'Quality'), seg<'draft' | 'final'>([['draft', 'Quick preview', 'fast, no motion blur'], ['final', 'Final', 'motion blur, best quality']], quality, (v) => { quality = v; })),
      h('div', { class: 'field' }, h('span', null, 'Resolution'), seg(sizes, res, (v) => { res = v; })),
      h('div', { class: 'field' }, h('span', null, 'Frame rate'), seg<number>([[30, '30 fps', 'standard'], [60, '60 fps', 'buttery smooth']], fps, (v) => { fps = v; })),
      h('div', { class: 'field' }, h('span', null, 'Kind'), seg<'video' | 'prores' | 'webm'>([['video', 'Video (MP4)', 'to watch or upload'], ['prores', 'Transparent overlay (MOV)', 'ProRes 4444 for Premiere, Resolve, CapCut'], ['webm', 'Transparent overlay (WebM)', 'small, for the web']], kind, (v) => { kind = v; })),
      h('div', { class: 'field' }, h('span', null, 'Made for'), seg<string>([['youtube', 'YouTube', '-14 LUFS'], ['shorts', 'Shorts', '9:16, up to 3 min'], ['tiktok', 'TikTok', '9:16'], ['reels', 'Reels', '9:16'], ['podcast', 'Podcast', '-16 LUFS']], platform, (v) => { platform = v; })),
      h('p', { class: 'hint' }, 'Final exports are levelled to the platform’s loudness and checked afterwards for peaks, sound drop-outs, frozen or black stretches and flashing.'),
      h('label', { class: 'check' }, audio, 'Include sound'),
      h('label', { class: 'check', title: hasWords ? 'A .srt file timed to the voice, to upload with the video' : 'Needs a voiceover' }, subs, 'Caption file (.srt)'),
      h('div', { class: 'modal-actions' }, h('span', { class: 'muted small grow' }, 'Saved in the project’s renders folder.'), startBtn),
      progress, result,
      h('h4', { class: 'p-sub' }, 'Upload kit'),
      publishRow(),
      h('h4', { class: 'p-sub' }, 'Other shapes'),
      shapesRow(),
      h('h4', { class: 'p-sub' }, 'Previous exports'), list);
    const obs = new MutationObserver(() => { if (!box.isConnected) { document.removeEventListener('ag-job', onJob); obs.disconnect(); } });
    queueMicrotask(() => obs.observe(document.body, { childList: true }));
    return box;
  }, { wide: true });
}

interface CheckResult { platform?: string; loudness?: { integrated: number; truePeak: number }; findings: { code: string; severity: string; message: string; fix?: string; at?: [number, number] }[] }
/** What the post-export check found, in plain words. */
function checkView(c: CheckResult): HTMLElement {
  const bad = c.findings.filter((f) => f.severity !== 'info');
  return h('div', { class: `check-result${bad.some((f) => f.severity === 'error') ? ' err' : bad.length ? ' warn' : ' ok'}` },
    h('b', null, bad.length ? `${bad.length} thing${bad.length > 1 ? 's' : ''} to look at for ${c.platform ?? 'upload'}` : `Ready for ${c.platform ?? 'upload'}`),
    c.loudness && isFinite(c.loudness.integrated) ? h('span', { class: 'muted small' }, ` · loudness ${c.loudness.integrated.toFixed(1)} LUFS, peak ${c.loudness.truePeak.toFixed(1)} dBTP`) : null,
    h('ul', null, c.findings.filter((f) => f.code !== 'ok').map((f) => h('li', { class: f.severity }, f.at ? `${f.at[0].toFixed(1)}–${f.at[1].toFixed(1)} s: ` : '', f.message, f.fix ? h('span', { class: 'muted' }, ` ${f.fix}`) : null))));
}

/** Make the same video in another shape (a new project; generated videos are re-laid-out, not cropped). */
function shapesRow(): HTMLElement {
  const fmt = S.prep.format;
  const cur = fmt.w > fmt.h ? '16x9' : fmt.w < fmt.h ? '9x16' : '1x1';
  const note = h('span', { class: 'muted small' });
  let job = '';
  const onJob = (e: Event) => {
    const j = (e as CustomEvent).detail as { id: string; status: string; message: string; result?: { project?: string } };
    if (j.id !== job) return;
    note.textContent = j.message;
    if (j.status === 'done' && j.result?.project) note.append(' ', h('a', { href: `#/p/${encodeURIComponent(j.result.project)}` }, 'Open it'));
    if (j.status !== 'running') document.removeEventListener('ag-job', onJob);
  };
  const btn = (a: string, label: string) => a === cur ? null : h('button', { onclick: async () => {
    const r = await postJSON<{ job?: { id: string; message: string } }>(`${S.client.base()}/reflow`, { aspect: a });
    if (r.job) { job = r.job.id; note.textContent = r.job.message; document.addEventListener('ag-job', onJob); }
  } }, label);
  return h('div', { class: 'shapes' }, h('div', { class: 'row2' }, btn('16x9', 'Landscape 16:9'), btn('9x16', 'Vertical 9:16'), btn('1x1', 'Square 1:1')),
    h('p', { class: 'hint' }, 'Makes a copy in the new shape with the same voice and captions. Videos made from an idea are laid out again for the new frame.'), note);
}

/** One click: a folder per platform with the video in the right shape, captions, thumbnail and upload text. */
function publishRow() {
  const all: [string, string][] = [['youtube', 'YouTube'], ['shorts', 'Shorts'], ['tiktok', 'TikTok'], ['reels', 'Reels'], ['square', 'Square']];
  const chosen = new Set(['youtube']);
  const note = h('p', { class: 'hint' }, 'Makes renders/publish/<platform>/ with the video (vertical platforms get a re-laid-out vertical version), captions, a thumbnail and upload.txt: title, description with chapters, credits and your channel links, and tags. Final quality.');
  const btn = h('button', { class: 'primary' }, 'Make the upload kit');
  let job = '';
  const onJob = (e: Event) => {
    const j = (e as CustomEvent).detail as { id: string; status: string; done: number; total: number; message: string };
    if (j.id !== job) return;
    note.textContent = j.status === 'running' ? `${j.message} ${j.total ? Math.round((j.done / j.total) * 100) + '%' : ''}` : j.message;
    if (j.status !== 'running') { btn.disabled = false; document.removeEventListener('ag-job', onJob); if (j.status === 'done') void postJSON(`${S.client.base()}/reveal`, { file: 'publish' }); }
  };
  btn.onclick = async () => {
    btn.disabled = true;
    const r = await postJSON<{ job?: { id: string; message: string } }>(`${S.client.base()}/publish`, { platforms: [...chosen] });
    if (r.job) { job = r.job.id; note.textContent = r.job.message; document.addEventListener('ag-job', onJob); } else btn.disabled = false;
  };
  return h('div', null, h('div', { class: 'chips' }, all.map(([k, l]) => h('button', { class: `chip${chosen.has(k) ? ' on' : ''}`, onclick: (ev: Event) => { if (chosen.has(k)) chosen.delete(k); else chosen.add(k); (ev.currentTarget as HTMLElement).classList.toggle('on'); } }, l))), note, btn);
}
