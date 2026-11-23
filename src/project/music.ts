// Music in a project: a track's beat map stored as cues, and scene cuts moved onto
// the beat (downbeats first) without ever cutting a spoken word in half.
import type { Project } from '../schema/types.js';
import type { PatchOp } from './idpath.js';
import type { BeatMap } from '../render/beats.js';

/** The beat map in global frames, ready for `/cues/beats`. */
export function beatsCue(map: BeatMap, fps: number, startFrame = 0, track?: string): NonNullable<NonNullable<Project['cues']>['beats']> {
  const f = (s: number) => Math.round(startFrame + s * fps);
  return {
    ...(track ? { track } : {}), bpm: map.bpm,
    frames: map.beats.map(f), downbeats: map.downbeats.map(f),
    hits: map.moments.filter((m) => m.kind !== 'stop').map((m) => f(m.t)),
  };
}

export interface SnapResult { ops: PatchOp[]; moved: { scene: string; from: number; to: number; on: 'downbeat' | 'beat' | 'hit' }[]; kept: string[] }

/**
 * Moves each cut (scene boundary) to the nearest downbeat within `tol` frames, else
 * the nearest beat within half of that. A cut never lands inside a spoken word, and
 * no scene gets shorter than `minFrames`. The video's total length is unchanged
 * except at the end, which follows the last scene.
 */
export function snapCuts(p: Project, o: { tol?: number; minFrames?: number } = {}): SnapResult {
  const beats = p.cues?.beats;
  const fps = p.timebase.fps;
  const tol = o.tol ?? Math.round(fps * 0.3), minF = o.minFrames ?? fps;
  const res: SnapResult = { ops: [], moved: [], kept: [] };
  if (!beats?.frames.length) return res;
  const words = p.cues?.words ?? [];
  const inWord = (f: number) => words.some((w) => f > w.f0 && f < w.f1);
  const hits = new Set(beats.hits ?? []);
  const down = new Set(beats.downbeats);
  // Boundaries in global frames.
  const bounds: number[] = [];
  let acc = 0;
  for (const s of p.scenes) { acc += s.durationFrames; bounds.push(acc); }
  const newB = bounds.slice();
  for (let i = 0; i < bounds.length - 1; i++) {
    const b = bounds[i];
    const lo = (i ? newB[i - 1] : 0) + minF, hi = bounds[i + 1] - minF;
    const pick = (cands: number[], lim: number) => cands.filter((f) => Math.abs(f - b) <= lim && f >= lo && f <= hi && !inWord(f)).sort((x, y) => Math.abs(x - b) - Math.abs(y - b))[0];
    const hit = pick([...hits], tol), d = pick(beats.downbeats, tol), bt = pick(beats.frames, Math.round(tol / 2));
    const to = hit ?? d ?? bt;
    if (to === undefined || to === b) { res.kept.push(p.scenes[i].id); continue; }
    newB[i] = to;
    res.moved.push({ scene: p.scenes[i].id, from: b, to, on: to === hit ? 'hit' : down.has(to) ? 'downbeat' : 'beat' });
  }
  let prev = 0;
  p.scenes.forEach((s, i) => {
    const d = newB[i] - prev;
    if (d !== s.durationFrames) res.ops.push({ op: 'replace', path: `/scenes/${s.id}/durationFrames`, value: d });
    prev = newB[i];
  });
  return res;
}
