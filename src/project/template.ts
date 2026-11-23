// New-project scaffold used by `animagen init`.
import type { Project, StageName } from '../schema/types.js';

export const STAGE_ORDER: StageName[] = ['brief', 'story', 'look', 'storyboard', 'animatic', 'build', 'review', 'export'];

/** Paths each stage locks once approved (later edits need --change-request). */
export const DEFAULT_LOCKS: Partial<Record<StageName, string[]>> = {
  brief: ['/brief/durationTargetSec', '/brief/mandatoryCopy', '/formats'],
  story: ['/story/chosen', '/story/beats'],
  storyboard: ['/scenes/*/storyboard'],
  animatic: ['/scenes/*/durationFrames'],
};

/** What each stage's approval hashes. "@" targets are composite (see store.targetHash). */
export const STAGE_TARGET: Record<StageName, string> = {
  brief: '/brief', story: '/story', look: '@look', storyboard: '@storyboard',
  animatic: '@animatic', build: '@build', review: '@build', export: '@export',
};

export const ASPECTS: Record<string, [number, number, string]> = {
  '16x9': [1920, 1080, '{layout.safe.16x9}'],
  '9x16': [1080, 1920, '{layout.safe.9x16}'],
  '1x1': [1080, 1080, '{layout.safe.1x1}'],
};

export function newProject(o: { id: string; title: string; aspect?: string; fps?: number; mode?: 'gated' | 'autopilot' }): Project {
  const [w, h, safe] = ASPECTS[o.aspect ?? '16x9'] ?? ASPECTS['16x9'];
  return {
    schemaVersion: '0.1.0',
    id: o.id,
    meta: { title: o.title, rev: 1, updatedBy: 'init', updatedAt: new Date().toISOString() },
    timebase: { fps: o.fps ?? 30 },
    formats: [{ id: 'main', w, h, safe }],
    pipeline: {
      mode: o.mode ?? 'gated',
      order: STAGE_ORDER,
      stages: Object.fromEntries(STAGE_ORDER.map((s) => [s, { status: 'not_started', locks: DEFAULT_LOCKS[s] ?? [], approvals: [] }])),
    },
    brief: { wpm: 150, voice: 'music-only', tone: [], mandatoryCopy: [], references: [], openQuestions: [] },
    story: { storylines: [], beats: [] },
    lookframes: [],
    scenes: [{
      id: 's01', name: 'Opening', durationFrames: 90, background: '{color.bg}',
      storyboard: { keyframes: [] },
      layers: [{ id: 'title', type: 'text', anchor: 'center', props: { text: o.title, size: 96, weight: 700, color: '{color.fg}', font: '{type.family.display}' } }],
      motions: [{ id: 'm_title_in', preset: 'enter.maskUp', target: 'title', at: 0 }],
    }],
    assets: {},
    cues: { markers: [] },
    audio: { tracks: [] },
    tokens: {},
    presets: {},
    review: { banned: ['fade-slide-up-everywhere', 'everything-centred'], styleLifts: [] },
    approvals: [],
    extensions: {},
  };
}
