// Sound in the editor: a small Web Audio mixer. Every clip is decoded once (fetched as
// plain bytes, not as an audio URL, so download managers leave it alone), scheduled
// sample-accurately with its trim, fades, gain and lane, and the music dips under the
// voice with the same envelope the export uses. While playing, the picture follows the
// audio clock, so sound and picture can't drift apart. Mute only affects this preview.
import { S } from './state.js';
import { audibleClips, laneGainDb, duckEnvelope } from '../../core/audiomix.js';
import type { AudioClip } from '../../schema/types.js';

export interface TrackInfo { id: string; path: string; exists: boolean; size: number; version: string }
export interface Wave { seconds: number; img: string }

let infos: TrackInfo[] = [];
let infoFor = '';
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const waves = new Map<string, Promise<Wave | null>>();
const KEY = 'animagen.previewMuted';
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let live: AudioScheduledSourceNode[] = [];
let clock: { ctx0: number; t0: number } | null = null;

// The file path travels base64url-encoded: no audio extension anywhere in the URL for download managers to match.
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const soundUrl = (path: string, v: string) => `/api/p/${encodeURIComponent(S.id)}/sound?f=${b64(path)}&v=${encodeURIComponent(v)}`;
const keyOf = (path: string) => { const t = infos.find((x) => x.path === path); return t ? `${S.id}|${path}|${t.version}` : ''; };

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* ignore */ }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.01);
  document.dispatchEvent(new CustomEvent('ag-audio'));
}

/** File versions and existence; refreshed when the project changes. */
export async function refreshAudio(): Promise<TrackInfo[]> {
  const key = `${S.id}|${S.project.meta.rev}`;
  if (key === infoFor) return infos;
  infoFor = key;
  try { infos = await (await fetch(`/api/p/${encodeURIComponent(S.id)}/audio`, { cache: 'no-store' })).json(); } catch { infos = []; }
  // Forget decoded sound that is no longer in use (another project, or an older version of
  // a file): a decoded 4-minute track is ~90 MB, and regenerating music would pile them up.
  const live = new Set(infos.map((t) => `${S.id}|${t.path}|${t.version}`));
  for (const k of [...buffers.keys()]) if (!live.has(k)) buffers.delete(k);
  for (const k of [...waves.keys()]) if (!live.has(k)) waves.delete(k);
  document.dispatchEvent(new CustomEvent('ag-audio'));
  return infos;
}
export const audioInfo = () => infos;
export const infoOf = (id: string) => infos.find((t) => t.id === id);
export const infoOfPath = (path: string) => infos.find((t) => t.path === path);

function ensureCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
  }
  return ctx;
}

/** The decoded sound for a file (fetched once per version; the browser caches the bytes). */
export function bufferOf(path: string): Promise<AudioBuffer | null> {
  const k = keyOf(path);
  if (!k) return Promise.resolve(null);
  let b = buffers.get(k);
  if (!b) {
    const t = infoOfPath(path)!;
    b = (async () => {
      if (!t.exists) return null;
      try {
        const bytes = await (await fetch(soundUrl(path, t.version))).arrayBuffer();
        // Decoding needs no user gesture on an OfflineAudioContext.
        return await new OfflineAudioContext(2, 2, 44100).decodeAudioData(bytes);
      } catch { return null; }
    })();
    buffers.set(k, b);
  }
  return b;
}

/** Warm up every clip's sound so the first Play starts at once. */
export function preloadAudio() { for (const c of S.project.audio?.tracks ?? []) void bufferOf(c.path); }

/** Seconds of the file a clip uses, once its sound is decoded. */
export async function clipLength(c: AudioClip): Promise<number> {
  const b = await bufferOf(c.path);
  const fileLen = Math.max(0, (b?.duration ?? 0) - (c.trimStart ?? 0));
  if (c.durationFrames) return c.loop ? c.durationFrames / S.prep.fps : Math.min(c.durationFrames / S.prep.fps, fileLen || Infinity);
  return fileLen;
}

const db = (x: number) => Math.pow(10, x / 20);

