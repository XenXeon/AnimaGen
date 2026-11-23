// `animagen reverse <video>`: a reference video rebuilt as an editable, restylable
// project. `animagen reverse diff`: how close the rebuild is, shot by shot.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import type { Args } from '../cli/args.js';
import { str, num } from '../cli/args.js';
import { create, load, patchProject } from '../project/store.js';
import { validateSchema } from '../project/validate.js';
import { decodeFrames } from './video.js';
import { detectShots } from './analyze.js';
import { hiRes, readShot } from './read.js';
import { rebuild } from './rebuild.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { diffReference } from './diff.js';
import { findFfmpeg } from '../render/ffmpeg.js';
import { spawnSync } from 'node:child_process';

export type Progress = (msg: string, frac?: number) => void;

export interface ReverseResult { dir: string; id: string; shots: number; objects: number; artwork?: number; shapes?: number; text: number; keys: number; seconds: number; report: string; beats?: number; audio?: string }

export async function reverseVideo(file: string, o: { out?: string; root?: string; title?: string; maxObjects?: number; fps?: number; width?: number; keepAudio?: boolean; progress?: Progress } = {}): Promise<ReverseResult> {
  const progress = o.progress ?? (() => {});
  const src = resolve(file);
  if (!existsSync(src)) throw Object.assign(new Error(`no such file: ${file}`), { code: 'E_NOFILE' });
  const name = basename(src, extname(src));
  const slug = `recreate-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'recreate';
  let dir = o.out ? resolve(o.out) : join(resolve(o.root ?? 'projects'), slug);
  if (!o.out) { let n = 2; const base = dir; while (existsSync(join(dir, 'project.json'))) dir = `${base}-${n++}`; }
  if (existsSync(join(dir, 'project.json'))) throw Object.assign(new Error(`${dir} already has a project`), { code: 'E_EXISTS' });
  const t0 = Date.now();
  progress('Reading the video…', 0.05);
  const F = await decodeFrames(src, { fps: o.fps, width: o.width });
  progress('Finding the shots…', 0.2);
  const { shots } = detectShots(F);
  const id = basename(dir).replace(/[^A-Za-z0-9_.-]/g, '_').replace(/^[^A-Za-z]/, 'p');
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'animagen-read-'));
  const hi = hiRes(src, F);
  const reads = [];
  try {
    for (let i = 0; i < shots.length; i++) {
      progress(`Reading shot ${i + 1} of ${shots.length}: text, shapes and artwork…`, 0.25 + 0.6 * (i / shots.length));
      reads.push(await readShot(F, shots[i], hi, { dir, tmp, name: `s${String(i + 1).padStart(2, '0')}`, maxObjects: o.maxObjects }));
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  progress('Building the project…', 0.88);
  const b = rebuild(F, hi, reads, { id, title: o.title ?? `${name} (recreated)`, source: basename(src) });
  const bad = validateSchema(b.project);
  if (bad.length) throw new Error(`rebuild produced an invalid project: ${bad[0].path ?? ''} ${bad[0].message}`);
  mkdirSync(join(dir, 'refs'), { recursive: true });
  mkdirSync(join(dir, 'audio'), { recursive: true });
  const ref = join(dir, 'refs', `reference${extname(src).toLowerCase() || '.mp4'}`);
  copyFileSync(src, ref);
  create(dir, b.project);
  writeFileSync(join(dir, 'REVERSE.md'), b.report);
  let l = load(dir);
  // The reference's sound, for timing (and to keep, if it's yours): beats from it either way.
  let beats: number | undefined, audio: string | undefined;
  if (F.probe.audio) {
    progress('Listening to the sound…', 0.92);
    const { ffmpeg } = findFfmpeg();
    const wav = join(dir, 'audio', 'reference.wav');
    const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-i', src, '-vn', '-ac', '2', '-ar', '48000', wav]);
    if (r.status === 0) {
      const { analyzeMusic } = await import('../render/beats.js');
      const { beatsCue } = await import('../project/music.js');
      const map = await analyzeMusic(wav).catch(() => null);
      const fps = l.project.timebase.fps;
      const ops: { op: 'add'; path: string; value: unknown }[] = [];
      if (o.keepAudio !== false) { ops.push({ op: 'add', path: '/audio', value: { tracks: [{ id: 'ref', path: 'audio/reference.wav', startFrame: 0 }] } }); audio = 'audio/reference.wav'; }
      if (map && map.beats.length > 8) { ops.push({ op: 'add', path: '/cues', value: { ...(l.project.cues ?? {}), beats: beatsCue(map, fps, 0, o.keepAudio !== false ? 'ref' : undefined) } }); beats = map.beats.length; }
      if (ops.length) l = patchProject(l, ops, { who: 'animagen-reverse' }).loaded;
    }
  }
  progress('Done', 1);
  return { dir, id: l.project.id, shots: b.stats.shots, objects: b.stats.shapes + b.stats.artwork, artwork: b.stats.artwork, shapes: b.stats.shapes, text: b.stats.text, keys: b.stats.keys, seconds: +((Date.now() - t0) / 1000).toFixed(1), report: join(dir, 'REVERSE.md'), beats, audio };
}

export async function reverseCommand(sub: string | undefined, rest: string[], a: Args): Promise<Record<string, unknown>> {
  if (sub === 'diff') {
    const l = load(str(a, 'project', '.')!);
    const ext = ['.mp4', '.mov', '.webm', '.mkv', '.m4v'].find((e) => existsSync(join(l.dir, 'refs', `reference${e}`)));
    const ref = str(a, 'reference') ?? (ext ? join(l.dir, 'refs', `reference${ext}`) : undefined);
    if (!ref) throw Object.assign(new Error('no reference video (refs/reference.mp4) and no --reference'), { code: 'E_NOREF' });
    const d = await diffReference(l, resolve(ref), { width: num(a, 'width') });
    mkdirSync(join(l.dir, 'renders'), { recursive: true });
    const sheet = join(l.dir, 'renders', 'reverse-diff.png');
    writeFileSync(sheet, d.sheet);
    return { ok: true, verb: 'reverse', action: 'diff', average: d.average, rows: d.rows, worst: [...d.rows].sort((x, y) => x.score - y.score).slice(0, 3), sheet };
  }
  const file = sub ?? rest[0];
  if (!file) throw Object.assign(new Error('reverse <video> [--out dir] [--title T] [--max-objects 24] [--no-audio]  |  reverse diff --project dir'), { code: 'E_USAGE' });
  const r = await reverseVideo(file, { out: str(a, 'out'), title: str(a, 'title'), maxObjects: num(a, 'max-objects'), fps: num(a, 'fps'), width: num(a, 'width'), keepAudio: !a['no-audio'],
    progress: a.json ? undefined : (m) => process.stderr.write(`  ${m}\n`) });
  return { ok: true, verb: 'reverse', ...r };
}
