// animagen CLI. Every verb accepts --json and returns {ok, verb, rev, ...}.
// Default project directory is the current directory (or --project <dir>).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { userInfo } from 'node:os';
import { parseArgs, str, num, type Args } from './args.js';
import { load, patchProject, readHistory, appendHistory, save, snapshot, create, type Loaded } from '../project/store.js';
import { validateSchema, validateIds, validateWeb, type Finding } from '../project/validate.js';
import type { PatchOp } from '../project/idpath.js';
import type { CharacterSpec as CharacterSpecT } from '../schema/types.js';
import { newProject, STAGE_TARGET } from '../project/template.js';
import { approve, setStageStatus, listComments, resolveComment } from '../project/pipeline.js';
import { lint } from '../lint/lint.js';
import { evaluate, expandMotion, prepare, sceneAt } from '../core/evaluate.js';
import { screenBoxes, cellAt } from '../core/geometry.js';
import { PRESETS, TRANSITIONS } from '../core/presets.js';
import { Tokens } from '../core/tokens.js';
import { makeRenderer, drawOverlays, contactSheet, nodeMeasurer, imageSizer, loadAssets, type Panel } from '../render/node.js';
import { exportVideo } from '../render/export.js';
import { probe } from '../render/ffmpeg.js';
import { measureSmoothness } from '../render/smooth.js';
import { mbFromTokens } from '../render/motionblur.js';
import { nodeGlyphText } from '../render/fonts-node.js';
import { voiceover, alignRecording, visemes, captions } from './audio.js';
import { bakeFor, scaleFor, webAdd, webGpu, webNew } from './web.js';
import { KITS } from '../core/styles.js';

class CliError extends Error { constructor(msg: string, public code = 'E_CLI') { super(msg); } }

type Out = Record<string, unknown>;
const HELP = `animagen <verb> [args] [--project <dir>] [--json]

Generate (idea -> video)
  generate "<idea>" [--brain claude|local|noai] [--model opus|sonnet|haiku] [--review off] [--length "3 min"|"as short as possible"] [--aspect 16x9|9x16|1x1] [--look auto|editorial|noir|archive|swiss|aurora|blueprint|impact|storybook|chalk|luxe|pastel|terminal] [--designer auto|claude]
           [--mood calm|curious|...|off] [--no-music] [--no-sfx] [--no-voice] [--no-captions] [--voice af_heart] [--plan plan.json] [--plan-only] [--offline] [--out dir]
  graphics list | sheet [--palette p] [--out file.png]   the built-in illustration library
Project
  init <dir> [--title T] [--aspect 16x9|9x16|1x1] [--fps 30] [--mode gated|autopilot]
  validate                         schema + id errors (JSON Pointers)
  lint [--rule a,b]                pipeline/timing/layout/look findings
  inspect --frame N                resolved layers with screen boxes at a global frame
  estimate                         VO words -> seconds per beat/scene
Pictures
  still --at 12,96,300 [--scale 0.5] [--overlay ids,grid,safe,bboxes] [--motion-blur on]
  board [--stage storyboard|look]  numbered contact sheet with titles/reads
  sheet --review                   scene start/mid + cut strips (±0.2s)
  animatic [--width 960]           storyboard stills held for their durations (+ audio)
  render --quality draft|final [--range a:b] [--width N|--res 720p|1080p|1440p|4k] [--fps 60] [--motion-blur on|off] [--format id] [--force] [--out file]
  smooth [--range a:b] [--fps 60] [--motion-blur on]   motion smoothness report (stepping ratio, pops, frozen frames)
  render ... [--loudness -14|off] [--alpha prores|webm|png]   final renders are levelled to -14 LUFS and get an .srt beside them; --alpha = transparent overlay
  web new <name> [--scene id] [--size WxH]   a starter page (web/<name>/index.html) shown as a layer: any HTML/CSS/SVG/canvas/WebGL
  web bake [--layer id] [--force] [--web-gpu auto|on|off]   capture web layers frame by frame (render and still do this first)
  web add <name> [--vars k=v,...] [--scene id]   a HyperFrames registry block/component (Apache-2.0), files copied into web/<name>/, credited
  web gpu                          which renderer the headless browser's WebGL gets (GPU or SwiftShader)
  check <video.mp4> [--platform youtube|shorts|tiktok|reels|podcast|broadcast] [--target -14]   the exported file: loudness, true peak, sound drop-outs, freezes, black, flashing
  subtitles [--format srt|vtt|both] [--max-words 7] [--out file]   caption files timed to the voice
  reflow --aspect 16x9|9x16|1x1 [--out dir]   the same video in another shape (generated videos are laid out again)
  rebuild [--offline]              re-compose every scene of a generated video from its plan with the current generator (keeps voice, timing, sound)
Reference videos (Phase 6)
  reverse <video> [--out dir] [--title T] [--max-objects 40] [--no-audio]   rebuild a motion-graphics clip as an editable project + REVERSE.md
  reverse diff [--reference file]  rebuild vs reference, shot by shot (score + side-by-side sheet)
Brand
  brand <website> [--apply]        colours, fonts and logo from a site; --apply puts them on this project
Look (Phase 5)
  style list                       kits and their params
  style set <pixel|riso|ascii|blueprint|ink|flat> [--scene id] [--params k=v,k=v]   restyle the video (or one scene)
  style clear [--scene id]
Voice (Phase 3, offline: Kokoro TTS + faster-whisper + Rhubarb)
  audio voiceover [--script file|"text"] [--voice af_heart] [--speed 1] [--fit]   TTS -> audio/vo.wav + cues.words (--fit: scene lengths follow the voice)
  audio align --file my-voice.wav [--script file|"text"] [--fit]                  your recording -> cues.words
  audio visemes                    mouth shapes for lip-sync -> cues.visemes
  audio beats [--track id | --file music.mp3]   a music track's tempo, beats, bars, sections and drops -> cues.beats
  audio snap [--tolerance 9]       move scene cuts onto bars and beats (never inside a spoken word)
Sound design (music + effects, made on this computer)
  sound design [--mood calm|curious|upbeat|inspiring|tech|dramatic|playful|lofi|gentle|wonder] [--no-music] [--no-sfx] [--seed n]
  sound clear                      remove generated music and effects (your own sounds stay)
  sounds list | render <id> [--variant n] [--out f.wav] | search "<words>" [--music|--sfx] | add <id|ov:ID> --at <frame|12.5s> [--lane sfx] [--gain -14]
  captions [--max-words 4] [--position bottom|center|top] [--size N] [--remove]   word-synced caption layers per scene
  probe <video>
Editing (shared with the review GUI)
  patch apply <file|-> --expect-rev N [--change-request "why"] [--who claude] [--dry-run]
  history begin|end --who claude   bracket an agent turn
  history since <who|rev>          what others changed since then
  history undo --who claude        revert to before your last "begin"
  stage status | start <stage> | submit <stage>
  approve <stage> [--target path]  human-only (interactive terminal)
  comments list [--open] | resolve <id> [--note text]
  tokens list [--filter s] | export [file] | import <file>
  preset list | show <id> | bake <motionId>
  studio [--root projects] [--port 5180] [--open]   the standalone app: home page + editor for every project
  review [--port 5180] [--open]    open the studio straight on this project
`;

function ok(verb: string, l: Loaded | null, data: Out): Out { return { ok: true, verb, rev: l?.project.meta.rev, ...data }; }

function renderDir(l: Loaded, sub = '') {
  const d = join(l.dir, 'renders', sub);
  mkdirSync(d, { recursive: true });
  return d;
}

function counts(fs: Finding[]) {
  return { error: fs.filter((f) => f.severity === 'error').length, warn: fs.filter((f) => f.severity === 'warn').length, info: fs.filter((f) => f.severity === 'info').length };
}

async function runLint(l: Loaded, a: Args) {
  const images = await loadAssets(l.project, l.dir).catch(() => new Map());
  const rules = str(a, 'rule')?.split(',');
  const { bestBake, hasAnyBake } = await import('../render/webcache.js');
  const webBake = (ly: import('../schema/types.js').Layer, fps: number) => bestBake(l.dir, ly, fps)?.meta ?? (hasAnyBake(l.dir, ly.id) ? { duration: 0, fps, network: [], stale: true } : null);
  return lint(l.project, { measurer: nodeMeasurer(), glyphs: nodeGlyphText(), dir: l.dir, imageSize: imageSizer(images), rules, formatId: str(a, 'format'), webBake });
}