/** Starts every audible clip from `timeSec` on the video's clock. */
export async function playAudio(timeSec: number) {
  stopAudio();
  const c = ensureCtx();
  if (c.state === 'suspended') await c.resume().catch(() => {});
  const clips = audibleClips(S.project);
  const bufs = await Promise.all(clips.map((cl) => bufferOf(cl.path)));
  if (!S.playing) return;
  const fps = S.prep.fps;
  const now = c.currentTime + 0.05;
  clock = { ctx0: now, t0: timeSec };
  const duck = duckEnvelope(S.project);
  clips.forEach((cl, i) => {
    const buf = bufs[i];
    if (!buf) return;
    const start = (cl.startFrame ?? 0) / fps;
    const trim = cl.trimStart ?? 0;
    const fileLen = Math.max(0, buf.duration - trim);
    const len = cl.durationFrames ? (cl.loop ? cl.durationFrames / fps : Math.min(cl.durationFrames / fps, fileLen)) : fileLen;
    const end = start + len;
    if (end <= timeSec) return;
    const offsetInClip = Math.max(0, timeSec - start);
    const when = now + Math.max(0, start - timeSec);
    const src = c.createBufferSource();
    src.buffer = buf;
    if (cl.loop) { src.loop = true; src.loopStart = trim; src.loopEnd = buf.duration; }
    const g = c.createGain();
    const base = db((cl.gainDb ?? 0) + laneGainDb(S.project, cl));
    // Gain over the clip's life: fades, and the duck under the voice.
    const at = (clipT: number) => when + (clipT - offsetInClip);
    const level = (clipT: number) => {
      let k = base;
      if (cl.fadeIn && clipT < cl.fadeIn) k *= clipT / cl.fadeIn;
      if (cl.fadeOut && clipT > len - cl.fadeOut) k *= Math.max(0, (len - clipT) / cl.fadeOut);
      if (cl.duck) { const tt = start + clipT; let d = 0; for (let j = 1; j < duck.length; j++) if (duck[j][0] >= tt) { const [a, da] = duck[j - 1], [b, dbb] = duck[j]; d = da + (dbb - da) * ((tt - a) / Math.max(1e-6, b - a)); break; } k *= db(d); }
      return k;
    };
    // Breakpoints: clip start, fade edges, duck edges inside the clip; linear ramps between.
    const pts = new Set<number>([offsetInClip, len]);
    if (cl.fadeIn) pts.add(cl.fadeIn);
    if (cl.fadeOut) pts.add(Math.max(0, len - cl.fadeOut));
    if (cl.duck) for (const [t] of duck) if (t - start > offsetInClip && t - start < len) pts.add(t - start);
    const sorted = [...pts].filter((t) => t >= offsetInClip && t <= len).sort((a, b) => a - b);
    g.gain.setValueAtTime(level(offsetInClip), at(offsetInClip));
    for (const t of sorted.slice(1)) g.gain.linearRampToValueAtTime(level(t), at(t));
    src.connect(g).connect(master!);
    const fileOffset = trim + (cl.loop ? offsetInClip % Math.max(0.01, buf.duration - trim) : offsetInClip);
    src.start(when, fileOffset, cl.loop ? undefined : Math.max(0.01, len - offsetInClip));
    if (cl.loop) src.stop(when + (len - offsetInClip));
    live.push(src);
  });
}

export function stopAudio() {
  for (const s of live) { try { s.stop(); } catch { /* already stopped */ } }
  live = [];
  clock = null;
}

/** While playing: the video time the audio is at (seconds), or null before it has started. */
export function audioClock(): number | null {
  if (!clock || !ctx) return null;
  const t = ctx.currentTime - clock.ctx0;
  return t < 0 ? clock.t0 : clock.t0 + t;
}

/** Plays one clip's sound alone (for previewing a library sound or a clip). */
export async function audition(path: string, o: { gainDb?: number; seconds?: number } = {}) {
  const c = ensureCtx();
  if (c.state === 'suspended') await c.resume().catch(() => {});
  const b = await bufferOf(path);
  if (!b) return;
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = b; g.gain.value = db(o.gainDb ?? 0);
  src.connect(g).connect(master!);
  src.start(c.currentTime + 0.02, 0, o.seconds);
}
/** Plays raw bytes (a library sound not yet in the project). */
export async function auditionUrl(url: string) {
  const c = ensureCtx();
  if (c.state === 'suspended') await c.resume().catch(() => {});
  const b = await c.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const src = c.createBufferSource();
  src.buffer = b; src.connect(master!); src.start();
}

/** Waveform image (peaks) of a whole file, from its decoded sound. */
export function waveOfPath(path: string): Promise<Wave | null> {
  const k = keyOf(path);
  if (!k) return Promise.resolve(null);
  let w = waves.get(k);
  if (!w) {
    w = (async () => {
      const audio = await bufferOf(path);
      if (!audio) return null;
      const N = Math.min(4000, Math.max(200, Math.round(audio.duration * 16)));
      const ch = audio.getChannelData(0);
      const per = Math.max(1, Math.floor(ch.length / N));
      const peaks = new Float32Array(N);
      let max = 1e-6;
      for (let i = 0; i < N; i++) { let m = 0; for (let j = i * per; j < Math.min(ch.length, (i + 1) * per); j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } peaks[i] = m; if (m > max) max = m; }
      const c = document.createElement('canvas');
      c.width = N; c.height = 64;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < N; i++) { const hh = Math.max(1, Math.pow(peaks[i] / max, 0.7) * 30); g.fillRect(i, 32 - hh, 1, hh * 2); }
      return { seconds: audio.duration, img: c.toDataURL('image/png') };
    })();
    waves.set(k, w);
  }
  return w;
}
/** Back-compat: waveform by clip id. */
export function waveOf(id: string): Promise<Wave | null> { const c = (S.project.audio?.tracks ?? []).find((t) => t.id === id); return c ? waveOfPath(c.path) : Promise.resolve(null); }

export function describeSound(): { has: boolean; text: string } {
  const tracks = S.project.audio?.tracks ?? [];
  if (!tracks.length) return { has: false, text: 'This video has no sound yet. Open Sound to add a voiceover, music or sound effects.' };
  const missing = tracks.filter((t) => infoOf(t.id) && !infoOf(t.id)!.exists);
  if (missing.length) return { has: false, text: `Sound file missing: ${missing.map((t) => t.path).join(', ')}` };
  const n = (lane: string) => tracks.filter((t) => (t.lane ?? (t.id === 'vo' ? 'voice' : t.id.startsWith('sfx') ? 'sfx' : 'music')) === lane).length;
  const parts = [n('voice') ? 'voice' : '', n('music') ? 'music' : '', n('sfx') ? `${n('sfx')} effects` : ''].filter(Boolean).join(', ');
  return { has: true, text: `${muted ? 'Muted in preview' : 'Sound on'}: ${parts || `${tracks.length} sounds`}` };
}
