// The sound designer: gives a finished video its music and sound effects.
//
// How it decides (from music-editing and motion-sound practice):
// - One continuous music bed for the whole piece, composed to its length, tempo taken
//   from the cut, ending on a "button" chord on the end card instead of a fade.
// - Music sits 15-20 LU under the voice and ducks a further ~11 dB while words are
//   spoken (sidechain on export, the same envelope in the editor), and lifts back up
//   on the end card when the voice has stopped.
// - Effects go on moments that mean something: cuts with a transition, the title
//   landing, a hero arriving, a number landing, the end card. Never on every move:
//   at most two per scene, never closer than 0.7 s, with variants so repeats differ.
// - Each sound is aligned by its accent (the peak of a whoosh, the transient of a pop)
//   to the frame where the motion lands or the cut happens.
// - One family of effects per video, matched to the music's mood.
import { join } from 'node:path';
import type { AudioClip, MotionInstance, Project } from '../schema/types.js';
import { SFX } from './sfx.js';
import { MOODS } from './music.js';
import { sfxFile, composeInto, loudness, peakRms } from './library.js';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { laneOf } from '../core/audiomix.js';

export type Family = 'soft' | 'punchy' | 'cinematic';
const FAMILY_OF: Record<string, Family> = { calm: 'soft', gentle: 'soft', lofi: 'soft', wonder: 'soft', curious: 'soft', upbeat: 'punchy', tech: 'punchy', playful: 'punchy', inspiring: 'cinematic', dramatic: 'cinematic' };
const KIT: Record<Family, { cut: string; whip: string; slide: string; appear: string; title: string; titlePre?: string; land: string; end: string; count: string }> = {
  soft: { cut: 'whoosh', whip: 'whoosh-fast', slide: 'swipe', appear: 'pop-soft', title: 'shimmer', land: 'ding', end: 'chime-up', count: 'marimba' },
  punchy: { cut: 'whoosh-fast', whip: 'whoosh-fast', slide: 'swipe', appear: 'pop', title: 'impact', titlePre: 'riser-short', land: 'punch', end: 'success', count: 'coin' },
  cinematic: { cut: 'whoosh-deep', whip: 'whoosh', slide: 'whoosh', appear: 'thud', title: 'impact', titlePre: 'riser', land: 'impact', end: 'chime-up', count: 'punch' },
};

/** Picks a mood from the topic when nobody chose one. */
export function moodFor(text: string): string {
  const t = text.toLowerCase();
  const has = (re: RegExp) => re.test(t);
  if (has(/\b(pain|disease|illness|cancer|grief|death|syndrome|disorder|chronic|mental|anxiety|depress|trauma|fibromyalgia|health|patient)/)) return 'gentle';
  if (has(/\b(war|history|empire|collapse|disaster|crime|mystery|danger|warning|threat|extinct)/)) return 'dramatic';
  if (has(/\b(space|planet|star|galaxy|ocean|universe|nature|season|earth|moon|sun|cosmos|forest)/)) return 'wonder';
  if (has(/\b(ai|software|code|data|computer|algorithm|internet|network|crypto|robot|tech|app)\b/)) return 'tech';
  if (has(/\b(kid|fun|cat|dog|animal|game|food|candy|toy)\b/)) return 'playful';
  if (has(/\b(startup|product|launch|tips|hack|productiv|money|business|market)\b/)) return 'upbeat';
  if (has(/\b(dream|mission|story|journey|future|change the world|inspir)\b/)) return 'inspiring';
  if (has(/\b(how|why|what|works|science|cell|vaccine|body|physics|chemistry|biology)\b/)) return 'curious';
  return 'calm';
}

export interface DesignOptions { music?: boolean | string; sfx?: boolean; seed?: number; replace?: boolean }
export interface DesignResult { clips: AudioClip[]; mood?: string; bpm?: number; sfx: { id: string; at: number; why: string }[]; levels: { voice?: number; music?: number } }

const sceneStarts = (p: Project) => { let t = 0; return p.scenes.map((s) => { const v = t; t += s.durationFrames; return v; }); };

