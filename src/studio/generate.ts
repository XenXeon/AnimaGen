// Idea -> video, server side. A generated project lives in the projects folder
// from the first click; its plan is stored in extensions.generator so it can be
// reviewed and edited before building, and rebuilt later.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { create, load, save, type Loaded } from '../project/store.js';
import { newProject } from '../project/template.js';
import { validateSchema } from '../project/validate.js';
import { captions } from '../cli/audio.js';
import { makePlan, brainStatus, installLocal, LOCAL_FILES, type BrainId } from '../gen/brains.js';
import { normalizePlan, scenesFor, LAYOUT_INFO, type VideoPlan } from '../gen/plan.js';
import { parseLength } from '../gen/length.js';
import { skeleton, buildScenes, type GenOptions } from '../gen/build.js';
import { resolvePlan, resolveItem } from '../gen/resolve.js';
import { PALETTES } from '../gen/palettes.js';
import { LOOKS, NEW_LOOKS } from '../gen/direction.js';
import type { Project } from '../schema/types.js';
import { presenterSpec, channelProfile, withOutro, installExtras } from '../gen/extras.js';

export const GENERATOR = 'animagen-generator';

interface Job { id: string; project: string; kind: string; status: 'running' | 'done' | 'error'; done: number; total: number; message: string; result?: unknown; startedAt: number }
export interface GenDeps {
  root: string;
  human: string;
  uniqueId: (base: string) => string;
  slug: (s: string) => string;
  dirOf: (id: string) => string;
  newJob: (project: string, kind: string, message: string) => Job;
  progress: (j: Job, message: string, frac?: number) => void;
  finish: (j: Job, status: 'done' | 'error', message: string, result?: unknown) => void;
  runCli: (dir: string, args: string[]) => Promise<Record<string, unknown>>;
  body: (req: IncomingMessage) => Promise<Record<string, unknown>>;
}

type Gen = { idea: string; options: GenOptions & { aspect: string; fps: number; host?: string; channel?: string; model?: string; review?: boolean; designer?: boolean }; plan?: VideoPlan; status: 'planning' | 'plan' | 'building' | 'built' | 'error'; error?: string; credits?: unknown[]; sources?: string[] };
const genOf = (p: Project): Gen | undefined => (p.extensions as { generator?: Gen } | undefined)?.generator;

function writeGen(l: Loaded, patch: Partial<Gen>, who: string, note: string): Loaded {
  const next: Project = JSON.parse(JSON.stringify(l.project));
  next.extensions = { ...(next.extensions ?? {}), generator: { ...(genOf(next) ?? {}), ...patch } };
  return save(l, next, who, 'patch', note);
}

