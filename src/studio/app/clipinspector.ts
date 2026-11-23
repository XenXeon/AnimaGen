// Inspector for a sound clip selected on the timeline: where it plays, how loud, fades,
// looping, ducking under the voice, which lane, and where it came from.
import type { AudioClip } from '../../schema/types.js';
import { S, edit, redraw } from './state.js';
import { h, icon, fmtTime, toast } from './ui.js';
import { field, numberCtl, selectCtl } from './inspector.js';
import { lanesOf, laneOf } from '../../core/audiomix.js';
import { audition, clipLength } from './audio.js';
import { seek } from './editor.js';

export function clipInspector(el: HTMLElement, c: AudioClip) {
  const fps = S.prep.fps;
  const base = `/audio/tracks/${c.id}`;
  const set = (k: keyof AudioClip, key?: string) => (v: unknown) => edit(() => [v === null || v === undefined || v === false || v === '' ? { op: 'remove', path: `${base}/${k}` } : { op: 'add', path: `${base}/${k}`, value: v }], {
    key: key ?? `clip-${c.id}-${k}`, local: () => { if (v === null || v === undefined || v === false || v === '') delete (c as unknown as Record<string, unknown>)[k]; else (c as unknown as Record<string, unknown>)[k] = v; }, parts: ['timeline'],
  });
  const name = h('input', { type: 'text', class: 'name-input', value: c.name ?? '', placeholder: c.path.split('/').pop() }) as HTMLInputElement;
  name.addEventListener('change', () => set('name')(name.value || null));
  const lanes = lanesOf(S.project);
  const laneSel = selectCtl([...lanes.map((l) => ({ value: l.id, label: l.name ?? l.id })), { value: '__new', label: 'New lane…' }], laneOf(c), (v) => {
    let id = v;
    if (v === '__new') { id = (prompt('Name the new lane (e.g. Ambience, Foley):') ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'); if (!id) { redraw('inspector'); return; } }
    set('lane', 'lane')(id);
    redraw('timeline', 'inspector');
  });
  const start = numberCtl(+((c.startFrame ?? 0) / fps).toFixed(2), { min: 0, max: S.prep.total / fps, step: 0.05, unit: 's' }, (v) => set('startFrame')(Math.round((v ?? 0) * fps)));
  const gain = numberCtl(c.gainDb ?? 0, { min: -40, max: 12, step: 0.5, def: 0, unit: 'dB' }, (v) => set('gainDb')(v ?? 0));
  const fin = numberCtl(c.fadeIn ?? 0, { min: 0, max: 10, step: 0.1, def: 0, unit: 's' }, (v) => set('fadeIn')(v || null));
  const fout = numberCtl(c.fadeOut ?? 0, { min: 0, max: 10, step: 0.1, def: 0, unit: 's' }, (v) => set('fadeOut')(v || null));
  const trim = numberCtl(c.trimStart ?? 0, { min: 0, max: 3600, step: 0.05, def: 0, unit: 's' }, (v) => set('trimStart')(v || null));
  const lenCtl = numberCtl(c.durationFrames ? +(c.durationFrames / fps).toFixed(2) : undefined, { min: 0.05, max: 3600, step: 0.1, unit: 's' }, (v) => set('durationFrames')(v ? Math.round(v * fps) : null));
  const check = (k: 'loop' | 'duck' | 'muted', label: string, help: string) => {
    const box = h('input', { type: 'checkbox', checked: !!c[k] }) as HTMLInputElement;
    box.addEventListener('change', () => { set(k, `clip-${c.id}-${k}`)(box.checked); });
    return h('label', { class: 'check', title: help }, box, label);
  };
  const lenNote = h('span', { class: 'muted small' });
  void clipLength(c).then((s) => { lenNote.textContent = s ? `Plays for ${fmtTime(s)}${c.loop ? ' (looping)' : ''}` : ''; });
  el.append(...[
    h('div', { class: 'i-head' }, h('span', { class: 'chip' }, icon('sound', 13), 'Sound'), name),
    h('section', { class: 'i-sec' }, h('h4', null, 'Where it plays'),
      field('Lane', laneSel), field('Starts at', start, 'Seconds from the start of the video'),
      field('Length', lenCtl, 'Leave empty to play the whole file'), lenNote,
      field('Skip the first', trim, 'Start this many seconds into the file')),
    h('section', { class: 'i-sec' }, h('h4', null, 'Level'),
      field('Volume', gain, '0 dB is the file as it is. Music usually sits 10-20 dB under the voice'),
      field('Fade in', fin), field('Fade out', fout),
      check('duck', 'Dip under the voice', 'Gets about 11 dB quieter while words are spoken, then comes back'),
      check('loop', 'Loop to fill the length', 'Repeats the file; set a Length'),
      check('muted', 'Muted', 'Keep it on the timeline but silent')),
    c.source?.credit || c.source?.license ? h('section', { class: 'i-sec' }, h('h4', null, 'Source'), h('p', { class: 'small' }, c.source.credit ?? ''), h('p', { class: 'muted small' }, c.source.license ?? ''), c.source.url ? h('a', { href: c.source.url, target: '_blank', rel: 'noopener' }, 'Where it came from') : null) : null,
    h('div', { class: 'row2' },
      h('button', { onclick: () => { void audition(c.path, { gainDb: c.gainDb ?? 0, seconds: 8 }); } }, icon('play', 14), 'Listen'),
      h('button', { onclick: () => seek(c.startFrame ?? 0) }, 'Go to it'),
      h('button', { class: 'danger', onclick: () => { const tracks = S.project.audio!.tracks; const i = tracks.indexOf(c); edit([{ op: 'remove', path: base }], { local: () => { tracks.splice(i, 1); S.selClip = null; }, parts: ['timeline', 'inspector'] }); toast('Sound removed', 'ok', 1200); } }, icon('trash', 14), 'Delete')),
  ].filter((x): x is HTMLElement => !!x));
}
