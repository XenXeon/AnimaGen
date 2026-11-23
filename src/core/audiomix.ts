// The mix as data, shared by the export (ffmpeg) and the editor (Web Audio): which lane
// each clip is on, which clips are heard (mute/solo), where each plays, and when the
// music should dip under the voice.
import type { AudioClip, AudioLane, Project } from '../schema/types.js';

export const DEFAULT_LANES: AudioLane[] = [{ id: 'voice', name: 'Voice' }, { id: 'music', name: 'Music' }, { id: 'sfx', name: 'Sound effects' }];

export function laneOf(c: AudioClip): string {
  if (c.lane) return c.lane;
  if (c.id === 'vo' || c.id.startsWith('vo_') || /(^|\/)vo[^/]*\.(wav|mp3|m4a)$/i.test(c.path)) return 'voice';
  if (c.id.startsWith('sfx')) return 'sfx';
  return 'music';
}

/** Lanes in display order: the defaults, then any custom lane a clip or the project names. */
export function lanesOf(p: Project): AudioLane[] {
  const declared = p.audio?.lanes ?? [];
  const out: AudioLane[] = DEFAULT_LANES.map((d) => ({ ...d, ...(declared.find((l) => l.id === d.id) ?? {}) }));
  for (const l of declared) if (!out.some((o) => o.id === l.id)) out.push(l);
  for (const c of p.audio?.tracks ?? []) { const id = laneOf(c); if (!out.some((o) => o.id === id)) out.push({ id, name: id }); }
  return out;
}

/** Clips that are heard: not muted, on a lane that isn't muted, and on a soloed lane if any lane is soloed. */
export function audibleClips(p: Project): AudioClip[] {
  const lanes = lanesOf(p);
  const solo = lanes.some((l) => l.solo);
  const on = new Set(lanes.filter((l) => !l.muted && (!solo || l.solo)).map((l) => l.id));
  return (p.audio?.tracks ?? []).filter((c) => !c.muted && on.has(laneOf(c)));
}

export const laneGainDb = (p: Project, c: AudioClip) => lanesOf(p).find((l) => l.id === laneOf(c))?.gainDb ?? 0;

/** Default dip for ducked clips while the voice speaks. */
export const DUCK_DB = -11;

/**
 * Spans (seconds) when the voice is speaking, merged across short gaps so the music
 * doesn't pump between words: the hold a broadcast ducker uses.
 */
export function speechSpans(p: Project, o: { hold?: number } = {}): [number, number][] {
  const fps = p.timebase.fps;
  const words = p.cues?.words ?? [];
  const hold = o.hold ?? 0.6;
  const spans: [number, number][] = [];
  for (const w of words) {
    const a = w.f0 / fps, b = w.f1 / fps;
    const last = spans[spans.length - 1];
    if (last && a - last[1] <= hold) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  return spans;
}

/**
 * Gain envelope (dB over time) for a ducked clip: down while speaking, with an attack
 * before the first word and a release after the last. Breakpoints in seconds.
 */
export function duckEnvelope(p: Project, depthDb = p.audio?.duckDb ?? DUCK_DB, attack = 0.12, release = 0.45): [number, number][] {
  const pts: [number, number][] = [[0, 0]];
  for (const [a, b] of speechSpans(p)) {
    pts.push([Math.max(0, a - attack), 0], [a, depthDb], [b, depthDb], [b + release, 0]);
  }
  return pts.sort((x, y) => x[0] - y[0]);
}
