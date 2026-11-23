// The sound library: built-in effects (rendered once, cached in ~/.animagen/sounds),
// composed music written into a project, loudness measurement for setting levels, and
// a search of openly licensed sounds online (Openverse: CC0 / CC-BY, credited).
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { SFX, SFX_LIST, renderSfx } from './sfx.js';
import { MOODS, compose, renderScore } from './music.js';
import { writeWav } from './dsp.js';
import { findFfmpeg } from '../render/ffmpeg.js';

export const SOUND_DIR = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'sounds');
const VERSION = 1; // bump when the synthesis changes, so caches refresh

export function sfxCatalog() {
  return SFX_LIST.map((d) => ({ id: d.id, name: d.name, category: d.category, tags: d.tags, seconds: d.seconds, peakAt: d.peakAt }));
}
export function moodCatalog() {
  return Object.values(MOODS).map((m) => ({ id: m.id, name: m.name, blurb: m.blurb, bpm: m.bpm }));
}

/** A built-in effect as a WAV file (rendered on first use). */
export function sfxFile(id: string, variant = 0): string {
  if (!SFX[id]) throw Object.assign(new Error(`unknown sound effect "${id}" (see: animagen sounds list)`), { code: 'E_SOUND' });
  mkdirSync(SOUND_DIR, { recursive: true });
  const f = join(SOUND_DIR, `${id}-v${variant}-${VERSION}.wav`);
  if (!existsSync(f) || statSync(f).size < 100) writeWav(f, renderSfx(id, variant));
  return f;
}

/** Integrated loudness (LUFS) of a file, via ffmpeg's EBU R128 meter. */
export function loudness(file: string): number {
  const { ffmpeg } = findFfmpeg();
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const sum = (r.stderr ?? '').slice((r.stderr ?? '').lastIndexOf('Summary:'));
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(sum);
  return m ? Number(m[1]) : NaN;
}

/** Loudest 50 ms of a short sound (dBFS RMS). Loudness meters gate out sounds under 0.4 s, so effects are levelled by this. */
export function peakRms(file: string): number {
  const { ffmpeg } = findFfmpeg();
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'astats=metadata=0:length=0.05', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /RMS peak dB:\s*(-?[\d.]+)/.exec((r.stderr ?? '').split('Overall').pop() ?? '');
  return m ? Number(m[1]) : NaN;
}

export interface ComposeResult { file: string; mood: string; bpm: number; bars: number; button: number; seconds: number; lufs: number }

/** Writes a score for `seconds` into `dir/audio/music-<mood>.wav`. */
export function composeInto(dir: string, o: { mood: string; seconds: number; endCue?: number; avgShot?: number; seed?: number; name?: string }): ComposeResult {
  const sc = compose({ mood: o.mood, seconds: o.seconds, endCue: o.endCue, avgShot: o.avgShot, seed: o.seed });
  mkdirSync(join(dir, 'audio'), { recursive: true });
  const rel = `audio/${o.name ?? `music-${sc.mood.id}`}.wav`;
  writeWav(join(dir, rel), renderScore(sc));
  return { file: rel, mood: sc.mood.id, bpm: sc.bpm, bars: sc.bars, button: sc.button, seconds: o.seconds, lufs: loudness(join(dir, rel)) };
}

// ---- online (Openverse) ----------------------------------------------------------------------------
export interface OnlineSound { id: string; title: string; creator?: string; license: string; licenseUrl?: string; url: string; foreignUrl?: string; duration?: number; source?: string; category?: string }

/** Search openly licensed audio (CC0 and CC-BY: free to use, credit for BY). Anonymous, rate-limited. */
export async function searchOnline(q: string, o: { kind?: 'music' | 'sound_effect'; max?: number } = {}): Promise<OnlineSound[]> {
  const u = new URL('https://api.openverse.org/v1/audio/');
  u.searchParams.set('q', q);
  u.searchParams.set('license', 'cc0,by');
  u.searchParams.set('page_size', '20'); // the most an anonymous caller may ask for
  // Openverse rarely fills in "category", so filtering on it finds nothing: ask for music by category
  // first (it is set for most music), otherwise search everything and sort by length below.
  const get = async (url: URL) => {
    const r = await fetch(url, { headers: { 'user-agent': 'AnimaGen/1.0 (local video tool)' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 429) throw Object.assign(new Error('Openverse is rate-limiting searches; try again in a minute'), { code: 'E_RATE' });
    if (!r.ok) throw new Error(`Openverse search failed: HTTP ${r.status}`);
    return ((await r.json()) as { results: Record<string, unknown>[] }).results;
  };
  let results: Record<string, unknown>[] = [];
  if (o.kind === 'music') { const m = new URL(u); m.searchParams.set('category', 'music'); results = await get(m); }
  if (!results.length) results = await get(u);
  const dur = (x: Record<string, unknown>) => (typeof x.duration === 'number' ? x.duration / 1000 : NaN);
  if (o.kind === 'sound_effect') results = results.filter((x) => !(dur(x) > 45)).sort((a, b) => (dur(a) || 99) - (dur(b) || 99));
  if (o.kind === 'music') results = results.filter((x) => !(dur(x) < 20));
  results = results.slice(0, Math.min(20, o.max ?? 12));
  return results.filter((x) => typeof x.url === 'string').map((x) => ({
    id: String(x.id), title: String(x.title ?? 'Untitled'), creator: x.creator ? String(x.creator) : undefined,
    license: `CC ${String(x.license ?? '').toUpperCase()}`, licenseUrl: x.license_url ? String(x.license_url) : undefined,
    url: String(x.url), foreignUrl: x.foreign_landing_url ? String(x.foreign_landing_url) : undefined,
    duration: typeof x.duration === 'number' ? x.duration / 1000 : undefined, source: x.source ? String(x.source) : undefined, category: x.category ? String(x.category) : undefined,
  }));
}

/** Fetch an online sound into the project (converted to WAV so every tool can read it). */
export async function fetchOnline(dir: string, s: OnlineSound): Promise<string> {
  const r = await fetch(s.url, { headers: { 'user-agent': 'AnimaGen/1.0 (local video tool)' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`download failed: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 60 * 1024 * 1024) throw new Error('that file is over 60 MB');
  mkdirSync(join(dir, 'audio'), { recursive: true });
  const base = `ov-${s.id.slice(0, 8)}`;
  const raw = join(dir, 'audio', `${base}.src`);
  writeFileSync(raw, buf);
  const { ffmpeg } = findFfmpeg();
  const out = join(dir, 'audio', `${base}.wav`);
  const c = spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', raw, '-ac', '2', '-ar', '44100', out]);
  if (c.status !== 0) throw new Error('could not read that sound file');
  try { (await import('node:fs')).rmSync(raw); } catch { /* ignore */ }
  return `audio/${base}.wav`;
}
