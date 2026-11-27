// Plan -> project. Two steps so the voice can be the clock:
//   1. skeleton(): palette, story beats (one narration line per scene) and empty
//      scenes with estimated lengths. The voiceover then fits scene lengths to speech.
//   2. buildScenes(): every scene composed and choreographed by its recipe, with
//      entrances timed to the words that mention each thing.
import type { Project, Scene } from '../schema/types.js';
import { assignShots } from './shots.js';
import type { VideoPlan } from './plan.js';
import { chooseLook, lookTokens, lookOf, LOOKS } from './direction.js';
import { registerLookFonts, installLookFonts, rememberLook, recentLooks } from './lookfiles.js';
import { buildScene, type WordT } from './recipes.js';
import type { Resolved } from './resolve.js';
import { Tokens } from '../core/tokens.js';
import { glyphMeasurer, approxMeasurer } from '../core/text.js';
import { nodeGlyphText } from '../render/fonts-node.js';
import { parseFamily } from '../core/fonts.js';
import { presenterPlace, performScene } from './presenter.js';

export interface GenOptions { palette: string;
  /** Art direction id (see direction.ts); chosen once per video and stored. */
  look?: string; voice: boolean; captions: boolean; voiceName?: string; brain: string; idea: string; seconds?: number; length?: string;
  /** Background music: true (mood from the plan or the topic), a mood id, or false. Default true. */
  music?: boolean | string;
  /** Sound effects on the moments that matter. Default true. */
  sfx?: boolean;
  /** A presenter (project.characters.host) stands beside the content and acts out the narration. */
  presenter?: boolean;
}

const wps = 2.5;
export function estimateFrames(narration: string, fps: number, layout: string): number {
  const w = narration.split(/\s+/).filter(Boolean).length;
  const min = layout === 'title' || layout === 'ending' ? 3.6 : 3;
  return Math.round(Math.max(min, w / wps + (layout === 'ending' ? 2.6 : 1.1)) * fps);
}

/** Project skeleton: tokens, beats, scenes with estimated durations (no layers yet). */
export function skeleton(p: Project, plan: VideoPlan, o: GenOptions, dir?: string): Project {
  const fps = p.timebase.fps;
  const next: Project = JSON.parse(JSON.stringify(p));
  next.meta = { ...next.meta, title: plan.title };
  // The look: an explicit --look/--palette, the writer's plan.look, or the topic's best fresh fit.
  const look = chooseLook(o.look ?? o.palette, plan.look, `${o.idea} ${plan.title}`, recentLooks());
  o.look = look.id;
  next.tokens = { ...(next.tokens ?? {}), ...lookTokens(look) };
  if (look.finish.grain || look.finish.vignette) next.style = { kit: 'flat', params: { grain: look.finish.grain, vignette: look.finish.vignette, grainAnimated: !!look.finish.animated } };
  else delete next.style;
  const g = (next.extensions as { generator?: { options?: Record<string, unknown> } } | undefined)?.generator;
  if (g) g.options = { ...(g.options ?? {}), look: look.id };
  // Every scene gets a composition that fits it, varied across the film (stored in the plan, so
  // rebuilds keep it and the user or Claude can change one scene's shot).
  const fmt0 = next.formats[0];
  assignShots(plan, [...plan.title].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 11), !!fmt0 && fmt0.h > fmt0.w * 1.1);
  if (g) (g as { plan?: unknown }).plan = plan;
  // The look's fonts travel with the project (Studio and export both load font assets).
  if (dir) next.assets = { ...(next.assets ?? {}), ...installLookFonts(dir, look) };
  if (!process.env.NODE_TEST_CONTEXT) rememberLook(look.id);
  next.brief = { ...(next.brief ?? {}), oneTrueThing: plan.summary ?? plan.title, durationTargetSec: o.seconds, voice: o.voice ? 'tts' : 'music-only', wpm: 150 } as Project['brief'];
  next.story = {
    storylines: [], chosen: undefined,
    beats: plan.scenes.map((s, i) => ({ id: `b${String(i + 1).padStart(2, '0')}`, intent: s.caption ?? s.narration.slice(0, 60), vo: s.narration })),
  } as unknown as Project['story'];
  next.scenes = plan.scenes.map((s, i): Scene => ({
    id: `s${String(i + 1).padStart(2, '0')}`,
    name: s.caption ?? `Scene ${i + 1}`,
    beatIds: [`b${String(i + 1).padStart(2, '0')}`],
    durationFrames: estimateFrames(s.narration, fps, s.layout),
    background: '{color.bg}',
    storyboard: { keyframes: [] },
    layers: [],
    motions: [],
  }));
  next.audio = { tracks: (next.audio?.tracks ?? []).filter((t) => t.id !== 'vo') };
  if (next.cues) { delete next.cues.words; delete next.cues.visemes; }
  next.pipeline = { ...next.pipeline, mode: 'autopilot' };
  return next;
}

