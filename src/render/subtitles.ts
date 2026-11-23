// Caption files (SubRip and WebVTT) from the voice's timed words, for uploading next to
// the video (YouTube, TikTok, editors) instead of, or as well as, burned-in captions.
import type { Project } from '../schema/types.js';

export interface Cue { start: number; end: number; text: string }

/** Groups words into readable cues: a few words each, breaking at punctuation and pauses. */
export function captionCues(p: Project, o: { maxWords?: number; maxChars?: number } = {}): Cue[] {
  const fps = p.timebase.fps;
  const words = (p.cues?.words ?? []).filter((w) => w.text.trim());
  const maxWords = o.maxWords ?? 7, maxChars = o.maxChars ?? 42;
  const groups: { text: string; f0: number; f1: number }[][] = [];
  let cur: { text: string; f0: number; f1: number }[] = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const len = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    if (cur.length && (cur.length >= maxWords || len > maxChars || (prev && w.f0 - prev.f1 > fps * 0.35))) { groups.push(cur); cur = []; }
    cur.push(w);
    if (/[.!?;:]["')\]]?$/.test(w.text)) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  return groups.map((g, i) => {
    const start = g[0].f0 / fps;
    const next = groups[i + 1]?.[0].f0;
    const natural = g[g.length - 1].f1 / fps + 0.25;
    const end = Math.max(start + 0.8, next !== undefined ? Math.min(natural, next / fps) : natural);
    return { start, end, text: g.map((x) => x.text).join(' ').replace(/\s+([,.!?;:])/g, '$1') };
  });
}

const stamp = (s: number, sep: string) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}${sep}${String(r).padStart(3, '0')}`;
};

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n');
}
export function toVtt(cues: Cue[]): string {
  return `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text}\n`).join('\n')}`;
}
