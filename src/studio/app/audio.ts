// Sound in the editor: one persistent player per track (so Play starts at once and
// stays in sync), waveforms decoded in the browser, and a mute switch that only
// affects this preview (exports always include the sound).
import { S } from './state.js';

export interface TrackInfo { id: string; path: string; exists: boolean; size: number; version: string }
export interface Wave { seconds: number; img: string }

const url = (path: string, v = '') => `/api/p/${encodeURIComponent(S.id)}/files/${path.split('/').map(encodeURIComponent).join('/')}${v ? `?v=${encodeURIComponent(v)}` : ''}`;

let infos: TrackInfo[] = [];
let infoFor = '';
const players = new Map<string, HTMLAudioElement>();
const waves = new Map<string, Promise<Wave | null>>();
const KEY = 'animagen.previewMuted';
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* ignore */ }
  for (const a of players.values()) a.muted = m;
  document.dispatchEvent(new CustomEvent('ag-audio'));
}

/** Track files and versions; refreshed when the project changes. */
export async function refreshAudio(): Promise<TrackInfo[]> {
  const key = `${S.id}|${S.project.meta.rev}`;
  if (key === infoFor) return infos;
  infoFor = key;
  try { infos = await (await fetch(`/api/p/${encodeURIComponent(S.id)}/audio`, { cache: 'no-store' })).json(); } catch { infos = []; }
  // Drop players whose file or version changed.
  const live = new Set(infos.map((t) => `${t.path}|${t.version}`));
  for (const [k, a] of players) if (!live.has(k)) { a.pause(); a.src = ''; players.delete(k); }
  document.dispatchEvent(new CustomEvent('ag-audio'));
  return infos;
}
export const audioInfo = () => infos;
export const infoOf = (id: string) => infos.find((t) => t.id === id);

function player(t: TrackInfo): HTMLAudioElement {
  const k = `${t.path}|${t.version}`;
  let a = players.get(k);
  if (!a) {
    a = new Audio(url(t.path, t.version));
    a.preload = 'auto';
    a.muted = muted;
    players.set(k, a);
  }
  return a;
}

/** Warm up the players so the first Play has no delay. */
export function preloadAudio() { for (const t of infos) if (t.exists) player(t).load(); }

const pending: number[] = [];
export function playAudio(timeSec: number) {
  stopAudio();
  for (const tr of S.project.audio?.tracks ?? []) {
    const t = infoOf(tr.id);
    if (!t?.exists) continue;
    const a = player(t);
    a.volume = Math.min(1, Math.pow(10, (tr.gainDb ?? 0) / 20));
    const off = timeSec - (tr.startFrame ?? 0) / S.prep.fps;
    if (off >= 0) { if (!isFinite(a.duration) || off < a.duration) { a.currentTime = off; void a.play().catch(() => {}); } }
    else pending.push(window.setTimeout(() => { if (S.playing) { a.currentTime = 0; void a.play().catch(() => {}); } }, -off * 1000));
  }
}
export function stopAudio() {
  pending.splice(0).forEach((id) => clearTimeout(id));
  for (const a of players.values()) a.pause();
}
/** Called while playing: nudge any track that drifted from the picture. */
export function keepInSync(timeSec: number) {
  for (const tr of S.project.audio?.tracks ?? []) {
    const t = infoOf(tr.id);
    if (!t?.exists) continue;
    const a = players.get(`${t.path}|${t.version}`);
    if (!a || a.paused || a.seeking) continue;
    const want = timeSec - (tr.startFrame ?? 0) / S.prep.fps;
    if (want >= 0 && Math.abs(a.currentTime - want) > 0.12) a.currentTime = want;
  }
}

/** Waveform image (peaks) for a track, decoded once per file version. */
export function waveOf(id: string): Promise<Wave | null> {
  const t = infoOf(id);
  if (!t?.exists) return Promise.resolve(null);
  const k = `${S.id}|${t.path}|${t.version}`;
  let w = waves.get(k);
  if (!w) {
    w = (async () => {
      try {
        const buf = await (await fetch(url(t.path, t.version))).arrayBuffer();
        const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
        const audio = await new Ctx(1, 2, 22050).decodeAudioData(buf);
        const N = Math.min(4000, Math.max(400, Math.round(audio.duration * 16)));
        const ch = audio.getChannelData(0);
        const per = Math.max(1, Math.floor(ch.length / N));
        const peaks = new Float32Array(N);
        let max = 1e-6;
        for (let i = 0; i < N; i++) {
          let m = 0;
          const a0 = i * per, a1 = Math.min(ch.length, a0 + per);
          for (let j = a0; j < a1; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; }
          peaks[i] = m;
          if (m > max) max = m;
        }
        const c = document.createElement('canvas');
        c.width = N; c.height = 64;
        const g = c.getContext('2d')!;
        g.fillStyle = '#ffffff';
        for (let i = 0; i < N; i++) { const hgt = Math.max(1, Math.pow(peaks[i] / max, 0.7) * 30); g.fillRect(i, 32 - hgt, 1, hgt * 2); }
        return { seconds: audio.duration, img: c.toDataURL('image/png') };
      } catch { return null; }
    })();
    waves.set(k, w);
  }
  return w;
}

export function describeSound(): { has: boolean; text: string } {
  const tracks = S.project.audio?.tracks ?? [];
  if (!tracks.length) return { has: false, text: 'This video has no sound yet. Open Sound to add a voiceover or music.' };
  const missing = tracks.filter((t) => infoOf(t.id) && !infoOf(t.id)!.exists);
  const names = tracks.map((t) => (t.id === 'vo' ? 'Voiceover' : t.path.split('/').pop())).join(', ');
  if (missing.length) return { has: false, text: `Sound file missing: ${missing.map((t) => t.path).join(', ')}` };
  return { has: true, text: `${muted ? 'Muted in preview' : 'Sound on'}: ${names}` };
}