export function generateRoutes(d: GenDeps) {
  const running = new Set<string>();

  async function runPlan(id: string, brain: BrainId) {
    const dir = d.dirOf(id);
    const g = genOf(load(dir).project)!;
    const j = d.newJob(id, 'plan', 'Writing the plan…');
    running.add(id);
    try {
      const plan = await makePlan(brain, { idea: g.idea, seconds: g.options.seconds, lengthNote: g.options.length, presenter: !!g.options.host && g.options.host !== 'none', model: g.options.model, review: g.options.review !== false, designer: g.options.designer === true }, (m, f) => d.progress(j, m, f));
      writeGen(load(dir), { plan, status: 'plan', options: { ...g.options, brain } }, GENERATOR, `plan written (${brain})`);
      const l = load(dir);
      if (l.project.meta.title !== plan.title) { const p = { ...l.project, meta: { ...l.project.meta, title: plan.title } }; save(l, p, GENERATOR, 'patch', 'title from plan'); }
      d.finish(j, 'done', `Plan ready: ${plan.scenes.length} scenes.`, { plan });
    } catch (e) {
      writeGen(load(dir), { status: 'error', error: (e as Error).message }, GENERATOR, 'plan failed');
      d.finish(j, 'error', (e as Error).message);
    } finally { running.delete(id); }
  }

  async function runBuild(id: string) {
    const dir = d.dirOf(id);
    const g = genOf(load(dir).project);
    if (!g?.plan) throw Object.assign(new Error('no plan to build'), { status: 400 });
    let plan = g.plan;
    const o = { ...g.options };
    const j = d.newJob(id, 'build', 'Building the video…');
    running.add(id);
    try {
      writeGen(load(dir), { status: 'building' }, GENERATOR, 'building');
      // 0. The presenter and the channel end screen (the voice reads the outro line).
      const host = presenterSpec(o.host, g.idea);
      const ex = installExtras(load(dir), { presenter: host, channel: channelProfile(o.channel) }, GENERATOR);
      o.presenter = !!host;
      if (ex.channel) { plan = withOutro(plan, ex.channel, o.aspect === '9x16'); writeGen(load(dir), { plan }, GENERATOR, 'end screen added'); }
      // 1. Skeleton: palette, beats, estimated scene lengths.
      d.progress(j, 'Laying out the scenes…', 0.04);
      let l = load(dir);
      const sk = skeleton(l.project, plan, o, l.dir);
      const bad = validateSchema(sk);
      if (bad.length) throw new Error(`plan produced an invalid project: ${bad[0].message}`);
      save(l, sk, GENERATOR, 'patch', 'generated skeleton');
      // 2. Graphics (library, AI drawings, online sets), while nothing else waits on them.
      const graphics = resolvePlan(plan, { online: true, onItem: (n, t) => { if (!o.voice) d.progress(j, `Finding illustrations… (${n}/${t})`, 0.1 + 0.5 * (n / t)); } });
      // 3. Voice: the clock. Scene lengths follow the speech.
      if (o.voice) {
        d.progress(j, 'Recording the narration (offline voice)… this takes about a minute', 0.15);
        const t0 = Date.now();
        const tick = setInterval(() => d.progress(j, 'Recording the narration (offline voice)…', Math.min(0.68, 0.15 + (Date.now() - t0) / 1000 / ((o.seconds ?? plan.scenes.length * 6.5) * 2.2) * 0.5)), 1500);
        const r = await d.runCli(dir, ['audio', 'voiceover', '--voice', o.voiceName ?? 'af_heart', '--fit']).finally(() => clearInterval(tick));
        if (!r.ok) throw new Error(`voiceover failed: ${String((r.error as { message?: string })?.message ?? 'unknown error')}`);
      }
      const resolved = await graphics;
      // 4. Compose and choreograph every scene.
      d.progress(j, 'Animating the scenes…', 0.75);
      l = load(dir);
      const built = buildScenes(l.project, plan, resolved, o);
      const bad2 = validateSchema(built);
      if (bad2.length) throw new Error(`build produced an invalid project: ${bad2[0].path ?? ''} ${bad2[0].message}`);
      l = save(l, built, GENERATOR, 'patch', 'generated scenes');
      // 5. Captions from the spoken words.
      if (o.voice && o.captions) {
        d.progress(j, 'Adding captions…', 0.9);
        l = captions(l, { maxWords: 4, position: 'bottom' }, { who: GENERATOR }).loaded;
      }
      // 6. Music composed to the cut and effects on the moments that matter (child process: CPU work).
      if (o.music !== false || o.sfx !== false) {
        d.progress(j, o.music !== false ? 'Composing the music and placing sound effects…' : 'Placing sound effects…', 0.94);
        const r = await d.runCli(dir, ['sound', 'design', ...(typeof o.music === 'string' ? ['--mood', o.music] : []), ...(o.music === false ? ['--no-music'] : []), ...(o.sfx === false ? ['--no-sfx'] : [])]);
        if (!r.ok) d.progress(j, `Sound design skipped: ${String((r.error as { message?: string })?.message ?? 'failed')}`, 0.97);
      }
      const counts = { library: 0, ai: 0, online: 0, generated: 0 };
      for (const r of resolved.values()) counts[r.source]++;
      writeGen(load(dir), { status: 'built' }, GENERATOR, 'built');
      d.finish(j, 'done', `Your video is ready: ${plan.scenes.length} scenes, ${(load(dir).project.scenes.reduce((n, s) => n + s.durationFrames, 0) / load(dir).project.timebase.fps).toFixed(0)} s.`, { id, graphics: counts });
    } catch (e) {
      try { writeGen(load(dir), { status: 'error', error: (e as Error).message }, GENERATOR, 'build failed'); } catch { /* ignore */ }
      d.finish(j, 'error', (e as Error).message);
    } finally { running.delete(id); }
  }

  return {
    /** Full rebuild (e.g. after an AI edit changed the narration). */
    rebuild: (id: string) => runBuild(id),
    isBusy: (id: string) => running.has(id),
    async get(path: string, url: URL): Promise<unknown | undefined> {
      if (path === '/api/brains') return { ...(await brainStatus()), palettes: [{ id: 'auto', name: 'Auto (fits the topic)', dark: true, colors: { accent: '#ff7a1a', accent2: '#8b5cf6', accent3: '#2bb3a3' }, bg: ['#f3ebdf', '#080914'] }, ...[...NEW_LOOKS, ...Object.keys(PALETTES)].map((id) => LOOKS[id]).filter(Boolean).map((p) => ({ id: p.id, name: p.name, dark: p.dark, colors: p.colors, bg: p.bg, use: p.use }))], layouts: LAYOUT_INFO };
      if (path === '/api/graphic') {
        const q = url.searchParams.get('q') ?? '';
        const r = await resolveItem({ visual: q, label: q }, 'pv', 0, { online: url.searchParams.get('online') !== '0' });
        return { layer: r.layer, source: r.source, credit: r.credit };
      }
      return undefined;
    },
    async post(path: string, req: IncomingMessage): Promise<unknown | undefined> {
      if (path === '/api/brains/install-local') {
        // The user clicked "Download" in Studio (sizes and sources are shown on the button).
        if (running.has('__install')) throw Object.assign(new Error('Already downloading.'), { status: 409 });
        running.add('__install');
        const j = d.newJob('__system', 'install', 'Downloading the built-in model…');
        installLocal((m, f) => d.progress(j, m, f)).then(() => d.finish(j, 'done', 'The built-in model is ready.')).catch((e: Error) => d.finish(j, 'error', e.message)).finally(() => running.delete('__install'));
        return { ok: true, job: j, files: LOCAL_FILES };
      }
      if (path === '/api/generate') {
        const b = await d.body(req);
        const idea = String(b.idea ?? '').trim();
        if (idea.length < 3) throw Object.assign(new Error('Describe the video idea first.'), { status: 400 });
        const brain = (['claude', 'local', 'noai'].includes(String(b.brain)) ? b.brain : 'claude') as BrainId;
        const options = {
          idea, brain, ...(() => { const L = parseLength((b.length as string | undefined) ?? (b.seconds as number | undefined)); return { seconds: L.seconds, length: L.note }; })(), aspect: String(b.aspect ?? '16x9'), fps: Number(b.fps ?? 30),
          palette: LOOKS[String(b.palette)] ? String(b.palette) : 'auto', voice: b.voice !== false, captions: b.captions !== false, music: b.music === false ? false : typeof b.music === 'string' && b.music !== 'auto' ? b.music : true, sfx: b.sfx !== false, voiceName: String(b.voiceName ?? 'af_heart'),
          model: ['opus', 'sonnet', 'haiku'].includes(String(b.model)) ? String(b.model) : 'opus', review: b.review !== false, designer: b.designer === true,
          host: typeof b.host === 'string' && b.host ? b.host : 'none', channel: typeof b.channel === 'string' && b.channel ? b.channel : undefined,
        };
        const title = idea.replace(/^(make|create|generate)\s+(a\s+)?(video|explainer)\s+(about|on|that explains|explaining)\s+/i, '').slice(0, 60);
        const id = d.uniqueId(d.slug(title));
        const dir = join(d.root, id);
        const p = newProject({ id, title: title.charAt(0).toUpperCase() + title.slice(1), aspect: options.aspect, fps: options.fps, mode: 'autopilot' });
        p.meta.updatedBy = d.human;
        p.extensions = { generator: { idea, options, status: 'planning' } };
        create(dir, p);
        for (const s of ['assets', 'audio', 'refs', 'renders']) mkdirSync(join(dir, s), { recursive: true });
        void runPlan(id, brain);
        return { ok: true, id, scenes: options.seconds ? scenesFor(options.seconds) : undefined };
      }
      const m = /^\/api\/p\/([^/]+)\/(plan|replan|build)$/.exec(path);
      if (!m) return undefined;
      const id = decodeURIComponent(m[1]);
      const dir = d.dirOf(id);
      if (running.has(id)) throw Object.assign(new Error('Still working on this video; wait for it to finish.'), { status: 409 });
      const b = await d.body(req);
      const l = load(dir);
      const g = genOf(l.project);
      if (!g) throw Object.assign(new Error('This video was not generated from an idea.'), { status: 400 });
      if (m[2] === 'plan') {
        const plan = normalizePlan(b.plan, g.plan?.title ?? l.project.meta.title);
        const opts = b.options ? { ...g.options, ...(b.options as object) } : g.options;
        const out = writeGen(l, { plan, options: opts as Gen['options'] }, d.human, 'edited the plan');
        return { ok: true, rev: out.project.meta.rev, plan };
      }
      if (m[2] === 'replan') {
        if (b.idea) writeGen(l, { idea: String(b.idea) }, d.human, 'changed the idea');
        if (b.seconds || b.brain || b.model) { const l2 = load(dir); writeGen(l2, { options: { ...genOf(l2.project)!.options, ...(b.length || b.seconds ? (() => { const L = parseLength((b.length as string | undefined) ?? Number(b.seconds)); return { seconds: L.seconds, length: L.note }; })() : {}), ...(b.brain ? { brain: String(b.brain) } : {}), ...(b.model ? { model: String(b.model) } : {}) } }, d.human, 'changed options'); }
        void runPlan(id, (b.brain as BrainId) ?? g.options.brain as BrainId);
        return { ok: true };
      }
      void runBuild(id);
      return { ok: true };
    },
  };
}
