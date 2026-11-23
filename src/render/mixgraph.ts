// ffmpeg filter graph for a project's sound: every audible clip trimmed, looped, faded,
// gained and placed; clips marked "duck" dip under the voice through a sidechain
// compressor keyed by the voice itself (fast attack, slow release, no pumping between
// words); everything summed without normalisation, so the levels are the ones set.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { AudioClip, Project } from '../schema/types.js';
import { audibleClips, laneOf, laneGainDb, DUCK_DB, speechSpans } from '../core/audiomix.js';
import { findFfmpeg } from './ffmpeg.js';

const durCache = new Map<string, number>();
/** Length of a sound file in seconds (ffprobe, cached). */
export function audioSeconds(file: string): number {
  const hit = durCache.get(file);
  if (hit !== undefined) return hit;
  const { ffprobe } = findFfmpeg();
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
  const s = Number(r.stdout.trim()) || 0;
  durCache.set(file, s);
  return s;
}

/** Where a clip plays, in seconds on the video's clock, and how much of the file. */
export function clipSpan(c: AudioClip, fps: number, dir: string): { start: number; length: number; trim: number } {
  const trim = c.trimStart ?? 0;
  const fileLen = Math.max(0, audioSeconds(resolve(dir, c.path)) - trim);
  const length = c.durationFrames ? c.durationFrames / fps : fileLen;
  return { start: (c.startFrame ?? 0) / fps, length: c.loop ? length : Math.min(length, fileLen || length), trim };
}

export interface MixGraph { inputs: string[]; graph: string; out: string; count: number }

/**
 * @param base index of the first audio input (1 when input 0 is the video pipe)
 * @param range [from, to] seconds of the video being rendered
 */
export function mixGraph(p: Project, dir: string, base: number, range: [number, number]): MixGraph | null {
  const fps = p.timebase.fps;
  const clips = audibleClips(p);
  const inputs: string[] = [];
  const parts: string[] = [];
  const voice: string[] = [], ducked: string[] = [], other: string[] = [];
  let n = 0;
  for (const c of clips) {
    const { start, length, trim } = clipSpan(c, fps, dir);
    const a = Math.max(start, range[0]), b = Math.min(start + length, range[1]);
    if (b - a < 0.01) continue;
    const idx = base + n;
    inputs.push(...(c.loop ? ['-stream_loop', '-1'] : []), '-i', resolve(dir, c.path));
    const skip = trim + (a - start); // seconds into the file where this render starts
    const playLen = b - a;
    const chain = [`atrim=start=${skip.toFixed(3)}:duration=${playLen.toFixed(3)}`, 'asetpts=PTS-STARTPTS', 'aformat=sample_rates=48000:channel_layouts=stereo'];
    // Fades are the clip's own, so they only apply where its real start or end falls in this render.
    if (c.fadeIn && a <= start + 1e-3) chain.push(`afade=t=in:st=0:d=${Math.min(c.fadeIn, playLen).toFixed(3)}`);
    if (c.fadeOut && b >= start + length - 1e-3) chain.push(`afade=t=out:st=${Math.max(0, playLen - c.fadeOut).toFixed(3)}:d=${Math.min(c.fadeOut, playLen).toFixed(3)}`);
    const g = (c.gainDb ?? 0) + laneGainDb(p, c);
    if (g) chain.push(`volume=${g.toFixed(2)}dB`);
    const delay = Math.round((a - range[0]) * 1000);
    if (delay > 0) chain.push(`adelay=${delay}:all=1`);
    const label = `c${n}`;
    parts.push(`[${idx}:a]${chain.join(',')}[${label}]`);
    (laneOf(c) === 'voice' ? voice : c.duck ? ducked : other).push(`[${label}]`);
    n++;
  }
  if (!n) return null;
  const sum = (ins: string[], out: string) => (ins.length === 1 ? `${ins[0]}anull[${out}]` : `${ins.join('')}amix=inputs=${ins.length}:normalize=0:dropout_transition=0[${out}]`);
  const finals: string[] = [];
  if (voice.length) parts.push(sum(voice, 'vmix'));
  if (ducked.length) {
    parts.push(sum(ducked, 'dmix'));
    const spans = speechSpans(p);
    if (spans.length) {
      // Timed words: an exact dip while speaking (attack before, release after, held across short
      // pauses), the same envelope the editor plays, so the preview and the export agree.
      const depth = p.audio?.duckDb ?? DUCK_DB, A = 0.12, R = 0.45;
      const terms = spans.map(([a, b]) => { const s0 = a - range[0], s1 = b - range[0]; return `clip((t-${(s0 - A).toFixed(3)})/${A}\\,0\\,1)*clip((${(s1 + R).toFixed(3)}-t)/${R}\\,0\\,1)`; }).filter((_, i) => spans[i][1] + R > range[0] && spans[i][0] - A < range[1]);
      const env = terms.length ? terms.reduce((acc, x) => `max(${acc}\\,${x})`) : '0';
      parts.push(`[dmix]volume=volume='pow(10\\,${depth}*(${env})/20)':eval=frame[dduck]`);
      finals.push('[dduck]');
      if (voice.length) finals.push('[vmix]');
    } else if (voice.length) {
      // No word timing (an untranscribed recording): the voice keys a gentle compressor instead.
      parts.push('[vmix]asplit=2[vout][vkey]', '[dmix][vkey]sidechaincompress=threshold=0.05:ratio=3:attack=35:release=450:knee=4:makeup=1[dduck]');
      finals.push('[vout]', '[dduck]');
    } else finals.push('[dmix]');
  } else if (voice.length) finals.push('[vmix]');
  finals.push(...other);
  // A silent bed spanning the whole range, so the sound track starts at 0 and lasts as long as
  // the picture even when the first sound comes later or the last one ends early.
  parts.push(`anullsrc=r=48000:cl=stereo,atrim=0:${(range[1] - range[0]).toFixed(3)},asetpts=N/SR/TB[bed]`);
  finals.push('[bed]');
  parts.push(sum(finals, 'amixed'));
  // Restamp from the sample count: the mix starts at 0 and runs without gaps, whatever the inputs' clocks were.
  parts.push('[amixed]asetpts=N/SR/TB[aout]');
  return { inputs, graph: parts.join(';'), out: '[aout]', count: n };
}