const RES: Record<string, number> = { '480p': 854, '720p': 1280, '1080p': 1920, '1440p': 2560, '4k': 3840, '2160p': 3840 };

function widthFor(l: Loaded, a: Args): number | undefined {
  const w = num(a, 'width');
  if (w) return w;
  const r = str(a, 'res');
  if (!r) return undefined;
  const fmt = l.project.formats.find((f) => f.id === str(a, 'format')) ?? l.project.formats[0];
  const long = RES[r.toLowerCase()];
  if (!long) throw new CliError(`unknown --res ${r} (${Object.keys(RES).join(', ')})`);
  // --res names the long edge class: 4k = 3840 wide for landscape, 2160 wide for portrait.
  return fmt.w >= fmt.h ? long : Math.round((long * 9) / 16);
}

async function main(argv: string[]): Promise<Out> {
  process.env.ANIMAGEN_ROOT ??= join(dirname(fileURLToPath(import.meta.url)), '..');
  const a = parseArgs(argv);
  const [verb, sub, ...rest] = a._;
  const projectDir = str(a, 'project', '.')!;
  const who = str(a, 'who', 'claude')!;
  if (!verb || a.help) return { ok: true, verb: 'help', help: HELP };

  switch (verb) {
    case 'init': {
      const dir = resolve(sub ?? projectDir);
      if (existsSync(join(dir, 'project.json'))) throw new CliError(`${dir} already has a project.json`, 'E_EXISTS');
      const id = basename(dir).replace(/[^A-Za-z0-9_.-]/g, '_').replace(/^[^A-Za-z]/, 'p');
      const p = newProject({ id, title: str(a, 'title', basename(dir))!, aspect: str(a, 'aspect'), fps: num(a, 'fps'), mode: str(a, 'mode') as 'gated' | 'autopilot' | undefined });
      create(dir, p);
      for (const d of ['assets', 'audio', 'refs', 'renders']) mkdirSync(join(dir, d), { recursive: true });
      return { ok: true, verb, rev: 1, project: join(dir, 'project.json') };
    }
    case 'studio': {
      // The standalone app: home page + editor for every project under --root.
      const { startStudio } = await import('../studio/server.js');
      const here = dirname(fileURLToPath(import.meta.url));
      const root = resolve(str(a, 'root') ?? (existsSync(resolve('projects')) ? 'projects' : join(here, '..', 'projects')));
      // A long-running app: record anything that would kill it (with memory at the time) in
      // ~/.animagen/studio.log, and keep serving instead of vanishing without a word.
      const { studioLog } = await import('../studio/log.js');
      process.on('uncaughtException', (e) => { studioLog(`uncaught: ${e.stack ?? e}`); process.stderr.write(`Studio error (kept running): ${e.message}\n`); });
      process.on('unhandledRejection', (e) => { studioLog(`unhandled rejection: ${(e as Error)?.stack ?? e}`); });
      const url = await startStudio({ root, port: num(a, 'port', 5180) });
      studioLog(`started ${url} (root ${root})`);
      if (a.open) openBrowser(url);
      if (a.json) process.stdout.write(JSON.stringify({ ok: true, verb, url, root }) + '\n');
      else process.stdout.write(`AnimaGen Studio: ${url}\nprojects folder: ${root}\n(ctrl+c to stop)\n`);
      await new Promise(() => {});
      return {};
    }
    case 'generate': {
      // Idea -> finished project, headless (the same pipeline as Studio's "Generate").
      const planFile = str(a, 'plan');
      const idea = [sub, ...rest].filter(Boolean).join(' ') || str(a, 'idea') || (planFile ? 'from plan' : '');
      if (!idea) throw new CliError('generate "<idea>" [--brain claude|local|noai] [--seconds 60] [--aspect 16x9] [--palette vivid] [--no-voice] [--no-captions] [--plan-only] [--plan plan.json] [--out projects/<name>]');
      const { makePlan } = await import('../gen/brains.js');
      const { skeleton, buildScenes } = await import('../gen/build.js');
      const { resolvePlan } = await import('../gen/resolve.js');
      const brain = (str(a, 'brain', 'claude') as 'claude' | 'local' | 'noai');
      const { parseLength } = await import('../gen/length.js');
      const L = parseLength(str(a, 'length') ?? num(a, 'seconds') ?? 60);
      const seconds = L.seconds;
      const o = { idea, brain, seconds, length: L.note, palette: str(a, 'look') ?? str(a, 'palette', 'auto')!, voice: !a['no-voice'], captions: !a['no-captions'], voiceName: str(a, 'voice', 'af_heart'), music: a['no-music'] || str(a, 'mood') === 'off' ? false : (str(a, 'mood') ?? true), sfx: !a['no-sfx'], presenter: false };
      const say = (m: string) => { if (!a.json) process.stderr.write(`${m}
`); };
      const { normalizePlan } = await import('../gen/plan.js');
      const { stopLocal } = await import('../gen/brains.js');
      const { presenterSpec, channelProfile, withOutro, installExtras, installPlanImages } = await import('../gen/extras.js');
      const host = presenterSpec(str(a, 'presenter'), idea);
      const channel = channelProfile(str(a, 'channel'));
      let plan = planFile ? normalizePlan(JSON.parse(readFileSync(resolve(planFile), 'utf8')).plan ?? JSON.parse(readFileSync(resolve(planFile), 'utf8')), 'Video') : await makePlan(brain, { idea, seconds, lengthNote: L.note, presenter: !!host, model: str(a, 'model'), review: str(a, 'review') !== 'off', designer: str(a, 'designer') === 'claude' }, (m) => say(m));
      if (brain === 'local') stopLocal(); // free the ~5 GB model before the voice and render work
      if (a['plan-only']) return { ok: true, verb, plan };
      const slugged = plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
      let dir = resolve(str(a, 'out') ?? join('projects', slugged));
      for (let i = 2; existsSync(join(dir, 'project.json')) && !str(a, 'out'); i++) dir = resolve(join('projects', `${slugged}-${i}`));
      const p0 = newProject({ id: basename(dir).replace(/[^A-Za-z0-9_.-]/g, '_'), title: plan.title, aspect: str(a, 'aspect'), fps: num(a, 'fps'), mode: 'autopilot' });
      p0.extensions = { generator: { idea, options: { ...o, aspect: str(a, 'aspect', '16x9'), fps: num(a, 'fps', 30) }, plan, status: 'plan' } };
      create(dir, p0);
      for (const d of ['assets', 'audio', 'refs', 'renders']) mkdirSync(join(dir, d), { recursive: true });
      let l = load(dir);
      // The presenter (project.characters.host) and the channel end screen, before the voice.
      const ex = installExtras(l, { presenter: host, channel }, who);
      l = ex.loaded;
      // Screenshots named by "screen" diagrams, relative to the plan file.
      const pi = installPlanImages(l, plan, planFile ? dirname(resolve(planFile)) : process.cwd(), who);
      l = pi.loaded;
      if (pi.plan !== plan) { plan = pi.plan; l = patchProject(l, [{ op: 'replace', path: '/extensions/generator/plan', value: plan }], { who }).loaded; }
      if (ex.channel) {
        plan = withOutro(plan, ex.channel, str(a, 'aspect', '16x9') === '9x16');
        l = patchProject(l, [{ op: 'replace', path: '/extensions/generator/plan', value: plan }], { who }).loaded;
      }
      Object.assign(o, { presenter: !!host });
      l = save(l, skeleton(l.project, plan, o, l.dir), who, 'patch', 'generated skeleton');
      const graphics = resolvePlan(plan, { online: !a.offline });
      if (o.voice) { say('Recording the narration…'); l = voiceover(l, { fit: true, voice: o.voiceName }, { who }).loaded; }
      const resolved = await graphics;
      say('Animating the scenes…');
      l = save(l, buildScenes(l.project, plan, resolved, o), who, 'patch', 'generated scenes');
      if (o.voice && o.captions) l = captions(l, { maxWords: 4 }, { who }).loaded;
      if (!a['no-music'] || !a['no-sfx']) {
        const { designSound, withDesign } = await import('../sound/design.js');
        const music = a['no-music'] || str(a, 'mood') === 'off' ? false : (str(a, 'mood') ?? true);
        const d = designSound(l.project, l.dir, { music, sfx: !a['no-sfx'] });
        l = patchProject(l, [{ op: 'add', path: '/audio', value: withDesign(l.project, d, { music: music !== false, sfx: !a['no-sfx'] }) }], { who }).loaded;
      }
      const counts: Record<string, number> = {};
      for (const r of resolved.values()) counts[r.source] = (counts[r.source] ?? 0) + 1;
      return ok(verb, l, { project: dir, title: plan.title, scenes: plan.scenes.length, seconds: +(l.project.scenes.reduce((n, s) => n + s.durationFrames, 0) / l.project.timebase.fps).toFixed(1), graphics: counts, plan });
    }
    case 'character': {
      // Mascots / presenters: the library, the creator's building blocks, and putting one in a video.
      const lib = await import('../character/library.js');
      const ch = await import('../core/character.js');
      const usage = 'character list | parts | show <id> | random [--seed n] [--save] | create --body bean --species cat --color "#5b8cff" [--name N] [...] | peeps [--head short2 --skin edb98a --clothing 8fa7df --accessories glasses --name N] | import <picture> [--name N] | reference <picture> [--brain claude|noai] [--name N] | delete <id> | add <id> [--scene s01|--all] [--as host] [--x 0 --y 300 --h 420] | sheet <id> [--out file.png]';
      if (!sub || sub === 'list') return { ok: true, verb, characters: lib.listLibrary().map((c) => ({ id: c.id, name: c.spec.name, kind: c.spec.kind, starter: c.starter })) };
      if (sub === 'parts') return { ok: true, verb, bodies: ch.BODIES, species: ch.SPECIES, eyes: ch.EYES, hair: ch.HAIR, accessories: ch.ACCESSORIES, expressions: ch.EXPRESSION_NAMES, gestures: ch.GESTURES.map((g) => `char.${g}`) };
      if (sub === 'show') { const s = lib.getCharacter(rest[0] ?? ''); if (!s) throw new CliError(`no character "${rest[0]}"`); return { ok: true, verb, id: rest[0], spec: s }; }
      if (sub === 'delete') { lib.deleteCharacter(rest[0] ?? ''); return { ok: true, verb, deleted: rest[0] }; }
      let made: { id: string; spec: CharacterSpecT } | undefined;
      if (sub === 'random') { const spec = lib.randomCharacter(num(a, 'seed', Date.now())); made = { id: a.save ? lib.saveCharacter(spec) : '', spec }; }
      if (sub === 'create') {
        const spec = lib.normalizeCharacter({ name: str(a, 'name', 'Mascot'), body: str(a, 'body'), species: str(a, 'species'), eyes: str(a, 'eyes'), hair: str(a, 'hair'), accessories: str(a, 'accessories')?.split(',').map((x) => x.trim()), render: str(a, 'render'), colors: { body: str(a, 'color'), belly: str(a, 'belly'), accent: str(a, 'accent'), hair: str(a, 'hair-color'), skin: str(a, 'skin') } });
        made = { id: lib.saveCharacter(spec, str(a, 'id')), spec };
      }
      if (sub === 'peeps') made = await lib.fetchPeeps({ head: str(a, 'head'), skin: str(a, 'skin'), clothing: str(a, 'clothing'), accessories: str(a, 'accessories'), facialHair: str(a, 'facial-hair'), seed: str(a, 'seed'), name: str(a, 'name') });
      if (sub === 'import') { if (!rest[0]) throw new CliError('character import <picture.png|svg>'); made = await lib.importImage(resolve(rest[0]), str(a, 'name')); }
      if (sub === 'reference') {
        if (!rest[0]) throw new CliError('character reference <picture> [--brain claude|noai]');
        const spec = await lib.characterFromReference(resolve(rest[0]), (str(a, 'brain', 'claude') as 'claude' | 'noai'), (m) => { if (!a.json) process.stderr.write(`${m}\n`); });
        if (str(a, 'name')) spec.name = str(a, 'name');
        made = { id: lib.saveCharacter(spec), spec };
      }
      if (made) return { ok: true, verb, action: sub, ...made };
      if (sub === 'sheet') {
        const spec = lib.getCharacter(rest[0] ?? '');
        if (!spec) throw new CliError(`no character "${rest[0]}"`);
        const { characterSheet } = await import('../character/sheet.js');
        const out = resolve(str(a, 'out') ?? `character-${rest[0]}.png`);
        await characterSheet(spec, out);
        return { ok: true, verb, file: out };
      }
      if (sub === 'add') {
        // Puts a library character into this project and onto one scene (or all of them).
        const l = load(projectDir);
        const spec = lib.getCharacter(rest[0] ?? '');
        if (!spec) throw new CliError(`no character "${rest[0]}" (character list)`);
        const cid = str(a, 'as', lib.safeId(rest[0]!).replace(/-/g, '_'));
        const ops = lib.installOps(l.project, l.dir, cid!, spec);
        const fmt = l.project.formats[0];
        const scenes = a.all ? l.project.scenes : l.project.scenes.filter((s) => s.id === str(a, 'scene', l.project.scenes[0]?.id));
        if (!scenes.length) throw new CliError('no such scene');
        for (const s of scenes) ops.push({ op: 'add', path: `/scenes/${s.id}/layers/-`, value: { id: `${s.id}_${cid}`, type: 'character', name: spec.name ?? cid!, anchor: 'center', props: { character: cid, h: num(a, 'h', Math.round(fmt.h * 0.42)), x: num(a, 'x', Math.round(fmt.w * 0.3)), y: num(a, 'y', Math.round(fmt.h * 0.36)), expression: 'happy', talk: 1 } } });
        const res = patchProject(l, ops, { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
        return ok(verb, res.loaded, { action: 'add', character: cid, scenes: scenes.map((s) => s.id) });
      }
      throw new CliError(usage);
    }
    case 'channel': {
      // Channel profiles for end screens and upload kits (saved once, reused for every video).
      const ch = { ...(await import('../gen/channels.js')), ...(await import('../gen/outro.js')) };
      if (!sub || sub === 'list') return { ok: true, verb, channels: ch.listChannels() };
      if (sub === 'show') { const p = ch.getChannel(rest[0] ?? ''); if (!p) throw new CliError(`no channel "${rest[0]}"`); return { ok: true, verb, id: rest[0], profile: p }; }
      if (sub === 'delete') { ch.deleteChannel(rest[0] ?? ''); return { ok: true, verb, deleted: rest[0] }; }
      if (sub === 'save') {
        const name = str(a, 'name');
        if (!name) throw new CliError('channel save --name "My Channel" [--tagline T] [--logo logo.png] [--cta Subscribe] [--youtube @me --tiktok @me --instagram @me --x @me --website example.com ...] [--watch-next off]');
        const links = ch.PLATFORMS.filter((p) => str(a, p)).map((p) => ({ platform: p, handle: str(a, p)! }));
        const id = ch.saveChannel({ name, tagline: str(a, 'tagline'), cta: str(a, 'cta'), outroLine: str(a, 'line'), links, watchNext: str(a, 'watch-next') !== 'off' }, str(a, 'id'), str(a, 'logo') ? resolve(str(a, 'logo')!) : undefined);
        return { ok: true, verb, id, profile: ch.getChannel(id) };
      }
      throw new CliError('channel list | show <id> | save --name N [...] | delete <id>');
    }
    case 'graphics': {
      // The built-in procedural illustration library.
      const { GRAPHICS } = await import('../gen/graphics.js');
      if (!sub || sub === 'list') return { ok: true, verb, graphics: Object.entries(GRAPHICS).map(([name, g]) => ({ name, tags: g.tags })) };
      if (sub === 'sheet') {
        const { sheet } = await import('../gen/sheet.js');
        const out = resolve(str(a, 'out') ?? 'graphics-sheet.png');
        await sheet(out, str(a, 'palette', 'vivid'));
        return { ok: true, verb, file: out };
      }
      throw new CliError('graphics list | sheet [--palette vivid|sunset|clean|neon] [--out file.png]');
    }
    case 'schema': {
      return { ok: true, verb, schema: JSON.parse(readFileSync(new URL('./project.schema.json', import.meta.url), 'utf8')) };
    }
    case 'check': {
      // An exported video file, measured: loudness, peaks, dropouts, freezes, black, flashing.
      const file = sub && /\.(mp4|mov|webm|mkv|m4v)$/i.test(sub) ? resolve(sub) : null;
      if (!file) throw new CliError('check <video.mp4> [--platform youtube|shorts|tiktok|reels|podcast|broadcast] [--target -14]');
      const { checkVideo } = await import('../render/check.js');
      const r = await checkVideo(file, { platform: str(a, 'platform'), target: num(a, 'target') });
      const counts = { error: r.findings.filter((f) => f.severity === 'error').length, warn: r.findings.filter((f) => f.severity === 'warn').length };
      if (!a.json) for (const f of r.findings) process.stderr.write(`${f.severity.padEnd(5)} ${f.code}${f.at ? ` ${f.at[0]}-${f.at[1]}s` : ''}: ${f.message}\n`);
      return { ok: true, verb, counts, ...r };
    }
    case 'sounds': {
      // The sound library: built-in effects and music moods, plus openly licensed sounds online.
      const lib = await import('../sound/library.js');
      if (!sub || sub === 'list') return { ok: true, verb, sfx: lib.sfxCatalog(), moods: lib.moodCatalog() };
      if (sub === 'render') {
        const id = rest[0];
        if (!id) throw new CliError('sounds render <id> [--variant n] [--out file.wav]');
        const f = lib.sfxFile(id, num(a, 'variant', 0));
        const out = str(a, 'out');
        if (out) { const { copyFileSync } = await import('node:fs'); copyFileSync(f, resolve(out)); }
        return { ok: true, verb, file: out ? resolve(out) : f };
      }
      if (sub === 'search') {
        const q = rest.join(' ');
        if (!q) throw new CliError('sounds search "<words>" [--music|--sfx]');
        return { ok: true, verb, results: await lib.searchOnline(q, { kind: a.music ? 'music' : a.sfx ? 'sound_effect' : undefined }) };
      }
      if (sub === 'add') {
        // A sound onto the project's timeline: a built-in effect id, or ov:<openverse id>.
        const id = rest[0];
        if (!id) throw new CliError('sounds add <id|ov:ID> --at <frame|12.5s> [--lane sfx|music|name] [--gain -18] [--variant n]');
        const lp = load(projectDir);
        const pfps = lp.project.timebase.fps;
        const atRaw = str(a, 'at', '0')!;
        const startFrame = atRaw.endsWith('s') ? Math.round(parseFloat(atRaw) * pfps) : Math.round(Number(atRaw));
        let path: string, name: string, source: Record<string, string> = {};
        if (id.startsWith('ov:')) {
          const r = await fetch(`https://api.openverse.org/v1/audio/${encodeURIComponent(id.slice(3))}/`, { headers: { 'user-agent': 'AnimaGen/1.0' } });
          if (!r.ok) throw new CliError(`Openverse: no sound ${id.slice(3)} (HTTP ${r.status})`);
          const x = await r.json() as Record<string, string>;
          const s = { id: x.id, title: x.title, creator: x.creator, license: `CC ${String(x.license).toUpperCase()}`, url: x.url, foreignUrl: x.foreign_landing_url };
          path = await lib.fetchOnline(lp.dir, s);
          name = s.title;
          source = { library: 'openverse', id: s.id, license: s.license, credit: `${s.title}${s.creator ? ` by ${s.creator}` : ''} (${s.license})`, url: s.foreignUrl ?? s.url };
        } else {
          const { SFX } = await import('../sound/sfx.js');
          if (!SFX[id]) throw new CliError(`unknown sound "${id}" (animagen sounds list)`);
          const { copyFileSync } = await import('node:fs');
          const v = num(a, 'variant', 0)!;
          path = `audio/sfx/${id}-v${v}.wav`;
          mkdirSync(join(lp.dir, 'audio', 'sfx'), { recursive: true });
          if (!existsSync(join(lp.dir, path))) copyFileSync(lib.sfxFile(id, v), join(lp.dir, path));
          name = SFX[id].name;
          source = { library: 'animagen', id: `sfx/${id}`, license: 'Made by AnimaGen (yours to use)' };
        }
        const lane = str(a, 'lane') ?? (id.startsWith('ov:') && a.music ? 'music' : 'sfx');
        const existing = lp.project.audio?.tracks ?? [];
        let n = existing.length + 1; while (existing.some((c) => c.id === `${lane}${n}`)) n++;
        const clip = { id: `${lane}${n}`, lane, name, path, startFrame, gainDb: num(a, 'gain', lane === 'music' ? -16 : -14), ...(lane === 'music' ? { duck: true, fadeIn: 1 } : {}), source };
        const op = lp.project.audio ? { op: 'add' as const, path: '/audio/tracks/-', value: clip } : { op: 'add' as const, path: '/audio', value: { tracks: [clip] } };
        const res = patchProject(lp, [op], { who, expectRev: num(a, 'expect-rev') });
        return ok(verb, res.loaded, { clip });
      }
      throw new CliError('sounds list | render <id> | search "<words>" | add <id|ov:ID> --at <when>');
    }
    case 'reverse': {
      const { reverseCommand } = await import('../reverse/cli.js');
      return reverseCommand(sub, rest, a);
    }
    case 'brand': {
      const { brandFromSite } = await import('../gen/brand.js');
      if (!sub) throw new CliError('brand <website> [--apply --project dir]');
      const kit = await brandFromSite(sub);
      if (!a.apply) return { ok: true, verb, ...kit };
      // Put the brand on the project: its colours and fonts become the palette tokens.
      const lp = load(projectDir);
      const cur = (lp.project.tokens ?? {}) as Record<string, Record<string, unknown>>;
      const next = { ...cur, color: { ...(cur.color ?? {}), ...(kit.tokens.color as object) }, ...(kit.tokens.type ? { type: { ...(cur.type ?? {}), family: { ...((cur.type?.family as object) ?? {}), ...((kit.tokens.type as { family: object }).family) } } } : {}) };
      const res = patchProject(lp, [{ op: 'add', path: '/tokens', value: next }], { who, expectRev: num(a, 'expect-rev') });
      return ok(verb, res.loaded, { ...kit, applied: true });
    }
  }

  // Which renderer web layers get on this machine: no project needed (setup.ps1 -Web asks this).
  if (verb === 'web' && sub === 'gpu') return ok(verb, null, await webGpu(str(a, 'web-gpu')));

  const l = load(projectDir);
  const fps = l.project.timebase.fps;

  switch (verb) {
    case 'validate': {
      const f = validateSchema(l.project);
      const all = f.length ? f : [...validateIds(l.project), ...validateWeb(l.project, l.dir, existsSync), ...prepare(l.project).errors.map((m) => ({ code: 'motion-invalid', severity: 'error' as const, category: 'motion' as const, message: m }))];
      return ok(verb, l, { valid: all.length === 0, findings: all });
    }
    case 'lint': {
      const findings = await runLint(l, a);
      return ok(verb, l, { counts: counts(findings), findings });
    }
    case 'inspect': {
      const frame = num(a, 'frame', 0)!;
      const prep = prepare(l.project, { measurer: nodeMeasurer(), formatId: str(a, 'format') });
      const fs = evaluate(prep, frame);
      const ps = sceneAt(prep, fs.frame);
      const images = await loadAssets(l.project, l.dir);
      const W = prep.format.w, H = prep.format.h;
      const boxes = screenBoxes(fs.current, W, H, nodeMeasurer(), imageSizer(images)).map((b) => ({
        id: b.id, type: b.type, role: b.role, box: b.box.map((v) => Math.round(v)), cell: cellAt(b.box[0] + b.box[2] / 2, b.box[1] + b.box[3] / 2, W, H),
        opacity: +b.opacity.toFixed(3), props: Object.fromEntries(Object.entries(b.props).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])),
      }));
      const active = [...ps.expansions.values()].filter(({ exp }) => exp.span[0] <= fs.current.local && fs.current.local < exp.span[1]).map(({ motion, exp }) => ({ id: motion.id, preset: motion.preset, target: motion.target, span: exp.span }));
      return ok(verb, l, { frame: fs.frame, time: +(fs.frame / fps).toFixed(3), scene: ps.scene.id, local: fs.current.local, camera: fs.current.camera, transition: fs.transition ? { preset: fs.transition.preset, progress: +fs.transition.progress.toFixed(3), outgoingScene: fs.transition.outgoing.sceneId, outgoingCamera: fs.transition.outgoing.camera } : undefined, activeMotions: active, layers: boxes });
    }
    case 'estimate': {
      const tokens = Tokens.from(l.project.tokens as Record<string, unknown>);
      const wpm = Number(tokens.resolve(l.project.brief?.wpm ?? '{pace.wpm}'));
      const beats = (l.project.story?.beats ?? []).map((b) => {
        const words = (b.vo ?? '').split(/\s+/).filter(Boolean).length;
        const sec = (words / wpm) * 60;
        return { id: b.id, words, voSec: +sec.toFixed(2), estFrames: b.estFrames, voFrames: Math.ceil(sec * fps) };
      });
      const scenes = l.project.scenes.map((s) => {
        const words = (s.beatIds ?? []).reduce((n, id) => n + (beats.find((b) => b.id === id)?.words ?? 0), 0);
        const need = (words / wpm) * 60;
        return { id: s.id, durationSec: +(s.durationFrames / fps).toFixed(2), voWords: words, voSec: +need.toFixed(2), overrun: need > s.durationFrames / fps };
      });
      const total = l.project.scenes.reduce((n, s) => n + s.durationFrames, 0) / fps;
      return ok(verb, l, { wpm, totalSec: +total.toFixed(2), targetSec: l.project.brief?.durationTargetSec, beats, scenes });
    }
    case 'still': {
      const at = str(a, 'at') ?? '0';
      const frames = at.split(',').map((s) => (s.trim().endsWith('s') ? Math.round(parseFloat(s) * fps) : parseInt(s, 10)));
      const web = await bakeFor(l, { scale: num(a, 'scale', 0.5)!, formatId: str(a, 'format'), range: [Math.min(...frames), Math.max(...frames) + 1], gpu: str(a, 'web-gpu'), progress: !!a.progress, json: !!a.json });
      const r = await makeRenderer(l.project, l.dir, { formatId: str(a, 'format'), scale: num(a, 'scale', 0.5) });
      const overlay = new Set((str(a, 'overlay') ?? '').split(',').filter(Boolean));
      const dir = str(a, 'out') ? resolve(str(a, 'out')!) : renderDir(l, 'stills');
      mkdirSync(dir, { recursive: true });
      const files: string[] = [];
      const mb = str(a, 'motion-blur') === 'on' ? mbFromTokens(r.prep) : null;
      for (const f of frames) {
        if (mb) {
          const { data } = r.renderBuffer(f, mb);
          const img = r.ctx.createImageData(r.outW, r.outH);
          img.data.set(data);
          r.ctx.putImageData(img, 0, 0);
        } else r.render(f);
        if (overlay.size) drawOverlays(r, f, overlay);
        const file = join(dir, `f${String(f).padStart(5, '0')}${overlay.size ? '-' + [...overlay].join('-') : ''}.png`);
        writeFileSync(file, r.canvas.toBuffer('image/png'));
        files.push(file);
      }
      return ok(verb, l, { files, width: r.outW, height: r.outH, web });
    }
    case 'board': {
      const stage = str(a, 'stage', 'storyboard')!;
      const r = await makeRenderer(l.project, l.dir, { formatId: str(a, 'format'), scale: 0.5 });
      const starts = r.prep.scenes.map((s) => s.start);
      let panels: Panel[];
      if (stage === 'look') {
        panels = (l.project.lookframes ?? []).map((lf) => {
          const i = l.project.scenes.findIndex((s) => s.id === lf.sceneId);
          return { frame: (starts[i] ?? 0) + lf.frame, title: `${lf.id} (${lf.sceneId})`, lines: [lf.note ?? ''] };
        });
      } else {
        panels = l.project.scenes.flatMap((s, i) => (s.storyboard?.keyframes ?? []).map((k) => ({
          frame: starts[i] + k.frame, title: `${s.id} · ${k.title}`,
          lines: [k.reads ? `reads: ${k.reads}` : '', k.sound ? `sound: ${k.sound}` : '', k.status ? `status: ${k.status}` : ''].filter(Boolean),
        })));
      }
      if (!panels.length) throw new CliError(stage === 'look' ? 'no lookframes in the project' : 'no storyboard keyframes in any scene', 'E_EMPTY');
      const file = join(renderDir(l), `board-${stage}.png`);
      writeFileSync(file, contactSheet(r, panels, { heading: `${l.project.meta.title} — ${stage} board (rev ${l.project.meta.rev})` }));
      return ok(verb, l, { file, panels: panels.map((p, i) => ({ n: i + 1, frame: p.frame, title: p.title })) });
    }
    case 'sheet': {
      const r = await makeRenderer(l.project, l.dir, { formatId: str(a, 'format'), scale: 0.5 });
      const d = Math.round(0.2 * fps);
      const panels: Panel[] = [];
      r.prep.scenes.forEach((ps, i) => {
        const s = ps.scene;
        if (i > 0) for (const off of [-d, 0, d]) panels.push({ frame: Math.max(0, ps.start + off), title: `cut ${r.prep.scenes[i - 1].scene.id}→${s.id} ${off >= 0 ? '+' : ''}${(off / fps).toFixed(1)}s`, lines: [s.transitionIn?.preset ?? 'cut'] });
        panels.push({ frame: ps.start + Math.min(2, s.durationFrames - 1), title: `${s.id} start`, lines: [s.name ?? ''] });
        panels.push({ frame: ps.start + Math.floor(s.durationFrames / 2), title: `${s.id} mid`, lines: [] });
      });
      const last = r.prep.total - 1;
      panels.push({ frame: last, title: 'final frame', lines: [] });
      const file = join(renderDir(l), 'sheet-review.png');
      writeFileSync(file, contactSheet(r, panels, { cols: 5, thumbW: 384, heading: `${l.project.meta.title} — review sheet (rev ${l.project.meta.rev})` }));
      return ok(verb, l, { file, panels: panels.length });
    }
    case 'animatic': {
      const prep = prepare(l.project);
      const map: number[] = [];
      for (const ps of prep.scenes) {
        const kfs = [...(ps.scene.storyboard?.keyframes ?? [])].sort((x, y) => x.frame - y.frame);
        for (let t = 0; t < ps.scene.durationFrames; t++) {
          let src = kfs.length ? kfs[0].frame : Math.floor(ps.scene.durationFrames / 2);
          for (const k of kfs) if (k.frame <= t) src = k.frame;
          map.push(ps.start + src);
        }
      }
      const out = str(a, 'out') ?? join(renderDir(l), 'animatic.mp4');
      await bakeFor(l, { scale: scaleFor(l.project, num(a, 'width', 960), undefined, 0.5), gpu: str(a, 'web-gpu'), json: !!a.json });
      const res = await exportVideo({ project: l.project, dir: l.dir, out, quality: 'draft', width: num(a, 'width', 960), frameMap: map, encoder: 'x264' });
      return ok(verb, l, { ...res, note: 'stills held per storyboard keyframe; audio is added by render, not the animatic, in Phase 1' });
    }
    case 'render': {
      const quality = (str(a, 'quality', 'draft') as 'draft' | 'final');
      if (quality === 'final' && !a.force) {
        const f = await runLint(l, a);
        const errs = f.filter((x) => x.severity === 'error');
        if (errs.length) throw Object.assign(new CliError(`final render blocked by ${errs.length} lint error(s); fix them or pass --force`, 'E_LINT'), { findings: errs });
      }
      const range = str(a, 'range')?.split(':').map(Number) as [number, number] | undefined;
      const alpha = str(a, 'alpha') as 'prores' | 'webm' | 'png' | undefined;
      if (alpha && !['prores', 'webm', 'png'].includes(alpha)) throw new CliError('--alpha prores|webm|png');
      const ext = alpha === 'webm' ? 'webm' : alpha ? 'mov' : 'mp4';
      const out = str(a, 'out') ?? join(renderDir(l), `${quality}${alpha ? '-overlay' : ''}${range ? `-${range[0]}-${range[1]}` : ''}.${ext}`);
      // Final renders are normalised to -14 LUFS (YouTube/TikTok/Reels) unless told otherwise.
      const loudFlag = str(a, 'loudness');
      const loudness = loudFlag === 'off' ? undefined : loudFlag !== undefined ? Number(loudFlag) : quality === 'final' ? -14 : undefined;
      const t0 = Date.now();
      let last = 0;
      const mbFlag = str(a, 'motion-blur');
      const motionBlur = mbFlag ? mbFlag !== 'off' : quality === 'final';
      // Web layers are baked by a headless browser first; the export then draws their frames.
      const web = await bakeFor(l, { scale: scaleFor(l.project, widthFor(l, a), str(a, 'format'), quality === 'draft' ? 2 / 3 : 1), formatId: str(a, 'format'), range, gpu: str(a, 'web-gpu'), progress: !!a.progress, json: !!a.json });
      const res = await exportVideo({
        project: l.project, dir: l.dir, out, quality, formatId: str(a, 'format'), width: widthFor(l, a), range,
        audio: !a['no-audio'], workers: num(a, 'workers'), fps: num(a, 'fps'), motionBlur, loudness, alpha,
        // --progress: machine-readable "@progress done total" lines on stderr (Studio's job bar).
        onProgress: a.progress ? (d, n) => { if (d === n || Date.now() - last > 250) { last = Date.now(); process.stderr.write(`@progress ${d} ${n}\n`); } }
          : a.json ? undefined : (d, n) => { if (Date.now() - last > 500) { last = Date.now(); process.stderr.write(`\r  rendering ${d}/${n}`); } },
      });
      if (!a.json) process.stderr.write('\n');
      // A caption file travels with every final render, for platforms that take one.
      let subtitles: string | undefined;
      if (quality === 'final' && !range && l.project.cues?.words?.length) {
        const { captionCues, toSrt } = await import('../render/subtitles.js');
        subtitles = out.replace(/\.[a-z0-9]+$/i, '.srt');
        writeFileSync(subtitles, toSrt(captionCues(l.project)));
      }
      return ok(verb, l, { ...res, web, subtitles, loudness, wallSec: +((Date.now() - t0) / 1000).toFixed(2), realtime: +((res.frames / res.fps) / res.seconds).toFixed(2) });
    }
    case 'rebuild': {
      // Re-composes every scene of a generated video from its plan with the current generator,
      // keeping the voice, scene timing, sound and characters (no new voiceover needed).
      const g = (l.project.extensions as { generator?: { plan?: unknown; options?: Record<string, unknown> } } | undefined)?.generator;
      if (!g?.plan) throw new CliError('rebuild needs a video generated from an idea (no plan stored in this project)');
      const { normalizePlan } = await import('../gen/plan.js');
      const { buildScenes } = await import('../gen/build.js');
      const { resolvePlan } = await import('../gen/resolve.js');
      const plan = normalizePlan(g.plan, l.project.meta.title);
      const resolved = await resolvePlan(plan, { online: !a.offline });
      const opts = { palette: 'vivid', voice: true, captions: true, brain: 'claude', idea: '', ...(g.options ?? {}), presenter: !!l.project.characters?.host } as Parameters<typeof buildScenes>[3];
      if (plan.scenes.length !== l.project.scenes.length) throw new CliError(`the plan has ${plan.scenes.length} scenes but the video has ${l.project.scenes.length}; regenerate it instead`);
      const built = buildScenes(l.project, plan, resolved, opts);
      (built.extensions as { generator: { plan: unknown } }).generator.plan = plan;
      let out = save(l, built, who, 'patch', 'rebuilt scenes from the plan');
      if (opts.voice && opts.captions && out.project.cues?.words?.length) out = captions(out, { maxWords: 4, position: 'bottom' }, { who }).loaded;
      return ok(verb, out, { scenes: plan.scenes.length });
    }
    case 'web': {
      if (sub === 'new') {
        const name = rest[0];
        if (!name) throw new CliError('web new <name> [--scene id] [--size WxH] [--force]');
        const r = webNew(l, name, { scene: str(a, 'scene'), size: str(a, 'size'), who, expectRev: num(a, 'expect-rev'), force: !!a.force });
        return ok(verb, r.loaded, { layer: r.layer, file: r.file });
      }
      if (sub === 'bake') {
        const fmtScale = scaleFor(l.project, widthFor(l, a), str(a, 'format'), 2 / 3);
        const web = await bakeFor(l, { scale: num(a, 'scale') ?? fmtScale, formatId: str(a, 'format'), layer: str(a, 'layer'), force: !!a.force, gpu: str(a, 'web-gpu'), progress: !!a.progress, json: !!a.json });
        return ok(verb, l, { web: web ?? { renderer: null, gpu: null, layers: [] } });
      }
      if (sub === 'add') {
        if (!rest[0]) throw new CliError('web add <registry-name> [--vars k=v,k2=v2] [--scene id]');
        const r = await webAdd(l, rest[0], { scene: str(a, 'scene'), vars: str(a, 'vars'), who, expectRev: num(a, 'expect-rev') });
        return ok(verb, r.loaded, { layer: r.layer, files: r.files, credit: r.credit, pageDuration: r.pageDuration });
      }
      throw new CliError('web new <name> | web add <registry-name> [--vars k=v] | web bake [--layer id] [--force] [--web-gpu auto|on|off] | web gpu');
    }
    case 'publish': {
      // Upload kit per platform: video in the right shape and loudness, captions, thumbnail, title/description/tags.
      const { publishKit, KIT_PLATFORMS } = await import('../render/publish.js');
      const platforms = (str(a, 'platforms') ?? sub ?? 'youtube').split(',').map((x) => x.trim()).filter(Boolean);
      const quality = str(a, 'quality', 'draft') as 'draft' | 'final';
      // Baked once at full size: every platform's render draws from it.
      if (!a['no-video']) await bakeFor(l, { scale: 1, gpu: str(a, 'web-gpu'), json: !!a.json });
      const kit = await publishKit(l.dir, platforms, { quality, res: str(a, 'res'), video: !a['no-video'], onProgress: a.json ? undefined : (m) => process.stderr.write(`\r  ${m}`.padEnd(70)) });
      if (!a.json) process.stderr.write('\n');
      return ok(verb, l, { quality, kit, platforms: Object.keys(KIT_PLATFORMS) });
    }
    case 'reflow': {
      // The same video in another shape, as a new project beside this one.
      const { reflow } = await import('../gen/reflow.js');
      const aspect = str(a, 'aspect') ?? sub;
      if (!aspect) throw new CliError('reflow --aspect 16x9|9x16|1x1 [--out dir]');
      const r = await reflow(l.dir, aspect, str(a, 'out') ? resolve(str(a, 'out')!) : undefined);
      return ok(verb, l, r as unknown as Out);
    }
    case 'sound': {
      // sound design: music composed to the cut, effects spotted on the moments that matter.
      if (sub !== 'design' && sub !== 'clear') throw new CliError('sound design [--mood calm|curious|...] [--no-music] [--no-sfx] [--seed n] | sound clear');
      const { designSound, withDesign } = await import('../sound/design.js');
      if (sub === 'clear') {
        const tracks = (l.project.audio?.tracks ?? []).filter((c) => c.source?.library !== 'animagen');
        const res = patchProject(l, [{ op: 'add', path: '/audio', value: { ...(l.project.audio ?? {}), tracks } }], { who, expectRev: num(a, 'expect-rev') });
        return ok(verb, res.loaded, { action: 'clear', kept: tracks.length });
      }
      const music = a['no-music'] || str(a, 'mood') === 'off' ? false : (str(a, 'mood') ?? true);
      const d = designSound(l.project, l.dir, { music, sfx: !a['no-sfx'], seed: num(a, 'seed') });
      const audio = withDesign(l.project, d, { music: music !== false, sfx: !a['no-sfx'] });
      const res = patchProject(l, [{ op: 'add', path: '/audio', value: audio }], { who, expectRev: num(a, 'expect-rev') });
      return ok(verb, res.loaded, { action: 'design', mood: d.mood, bpm: d.bpm, clips: d.clips.length, sfx: d.sfx, levels: d.levels });
    }
    case 'subtitles': {
      const { captionCues, toSrt, toVtt } = await import('../render/subtitles.js');
      if (!l.project.cues?.words?.length) throw new CliError('no timed words: add a voiceover first (audio voiceover or audio align)', 'E_NO_WORDS');
      const cues = captionCues(l.project, { maxWords: num(a, 'max-words') });
      const fmt = str(a, 'format', 'both')!;
      const base = str(a, 'out') ?? join(renderDir(l), 'captions');
      const files: string[] = [];
      if (fmt !== 'vtt') { const f = `${base.replace(/\.(srt|vtt)$/i, '')}.srt`; writeFileSync(f, toSrt(cues)); files.push(f); }
      if (fmt !== 'srt') { const f = `${base.replace(/\.(srt|vtt)$/i, '')}.vtt`; writeFileSync(f, toVtt(cues)); files.push(f); }
      return ok(verb, l, { files, cues: cues.length });
    }
    case 'smooth': {
      const r = await makeRenderer(l.project, l.dir, { formatId: str(a, 'format'), scale: num(a, 'scale', 0.5) });
      const cuts = new Set(r.prep.scenes.map((s) => s.start));
      const step = fps / num(a, 'fps', fps)!;
      const mb = str(a, 'motion-blur') === 'on' ? { ...mbFromTokens(r.prep), frameStep: step } : null;
      const reports = [];
      const range = str(a, 'range');
      if (range) {
        const [x, y] = range.split(':').map(Number);
        reports.push({ scene: 'range', ...measureSmoothness(r, x, y, cuts, { step, mb }) });
      } else for (const ps of r.prep.scenes) reports.push({ scene: ps.scene.id, ...measureSmoothness(r, ps.start, ps.start + ps.scene.durationFrames, cuts, { step, mb }) });
      return ok(verb, l, { reports, note: 'R: <1 smooth, 1-1.5 ok, >1.5 stepping. jumps = sudden pops; holds = frozen frames inside motion.' });
    }
    case 'style': {
      if (!sub || sub === 'list') {
        return ok(verb, l, { current: l.project.style ?? null, sceneOverrides: l.project.scenes.filter((s) => s.style).map((s) => ({ scene: s.id, style: s.style })),
          kits: Object.values(KITS).map((k) => ({ id: k.id, description: k.description, params: Object.fromEntries(Object.entries(k.params).map(([pk, d]) => [pk, { default: d.default, ...(d.min !== undefined ? { min: d.min, max: d.max } : {}), ...(d.options ? { options: d.options } : {}), ...(d.description ? { description: d.description } : {}) }])) })) });
      }
      const scene = str(a, 'scene');
      const base = scene ? `/scenes/${scene}/style` : '/style';
      if (sub === 'clear') {
        const res = patchProject(l, [{ op: 'remove', path: base }], { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
        return ok(verb, res.loaded, { cleared: scene ?? 'project' });
      }
      if (sub === 'set') {
        const kit = rest[0];
        if (!kit || !KITS[kit]) throw new CliError(`style set <kit>: one of ${Object.keys(KITS).join(', ')}`);
        const params: Record<string, unknown> = {};
        for (const kv of (str(a, 'params') ?? '').split(',').filter(Boolean)) {
          const [k, ...v] = kv.split('=');
          const val = v.join('=');
          params[k.trim()] = /^-?\d+(\.\d+)?$/.test(val) ? Number(val) : val === 'true' ? true : val === 'false' ? false : val;
        }
        const res = patchProject(l, [{ op: 'add', path: base, value: { kit, ...(Object.keys(params).length ? { params } : {}) } }], { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
        return ok(verb, res.loaded, { style: { kit, params }, scope: scene ?? 'project', next: 'Check it: still --at <frames> or board.' });
      }
      throw new CliError('style list | set <kit> [--scene id] [--params k=v,k=v] | clear [--scene id]');
    }
    case 'audio': {
      const o = { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') };
      if (sub === 'voiceover') {
        const r = voiceover(l, { script: str(a, 'script'), voice: str(a, 'voice'), speed: num(a, 'speed'), fit: !!a.fit, startFrame: num(a, 'start-frame'), model: str(a, 'model') }, o);
        return ok(verb, r.loaded, { action: 'voiceover', ...r.out });
      }
      if (sub === 'align') {
        const file = str(a, 'file') ?? rest[0];
        if (!file) throw new CliError('audio align --file <voice.wav> [--script file|"text"] [--fit]');
        const r = alignRecording(l, { file, script: str(a, 'script'), startFrame: num(a, 'start-frame'), model: str(a, 'model'), fit: !!a.fit }, o);
        return ok(verb, r.loaded, { action: 'align', ...r.out });
      }
      if (sub === 'beats') {
        // A music track's beat map: tempo, beats, bars, energy, drops. Stored as cues.beats.
        const { analyzeMusic } = await import('../render/beats.js');
        const { beatsCue } = await import('../project/music.js');
        const tracks = l.project.audio?.tracks ?? [];
        const tr = str(a, 'track') ? tracks.find((t) => t.id === str(a, 'track')) : tracks.find((t) => t.id !== 'vo') ?? tracks[0];
        const file = str(a, 'file') ?? rest[0] ?? (tr ? join(l.dir, tr.path) : undefined);
        if (!file) throw new CliError('audio beats [--track id | --file music.mp3]: no music track in the project');
        const map = await analyzeMusic(resolve(l.dir, file));
        writeFileSync(join(renderDir(l), 'beats.json'), JSON.stringify(map, null, 1));
        const cue = beatsCue(map, fps, tr && !str(a, 'file') ? tr.startFrame ?? 0 : 0, tr?.id);
        const res = patchProject(l, [{ op: 'add', path: '/cues', value: { ...(l.project.cues ?? {}), beats: cue } }], o);
        return ok(verb, res.loaded, { action: 'beats', bpm: map.bpm, beats: map.beats.length, bars: map.downbeats.length, sections: map.sections, moments: map.moments });
      }
      if (sub === 'snap') {
        // Scene cuts onto the beat (never inside a spoken word).
        const { snapCuts } = await import('../project/music.js');
        const r = snapCuts(l.project, { tol: num(a, 'tolerance') });
        if (!l.project.cues?.beats) throw new CliError('no beat map yet: run "audio beats" first', 'E_NO_BEATS');
        if (!r.ops.length) return ok(verb, l, { action: 'snap', moved: [], kept: r.kept.length });
        const res = patchProject(l, r.ops, o);
        return ok(verb, res.loaded, { action: 'snap', moved: r.moved, kept: r.kept.length });
      }
      if (sub === 'visemes') {
        const r = visemes(l, o);
        return ok(verb, r.loaded, { action: 'visemes', ...r.out });
      }
      throw new CliError('audio voiceover|align|visemes');
    }
    case 'captions': {
      const r = captions(l, { maxWords: num(a, 'max-words'), position: str(a, 'position') as 'bottom' | 'center' | 'top' | undefined, size: num(a, 'size'), remove: !!a.remove }, { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
      return ok(verb, r.loaded, r.out);
    }
    case 'probe': {
      if (!sub) throw new CliError('probe <video>');
      return ok(verb, null, { probe: probe(resolve(sub)) });
    }
    case 'patch': {
      if (sub !== 'apply') throw new CliError('usage: patch apply <file|-> --expect-rev N');
      const src = rest[0] ?? '-';
      const text = src === '-' ? readFileSync(0, 'utf8') : readFileSync(resolve(src), 'utf8');
      let ops: PatchOp[] = JSON.parse(text);
      if (!Array.isArray(ops)) ops = [ops as unknown as PatchOp];
      const expectRev = num(a, 'expect-rev');
      if (expectRev === undefined && !a.force) throw new CliError('--expect-rev is required (read the current rev first); use --force to skip', 'E_NEED_REV');
      const opts = { who, expectRev, changeRequest: str(a, 'change-request') };
      // Validate the result before anything touches disk.
      const trial = patchProject(l, ops, { ...opts, dryRun: true });
      const after = validateSchema(trial.next);
      if (after.length) throw Object.assign(new CliError(`patch would make the project invalid (nothing written): ${after[0].message}`, 'E_SCHEMA'), { findings: after });
      const res = a['dry-run'] ? trial : patchProject(l, ops, opts);
      const prepErrs = prepare(res.next).errors;
      return ok(verb, res.loaded, { applied: ops.length, dryRun: !!a['dry-run'], lockedOverride: res.hits.length ? res.hits : undefined, warnings: prepErrs });
    }
    case 'history': {
      const hist = readHistory(l.dir);
      if (sub === 'begin' || sub === 'end') {
        appendHistory(l.dir, { rev: l.project.meta.rev, at: new Date().toISOString(), who, kind: sub });
        return ok(verb, l, { marked: sub, who });
      }
      if (sub === 'since') {
        const key = rest[0] ?? who;
        let from = -1;
        if (/^\d+$/.test(key)) from = hist.findIndex((e) => e.rev > Number(key)) - 1;
        else for (let i = hist.length - 1; i >= 0; i--) if (hist[i].who === key) { from = i; break; }
        const entries = hist.slice(from + 1).filter((e) => e.who !== key && e.kind !== 'begin' && e.kind !== 'end');
        return ok(verb, l, { since: key, changes: entries, openComments: listComments(l.project, true).length });
      }
      if (sub === 'undo') {
        let i = hist.length - 1;
        while (i >= 0 && !(hist[i].kind === 'begin' && hist[i].who === who)) i--;
        if (i < 0) throw new CliError(`no "history begin --who ${who}" to undo to`);
        const foreign = hist.slice(i + 1).filter((e) => e.who !== who && e.kind !== 'end');
        if (foreign.length && !a.force) throw new CliError(`others changed the project since your begin (${foreign.map((e) => `${e.who}@${e.rev}`).join(', ')}); pass --force to discard them too`, 'E_CONFLICT');
        const snap = snapshot(l.dir, hist[i].rev);
        if (!snap) throw new CliError(`snapshot for rev ${hist[i].rev} missing`);
        const next = save(l, snap, who, 'undo', `undo to rev ${hist[i].rev}`);
        return ok(verb, next, { restoredFrom: hist[i].rev });
      }
      return ok(verb, l, { history: hist.slice(-(num(a, 'last', 30)!)) });
    }
    case 'stage': {
      if (!sub || sub === 'status') {
        const p = l.project.pipeline;
        return ok(verb, l, { mode: p.mode, stages: p.order.map((s) => ({ stage: s, ...p.stages[s], target: STAGE_TARGET[s] })) });
      }
      const stage = rest[0];
      if (!stage) throw new CliError(`stage ${sub} <stage>`);
      if (sub === 'start') return ok(verb, setStageStatus(l, stage, 'in_progress', who), { stage, status: 'in_progress' });
      if (sub === 'submit') {
        const f = await runLint(l, a);
        const errs = f.filter((x) => x.severity === 'error');
        if (errs.length && !a.force) throw Object.assign(new CliError(`cannot submit "${stage}" with ${errs.length} lint error(s)`, 'E_LINT'), { findings: errs });
        return ok(verb, setStageStatus(l, stage, 'in_review', who), { stage, status: 'in_review', next: 'Ask the user to review and approve it in the review page (animagen review).' });
      }
      throw new CliError(`unknown stage subcommand "${sub}"`);
    }
    case 'approve': {
      if (!process.stdin.isTTY || !process.stdout.isTTY) throw new CliError('approve is human-only: run it yourself in an interactive terminal, or use the Approve button in the review page', 'E_HUMAN_ONLY');
      const stage = sub;
      if (!stage) throw new CliError('approve <stage>');
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const ans = await rl.question(`Approve stage "${stage}" of "${l.project.meta.title}" (rev ${l.project.meta.rev})? [y/N] `);
      rl.close();
      if (!/^y(es)?$/i.test(ans.trim())) return ok(verb, l, { approved: false });
      const next = approve(l, { stage, target: str(a, 'target'), who: `human:${userInfo().username}`, via: 'tty', note: str(a, 'note') });
      return ok(verb, next, { approved: true, stage });
    }
    case 'comments': {
      if (!sub || sub === 'list') return ok(verb, l, { comments: listComments(l.project, !!a.open) });
      if (sub === 'resolve') {
        if (!rest[0]) throw new CliError('comments resolve <id>');
        return ok(verb, resolveComment(l, rest[0], who, str(a, 'note')), { resolved: rest[0] });
      }
      throw new CliError(`unknown comments subcommand "${sub}"`);
    }
    case 'tokens': {
      const tokens = Tokens.from(l.project.tokens as Record<string, unknown>);
      if (!sub || sub === 'list') {
        const f = str(a, 'filter');
        return ok(verb, l, { tokens: tokens.list().filter((t) => !f || t.path.includes(f)) });
      }
      if (sub === 'export') {
        const file = resolve(rest[0] ?? join(l.dir, 'brand.tokens.json'));
        writeFileSync(file, JSON.stringify(tokens.tree, null, 2) + '\n');
        return ok(verb, l, { file });
      }
      if (sub === 'import') {
        if (!rest[0]) throw new CliError('tokens import <file.tokens.json>');
        const incoming = JSON.parse(readFileSync(resolve(rest[0]), 'utf8'));
        const res = patchProject(l, [{ op: 'add', path: '/tokens', value: { ...(l.project.tokens ?? {}), ...incoming } }], { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
        return ok(verb, res.loaded, { imported: Object.keys(incoming) });
      }
      throw new CliError(`unknown tokens subcommand "${sub}"`);
    }
    case 'preset': {
      if (!sub || sub === 'list') {
        return ok(verb, l, {
          presets: Object.values(PRESETS).map((p) => ({ id: p.id, kind: p.kind, targets: p.targets, description: p.description })),
          transitions: Object.entries(TRANSITIONS).map(([id, t]) => ({ id, description: t.description })),
        });
      }
      if (sub === 'show') {
        const p = PRESETS[rest[0]] ?? null;
        const t = TRANSITIONS[rest[0]] ?? null;
        if (!p && !t) throw new CliError(`unknown preset "${rest[0]}"`);
        return ok(verb, l, p ? { id: p.id, kind: p.kind, targets: p.targets, description: p.description, params: p.params, projectOverrides: l.project.presets?.[p.id] } : { id: rest[0], ...t });
      }
      if (sub === 'bake') {
        const id = rest[0];
        const prep = prepare(l.project, { measurer: nodeMeasurer() });
        const ps = prep.scenes.find((s) => s.scene.motions?.some((m) => m.id === id));
        if (!ps) throw new CliError(`no motion "${id}"`);
        const m = ps.scene.motions!.find((x) => x.id === id)!;
        const { exp } = expandMotion(prep, ps, m);
        if (exp.reveal) throw new CliError(`${m.preset} drives a per-unit text reveal; it can't be baked to keyframes yet`);
        const sid = ps.scene.id;
        const ops: PatchOp[] = [];
        const tracks = { ...(ps.scene.tracks ?? {}) };
        for (const ch of exp.channels) {
          const key = `${m.target}.${ch.prop}`;
          tracks[key] = [...(tracks[key] ?? []), ...ch.keys].sort((x, y) => x.f - y.f);
        }
        ops.push({ op: 'add', path: `/scenes/${sid}/tracks`, value: tracks });
        ops.push({ op: 'remove', path: `/scenes/${sid}/motions/${id}` });
        const res = patchProject(l, ops, { who, expectRev: num(a, 'expect-rev'), changeRequest: str(a, 'change-request') });
        return ok(verb, res.loaded, { baked: id, tracks: exp.channels.map((c) => `${m.target}.${c.prop}`) });
      }
      throw new CliError(`unknown preset subcommand "${sub}"`);
    }
    case 'review': {
      // The studio, opened straight on this project (its folder's siblings show on the home page).
      const { startStudio } = await import('../studio/server.js');
      const port = num(a, 'port', 5180)!;
      const url = await startStudio({ root: resolve(l.dir, '..'), port, legacyDir: l.dir });
      if (a.open) openBrowser(url);
      if (a.json) process.stdout.write(JSON.stringify({ ok: true, verb, url }) + '\n');
      else process.stdout.write(`AnimaGen Studio: ${url}\n(ctrl+c to stop)\n`);
      await new Promise(() => {});
      return {};
    }
    default:
      throw new CliError(`unknown verb "${verb}". Run "animagen --help".`);
  }
}

function openBrowser(url: string) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  import('node:child_process').then(({ spawn }) => spawn(cmd[0] as string, cmd[1] as string[], { detached: true, stdio: 'ignore' }).unref());
}

const argv = process.argv.slice(2);
const json = argv.includes('--json');
main(argv).then(
  (out) => {
    if (out.help && !json) process.stdout.write(String(out.help));
    else if (json) process.stdout.write(JSON.stringify(out) + '\n');
    else process.stdout.write(human(out) + '\n');
  },
  (e: Error & { code?: string; findings?: unknown }) => {
    const err = { ok: false, error: { code: e.code ?? 'E_FAIL', message: e.message, findings: e.findings, ...(process.env.ANIMAGEN_DEBUG ? { stack: String(e.stack ?? '') } : {}) } };
    if (json) process.stdout.write(JSON.stringify(err) + '\n');
    else process.stderr.write(`error [${err.error.code}]: ${e.message}\n`);
    process.exitCode = 1;
  },
);

function human(o: Out): string {
  if (Array.isArray(o.findings)) {
    const fs = o.findings as Finding[];
    const lines = fs.map((f) => `${f.severity.padEnd(5)} ${f.code.padEnd(22)} ${f.frame !== undefined ? `f${f.frame} ` : ''}${f.message}${f.fix ? `\n      fix: ${f.fix}` : ''}`);
    return `${lines.join('\n')}${lines.length ? '\n' : ''}${o.counts ? JSON.stringify(o.counts) : o.valid ? 'valid' : ''}`;
  }
  return JSON.stringify(o, null, 2);
}