/** Composes every scene from its recipe. Durations and word timings come from the (fitted) project. */
export function buildScenes(p: Project, plan: VideoPlan, resolved: Map<string, Resolved>, o: GenOptions, only?: Set<number>): Project {
  const next: Project = JSON.parse(JSON.stringify(p));
  const fps = next.timebase.fps;
  const fmt = next.formats[0];
  const words = next.cues?.words ?? [];
  const tokens = Tokens.from(next.tokens as Record<string, unknown>);
  const safeV = fmt.safe ? (tokens.resolve(fmt.safe) as { inset?: number[] } | undefined)?.inset : undefined;
  const safe = (safeV && safeV.length === 4 ? safeV : [0.05, 0.05, 0.05, 0.05]) as [number, number, number, number];
  // Real font metrics, so equations and code line up exactly as drawn.
  const look = LOOKS[o.look ?? ''] ?? lookOf(next);
  registerLookFonts(look);
  const seed = [...String(next.meta.title ?? '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
  const gm = glyphMeasurer(nodeGlyphText(), approxMeasurer);
  const measure = (text: string, size: number, o: { weight?: number; font?: string; italic?: boolean } = {}) => {
    const fam = parseFamily(String(o.font?.startsWith('{') ? tokens.resolve(o.font) : o.font ?? tokens.resolve('{type.family.display}')));
    return gm.measure(text, { family: fam, weight: o.weight ?? 600, italic: !!o.italic, size });
  };
  let start = 0;
  const starts = next.scenes.map((s) => { const v = start; start += s.durationFrames; return v; });
  // The last scene holds for the end card after the last spoken word.
  const last = next.scenes.length - 1;
  if (words.length && last >= 0) {
    const endWord = words[words.length - 1].f1;
    const need = endWord - starts[last] + Math.round(2.6 * fps);
    if (next.scenes[last].durationFrames < need) next.scenes[last].durationFrames = need;
  }
  const credits: { item: string; source: string; license: string; url?: string }[] = [];
  next.scenes = next.scenes.map((sc, i) => {
    const ps = plan.scenes[i];
    if (!ps || (only && !only.has(i))) return sc;
    const local: WordT[] = words.filter((w) => w.f0 >= starts[i] - 2 && w.f0 < starts[i] + sc.durationFrames).map((w) => ({ text: w.text, f0: w.f0 - starts[i], f1: w.f1 - starts[i] }));
    const graphics = ps.items.map((_, k) => resolved.get(`${i}:${k}`)!.layer);
    for (let k = 0; k < ps.items.length; k++) { const c = resolved.get(`${i}:${k}`)?.credit; if (c && !credits.some((x) => x.source === c.source)) credits.push(c); }
    const captions = o.captions && o.voice;
    const host = o.presenter && !!next.characters?.host;
    const place = host ? presenterPlace(fmt.w, fmt.h, safe, captions) : undefined;
    // On the end screen the presenter stands in the middle; elsewhere it keeps its strip.
    const out = buildScene({ scene: ps, sid: sc.id, index: i, count: plan.scenes.length, W: fmt.w, H: fmt.h, fps, dur: sc.durationFrames, words: local, graphics, dark: look.dark, look: look.backdrop === 'orbs' ? undefined : look, seed, captions, safe: place && !ps.outro ? place.contentSafe : safe, measure, presenter: host });
    if (place) {
      const pl = ps.outro ? { ...place, x: place.portrait ? 0 : Math.round(fmt.w * (ps.outro.watchNext === false ? 0.2 : -0.03)), h: place.portrait ? Math.round(fmt.h * 0.17) : Math.round(fmt.h * 0.34) } : place;
      const perf = performScene({ scene: ps, sid: sc.id, index: i, count: plan.scenes.length, dur: sc.durationFrames, fps, words: local, place: pl, outro: !!ps.outro });
      out.layers.push(perf.layer);
      out.motions.push(...perf.motions);
    }
    const scene: Scene = { ...sc, layers: out.layers, motions: out.motions, background: out.background };
    if (Object.keys(out.tracks).length) scene.tracks = out.tracks; else delete scene.tracks;
    if (out.transitionIn) scene.transitionIn = out.transitionIn; else delete scene.transitionIn;
    // Storyboard: one keyframe per scene, at the moment everything is on screen.
    scene.storyboard = { keyframes: [{ id: `k_${sc.id}`, frame: Math.max(0, Math.round(sc.durationFrames * 0.75)), title: ps.caption ?? ps.narration.slice(0, 40), reads: ps.narration }] };
    return scene;
  });
  next.extensions = { ...(next.extensions ?? {}), generator: { ...((next.extensions ?? {}).generator as object ?? {}), status: 'built', credits, sources: plan.sources ?? [] } };
  return next;
}