export function designSound(p: Project, dir: string, o: DesignOptions = {}): DesignResult {
  const fps = p.timebase.fps;
  const starts = sceneStarts(p);
  const total = starts[starts.length - 1] + (p.scenes[p.scenes.length - 1]?.durationFrames ?? 0);
  const seconds = total / fps;
  const voice = (p.audio?.tracks ?? []).find((c) => laneOf(c) === 'voice');
  const voiceL = voice && existsSync(join(dir, voice.path)) ? loudness(join(dir, voice.path)) : NaN;
  const hasVoice = isFinite(voiceL);
  const gen = (p.extensions as { generator?: { plan?: { music?: { mood?: string } }; idea?: string } } | undefined)?.generator;
  const mood = typeof o.music === 'string' && MOODS[o.music] ? o.music : gen?.plan?.music?.mood && MOODS[gen.plan.music.mood] ? gen.plan.music.mood : moodFor(`${p.meta.title} ${gen?.idea ?? ''} ${(p.story?.beats ?? []).map((b) => b.vo).join(' ')}`);
  const family = FAMILY_OF[mood] ?? 'soft';
  const kit = KIT[family];
  const res: DesignResult = { clips: [], mood, sfx: [], levels: { voice: hasVoice ? voiceL : undefined } };
  const words = p.cues?.words ?? [];
  const lastWord = words.length ? words[words.length - 1].f1 / fps : 0;
  const endScene = p.scenes.length - 1;
  const endCue = Math.max(lastWord + 0.15, starts[endScene] / fps + (words.length ? 0 : 0.4));

  // ---- music -------------------------------------------------------------------------------------
  if (o.music !== false) {
    const shots = p.scenes.map((s) => s.durationFrames / fps);
    const avgShot = shots.reduce((a, b) => a + b, 0) / Math.max(1, shots.length);
    const m = composeInto(dir, { mood, seconds: seconds + 0.2, endCue: Math.min(endCue, seconds - 1.2), avgShot, seed: o.seed });
    // Rests ~10 LU under the voice; the duck takes it to ~21 under while words are spoken.
    const target = hasVoice ? voiceL - 10 : -16;
    const gainDb = +(isFinite(m.lufs) ? target - m.lufs : -16).toFixed(1);
    res.levels.music = target;
    res.bpm = m.bpm;
    res.clips.push({ id: 'music', lane: 'music', name: `Music: ${MOODS[mood].name}`, path: m.file, startFrame: 0, gainDb, fadeIn: 1.2, duck: hasVoice, source: { library: 'animagen', id: `music/${mood}`, license: 'Made by AnimaGen (yours to use)' } });
  }

  // ---- sound effects ------------------------------------------------------------------------------
  if (o.sfx !== false) {
    // Candidates, ranked by how much the moment matters; then chosen with restraint.
    const cands: { id: string; at: number; why: string; gain: number; prio: number; scene: number }[] = [];
    const cand = (id: string, at: number, why: string, gain: number, prio: number, scene: number) => {
      if (!SFX[id] || at >= seconds - 0.1) return;
      // A must-have sound whose build-up would start before the video starts at 0 instead.
      if (at - SFX[id].peakAt < 0) { if (prio < 90) return; at = SFX[id].peakAt; }
      cands.push({ id, at, why, gain, prio, scene });
    };
    const rel = { cut: -20, appear: -19, title: -14, land: -16, end: -15, count: -18 };
    p.scenes.forEach((s, si) => {
      const t0 = starts[si] / fps;
      const motions = s.motions ?? [];
      const at = (m: MotionInstance) => t0 + (typeof m.at === 'number' ? m.at : 0) / fps;
      // Cuts: a dissolve or dip is quiet by nature; whips, floods and swaps move, so they can carry a sound.
      const tr = s.transitionIn?.preset;
      if (si > 0 && tr && !/^cut(\.crossfade|\.dip)?$/.test(tr)) cand(/whip|blur/.test(tr) ? kit.whip : /slide|push|wipe/.test(tr) ? kit.slide : kit.cut, t0, `transition into ${s.id} (${tr})`, rel.cut, 30, si);
      if (si === 0) {
        const title = motions.find((m) => /maskUp|title|slam/.test(m.preset)) ?? motions.find((m) => /scaleSettle|popIn/.test(m.preset));
        if (title) {
          const land = at(title) + 0.18;
          if (kit.titlePre && land > SFX[kit.titlePre].seconds) cand(kit.titlePre, land, 'build into the title', rel.title - 4, 90, si);
          cand(kit.title, land, 'title lands', rel.title, 100, si);
        }
      }
      // The first hero arrival in a scene (not labels, not decoration).
      const hero = motions.filter((m) => /scaleSettle|popIn/.test(m.preset) && !/_(orb|bg|plt|lb|hd|sl|sn|ad|sa|el|nd|ed|eh)\d*$/.test(m.target)).sort((a, b) => (a.at as number) - (b.at as number))[0];
      if (hero && si > 0) cand(kit.appear, at(hero) + 0.1, `${hero.target} appears`, rel.appear, s.layers.some((l) => l.role === 'illustration') ? 25 : 15, si);
      // Numbers that count up land with a hit.
      for (const [key, keys] of Object.entries(s.tracks ?? {})) if (key.endsWith('.count') && keys.length > 1) cand(kit.count, t0 + keys[keys.length - 1].f / fps, `${key.split('.')[0]} lands`, rel.count, 70, si);
      if (si === endScene && endScene > 0) cand(kit.end, Math.max(t0 + 0.3, endCue), 'end card', rel.end, 100, si);
    });
    // Spacing budget by family: gentle pieces breathe, punchy ones can be busier.
    const gap = mood === 'gentle' ? 6 : family === 'punchy' ? 2.5 : 4;
    const picks: typeof cands = [];
    const perScene = new Map<number, number>();
    for (const c of [...cands].sort((a, b) => b.prio - a.prio || a.at - b.at)) {
      if (c.prio < 90 && picks.some((x) => Math.abs(x.at - c.at) < gap)) continue;
      if (c.prio < 90 && (perScene.get(c.scene) ?? 0) >= 1) continue;
      // The same sound twice in a row is the "one move everywhere" mistake: skip if the previous pick is the same.
      const prev = picks.filter((x) => x.at < c.at).sort((a, b) => b.at - a.at)[0];
      if (c.prio < 90 && prev && prev.id === c.id && c.at - prev.at < gap * 2.5) continue;
      picks.push(c);
      perScene.set(c.scene, (perScene.get(c.scene) ?? 0) + 1);
    }
    // Variants: the n-th use of a sound gets take n (up to 4), so repeats differ.
    const uses = new Map<string, number>();
    picks.sort((a, b) => a.at - b.at);
    mkdirSync(join(dir, 'audio', 'sfx'), { recursive: true });
    for (const [i, pk] of picks.entries()) {
      const v = (uses.get(pk.id) ?? 0) % 4;
      uses.set(pk.id, (uses.get(pk.id) ?? 0) + 1);
      const rel = `audio/sfx/${pk.id}-v${v}.wav`;
      if (!existsSync(join(dir, rel))) copyFileSync(sfxFile(pk.id, v), join(dir, rel));
      const d = SFX[pk.id];
      // Levelled by its loudest 50 ms against the voice (integrated loudness ignores sounds this short).
      const sfxL = peakRms(join(dir, rel));
      const target = (hasVoice ? voiceL : -16) + pk.gain + 10;
      const gainDb = +(isFinite(sfxL) ? Math.max(-40, Math.min(0, target - sfxL)) : pk.gain).toFixed(1);
      res.clips.push({ id: `sfx${String(i + 1).padStart(2, '0')}`, lane: 'sfx', name: d.name, path: rel, startFrame: Math.max(0, Math.round((pk.at - d.peakAt) * fps)), gainDb, source: { library: 'animagen', id: `sfx/${pk.id}`, license: 'Made by AnimaGen (yours to use)' } });
      res.sfx.push({ id: pk.id, at: +pk.at.toFixed(2), why: pk.why });
    }
  }
  return res;
}

/** The project's audio with the designed clips in place of any earlier generated music and effects. */
export function withDesign(p: Project, d: DesignResult, o: { music?: boolean; sfx?: boolean } = {}): NonNullable<Project['audio']> {
  const keep = (p.audio?.tracks ?? []).filter((c) => {
    const generated = c.source?.library === 'animagen';
    if (!generated) return true;
    const lane = laneOf(c);
    return (lane === 'music' && o.music === false) || (lane === 'sfx' && o.sfx === false);
  });
  return { ...(p.audio ?? {}), tracks: [...keep, ...d.clips] };
}
