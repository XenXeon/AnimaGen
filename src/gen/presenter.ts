// The on-screen presenter (mascot) in generated videos: where it stands, the room it
// takes from the content, and how it acts out each scene. A brain may give a cue per
// scene ({expression, gesture}); otherwise the line itself decides (questions → curious
// and thinking, big numbers → amazed, risks → worried, the end → celebrate and wave).
// Gestures land on the word that mentions the scene's first thing, so the host points
// at a drawing the moment it appears.
import type { Layer, MotionInstance } from '../schema/types.js';
import type { PlanScene } from './plan.js';
import type { WordT } from './recipes.js';
import { zones } from '../core/layoutzones.js';
import { guessExpression } from '../core/character.js';

export const HOST = 'host';

export interface Place {
  side: 'right' | 'left';
  /** Feet position, centre-relative design px, and height. */
  x: number; y: number; h: number;
  /** Safe-area insets the scene content should use (the presenter's strip removed). */
  contentSafe: [number, number, number, number];
  portrait: boolean;
}

/** Where the presenter stands in a frame of this shape, and what room it leaves the content. */
export function presenterPlace(W: number, H: number, safe: [number, number, number, number], captions: boolean): Place {
  const portrait = H > W * 1.1, square = !portrait && W < H * 1.2;
  const z = zones(W, H, safe, captions);
  const feet = Math.round(z.caption.top - Math.min(W, H) * (captions ? 0.005 : 0.02));
  const [t, r, b, l] = safe;
  if (portrait) {
    // Bottom-left corner, above the captions; the content band ends above its head.
    const h = Math.round(H * 0.2);
    return { side: 'left', portrait, h, y: feet, x: Math.round(-W / 2 + W * l + h * 0.42), contentSafe: [t, r, b + (h * 1.02) / H, l] };
  }
  const h = Math.round(H * (square ? 0.4 : 0.5));
  // The character is about 0.75 of its height wide (arms out when gesturing): its strip, plus a gap.
  const strip = (h * 0.8) / W;
  return { side: 'right', portrait, h, y: feet, x: Math.round(W / 2 - W * r - h * 0.4), contentSafe: [t, r + strip + 0.015, b, l] };
}

const firstWordAt = (words: WordT[], w: string | undefined, fallback: number) => {
  if (!w) return fallback;
  const n = w.toLowerCase().replace(/[^a-z0-9]/g, '');
  const hit = words.find((x) => x.text.toLowerCase().replace(/[^a-z0-9]/g, '') === n) ?? words.find((x) => x.text.toLowerCase().includes(n.slice(0, 5)));
  return hit ? hit.f0 : fallback;
};

/** The presenter's layer and motions for one scene (ids are scene-unique). */
export function performScene(o: { scene: PlanScene; sid: string; index: number; count: number; dur: number; fps: number; words: WordT[]; place: Place; outro?: boolean }): { layer: Layer; motions: MotionInstance[] } {
  const { scene: s, sid, index: i, count, dur, fps, words, place } = o;
  const id = `${sid}_${HOST}`;
  const last = i === count - 1 || s.layout === 'ending';
  const first = i === 0;
  const toward = place.side === 'right' ? 'left' : 'right';
  const expression = s.presenter?.expression ?? (o.outro ? 'joyful' : guessExpression(s.narration, i, count));
  const layer: Layer = {
    id, type: 'character', name: 'Presenter', anchor: 'center', role: 'hero',
    props: { character: HOST, h: place.h, x: place.x, y: place.y, expression, talk: 1, lookX: toward === 'left' ? -0.35 : 0.35 },
  };
  const motions: MotionInstance[] = [];
  const m = (preset: string, at: number, params?: Record<string, unknown>) => motions.push({ id: `${id}_${motions.length}`, preset, target: id, at: Math.max(0, Math.round(at)), ...(params ? { params } : {}) });
  if (first) m('char.popIn', 2);
  // The main gesture, on the word that brings in the scene's first thing.
  const cueAt = firstWordAt(words, s.items[0]?.word, Math.round(fps * 0.5));
  const q = /\?\s*$/.test(s.narration) || /\b(why|how|what if)\b/i.test(s.narration);
  let g = s.presenter?.gesture;
  if (!g || g === 'none') g = o.outro ? 'wave' : first ? 'wave' : last ? 'celebrate' : q ? 'think' : ['diagram', 'steps', 'compare', 'stat', 'cycle', 'list', 'zoom', 'interaction'].includes(s.layout) ? 'point' : i % 2 ? 'explain' : 'present';
  if (s.presenter?.gesture === 'none') g = '';
  const params: Record<string, unknown> = {};
  if (g === 'point') Object.assign(params, { side: toward, dir: place.portrait ? 'up' : 'side' });
  if (g === 'wave') Object.assign(params, { side: toward === 'left' ? 'right' : 'left' });
  if (g === 'explain') params.dur = `${Math.max(1.5, Math.min(4, (dur - cueAt) / fps - 1)).toFixed(1)}s`;
  const at = g === 'wave' ? (first ? 10 : 4) : g === 'celebrate' ? Math.max(6, dur - Math.round(fps * 2.4)) : cueAt - 3;
  if (g) m(`char.${g}`, at, Object.keys(params).length ? params : undefined);
  // A big number gets a reaction when it's said.
  if (s.layout === 'stat' && s.number) {
    const n = s.number.split(/\s+/)[0].replace(/[^0-9a-z]/gi, '');
    const t = firstWordAt(words, n, Math.round(dur * 0.4));
    m('char.say', t, { expression: 'amazed' });
    if (g !== 'surprise') m('char.surprise', t + 1);
  }
  // Long scenes: a nod while finishing the thought keeps the host alive.
  if (dur > fps * 7 && g !== 'explain' && !last) m('char.nod', dur - Math.round(fps * 1.6));
  // Goodbye at the very end of the video.
  if (last && !o.outro) m('char.wave', Math.max(at + 30, dur - Math.round(fps * 1.4)), { side: toward === 'left' ? 'right' : 'left' });
  return { layer, motions };
}
