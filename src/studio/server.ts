// AnimaGen Studio server: the standalone app. Serves the studio page (home +
// editor), a JSON API for every project under a root folder, live change events,
// thumbnails, and background jobs (export, voiceover). Every write is the human's
// and goes through the same rev-checked, validated patch path as the CLI.
//
// Single-project mode (`animagen review --project X`) also keeps the original
// root-level endpoints (/project, /patch, /approve, ...) for that project.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, watch, statSync, readdirSync, mkdirSync, writeFileSync, renameSync, cpSync, rmSync, createReadStream, createWriteStream, type FSWatcher } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { extname, join, normalize, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { userInfo, tmpdir } from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { create, load, patchProject, readHistory, save, snapshot, type Loaded } from '../project/store.js';
import { validateSchema } from '../project/validate.js';
import { prepare } from '../core/evaluate.js';
import type { PatchOp } from '../project/idpath.js';
import { approve, requestChanges, addComment, resolveComment } from '../project/pipeline.js';
import { newProject } from '../project/template.js';
import { makeRenderer, type NodeRenderer } from '../render/node.js';
import { facesFor, faceByKey, registerProjectFonts, systemFaces } from '../render/fonts-node.js';
import { captions } from '../cli/audio.js';
import type { Layer, Project, Scene } from '../schema/types.js';
import { generateRoutes, GENERATOR } from './generate.js';
import { runAiEdit, type EditRequest } from './aiedit.js';
import { studioLog } from './log.js';
import { characterRoutes } from './characters.js';

const here = dirname(fileURLToPath(import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
};

function rawBody(req: IncomingMessage, limit = 512 * 1024 * 1024): Promise<Buffer> {
  return new Promise((res, rej) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on('data', (d: Buffer) => { n += d.length; if (n > limit) { rej(new Error('upload too large')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => res(Buffer.concat(chunks)));
    req.on('error', rej);
  });
}
/** Streams an upload to disk (a reference video can be gigabytes; never hold it in memory). */
async function saveUpload(req: IncomingMessage, file: string, limit: number): Promise<void> {
  let n = 0;
  req.on('data', (d: Buffer) => { n += d.length; if (n > limit) req.destroy(new Error('upload too large')); });
  try { await pipeline(req, createWriteStream(file)); } catch (e) { rmSync(file, { force: true }); throw e; }
}
/** Deletes a file, retrying for a few seconds while another process still holds it (Windows). */
async function removeSoon(file: string) {
  for (let i = 0; i < 20; i++) {
    try { rmSync(file, { force: true }); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
}
/** Plain words for an export that failed. */
function exportError(msg: string): string {
  if (/alloc|out of memory|heap|ENOMEM|bad_alloc/i.test(msg)) return 'The export ran out of memory. Close other programs or choose a lower resolution and try again. Studio itself is fine. (' + msg.slice(0, 160) + ')';
  return msg;
}
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const s = (await rawBody(req, 20 * 1024 * 1024)).toString('utf8');
  return s ? JSON.parse(s) : {};
}
function send(res: ServerResponse, code: number, data: unknown, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(data) : (data as string | Buffer));
}
/** Sends a file without reading it into memory (renders and recordings can be hundreds of MB). */
function sendFile(res: ServerResponse, file: string, headers: Record<string, string | number>) {
  res.writeHead(200, { ...headers, 'content-length': statSync(file).size });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'video';

const livePages: Record<string, Promise<{ base: string; vars: Map<string, Record<string, unknown>> }>> = {};
export interface StudioOptions { root: string; port?: number; legacyDir?: string }

interface Job { id: string; project: string; kind: string; status: 'running' | 'done' | 'error'; done: number; total: number; message: string; result?: unknown; startedAt: number; endedAt?: number }

export async function startStudio(o: StudioOptions): Promise<string> {
  const root = resolve(o.root);
  mkdirSync(root, { recursive: true });
  const human = `human:${userInfo().username}`;
  const clients = new Map<string, Set<ServerResponse>>(); // project id -> SSE clients
  const homeClients = new Set<ServerResponse>();
  const watchers = new Map<string, FSWatcher>();
  /** Sound URLs returned by recent online searches: the only ones the preview proxy will fetch. */
  const onlineSeen = new Map<string, string>();
  const lintCache = new Map<string, { rev: number; findings: unknown }>();
  const thumbCache = new Map<string, Buffer>();
  const jobs = new Map<string, Job>();
  /** Per-project redo stack: revs whose content can be restored after an undo. */
  const redo = new Map<string, { content: number; afterRev: number }[]>();

  const legacyId = o.legacyDir ? basename(resolve(o.legacyDir)) : undefined;
  const dirOf = (id: string): string => {
    if (o.legacyDir && id === legacyId) return resolve(o.legacyDir);
    if (!/^[A-Za-z0-9_.-]+$/.test(id) || id.startsWith('.')) throw new HttpError(400, 'bad project id');
    const d = join(root, id);
    if (!existsSync(join(d, 'project.json'))) throw new HttpError(404, `no project "${id}"`);
    return d;
  };

  const emit = (id: string, event: string, data: unknown) => {
    const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients.get(id) ?? []) c.write(line);
    for (const c of homeClients) c.write(line);
  };
  const ensureWatch = (id: string) => {
    if (watchers.has(id)) return;
    let timer: NodeJS.Timeout | null = null;
    try {
      const w = watch(join(dirOf(id), 'project.json'), () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => emit(id, 'changed', { id }), 120);
      });
      // A project folder deleted or moved outside the app must never take the server down.
      w.on('error', () => { w.close(); watchers.delete(id); emit(id, 'changed', { id }); });
      watchers.set(id, w);
    } catch { /* project vanished */ }
  };

  const listProjects = () => {
    const ids = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && existsSync(join(root, d.name, 'project.json'))).map((d) => d.name);
    if (o.legacyDir && legacyId && !ids.includes(legacyId)) ids.unshift(legacyId);
    return ids.map((id) => {
      try {
        const dir = dirOf(id);
        const p = load(dir).project;
        const fmt = p.formats[0];
        const frames = p.scenes.reduce((n, s) => n + s.durationFrames, 0);
        const rdir = join(dir, 'renders');
        const renders = existsSync(rdir) ? readdirSync(rdir).filter((f) => f.endsWith('.mp4')).map((f) => { const st = statSync(join(rdir, f)); return { name: f, size: st.size, mtime: st.mtimeMs }; }).sort((a, b) => b.mtime - a.mtime) : [];
        const openNotes = p.scenes.reduce((n, s) => n + (s.comments ?? []).filter((c) => c.status === 'open').length, 0);
        const g = (p.extensions as { generator?: { status?: string; idea?: string } } | undefined)?.generator;
        return { id, title: p.meta.title, w: fmt.w, h: fmt.h, fps: p.timebase.fps, seconds: +(frames / p.timebase.fps).toFixed(2), scenes: p.scenes.length, rev: p.meta.rev, updatedAt: p.meta.updatedAt, updatedBy: p.meta.updatedBy, openNotes, renders, style: p.style?.kit, gen: g?.status, idea: g?.idea };
      } catch (e) { return { id, error: (e as Error).message }; }
    }).sort((a, b) => String((b as { updatedAt?: string }).updatedAt ?? '').localeCompare(String((a as { updatedAt?: string }).updatedAt ?? '')));
  };

  // Lint runs in a child process: on a long video it takes a minute or more of CPU,
  // and in-process it would freeze every other request (playback, AI edits, saves).
  // One run per project at a time; a request for a newer revision waits its turn.
  const lintJobs = new Map<string, { rev: number; p: Promise<unknown> }>();
  const runLint = async (id: string): Promise<unknown> => {
    const dir = dirOf(id);
    const rev = load(dir).project.meta.rev;
    const c = lintCache.get(id);
    if (c && c.rev === rev) return c.findings;
    const cur = lintJobs.get(id);
    if (cur && cur.rev === rev) return cur.p;
    const p = (cur ? cur.p.catch(() => undefined) : Promise.resolve()).then(async () => {
      const c2 = lintCache.get(id);
      if (c2 && c2.rev === rev) return c2.findings;
      // Edited again while waiting: a newer request will lint that revision.
      if (load(dir).project.meta.rev !== rev) return c2?.findings ?? [];
      const r = await runCli(dir, ['lint']);
      const findings = (r.findings as unknown[] | undefined) ?? [];
      if (r.ok) lintCache.set(id, { rev, findings });
      return findings;
    }).finally(() => { if (lintJobs.get(id)?.p === p) lintJobs.delete(id); });
    lintJobs.set(id, { rev, p });
    return p;
  };

  // A renderer holds a canvas and every decoded image of its project (native memory the
  // garbage collector barely sees). Building one per thumbnail made an idle Studio grow
  // until it ran out of memory, so the last few are kept and reused.
  const renderers = new Map<string, Promise<NodeRenderer>>();
  const rendererFor = (l: Loaded, id: string, w: number) => {
    const key = `${id}|${l.project.meta.rev}|${w}`;
    let r = renderers.get(key);
    if (!r) {
      for (const k of [...renderers.keys()]) if (k.startsWith(`${id}|`)) renderers.delete(k);
      while (renderers.size >= 3) renderers.delete(renderers.keys().next().value!);
      r = makeRenderer(l.project, l.dir, { width: w });
      r.catch(() => renderers.delete(key));
      renderers.set(key, r);
    }
    return r;
  };
  const thumb = async (id: string, f: number | undefined, w: number) => {
    const l = load(dirOf(id));
    const key = `${id}|${l.project.meta.rev}|${f ?? 'auto'}|${w}`;
    const hit = thumbCache.get(key);
    if (hit) return hit;
    const r = await rendererFor(l, id, w);
    // Auto: a moment where the first scene is fully built (70% in).
    const first = r.prep.scenes[0];
    const frame = f ?? Math.min(r.prep.total - 1, Math.round(first.start + first.scene.durationFrames * 0.7));
    r.render(Math.max(0, Math.min(r.prep.total - 1, frame)));
    const png = r.canvas.toBuffer('image/png') as Buffer;
    while (thumbCache.size >= 120) thumbCache.delete(thumbCache.keys().next().value!);
    thumbCache.set(key, png);
    return png;
  };

  // Memory guard: if the server ever grows large, drop what can be rebuilt (thumbnails,
  // renderers, lint results) and note it in the log.
  const guard = setInterval(() => {
    const rss = process.memoryUsage().rss;
    if (rss > 1.5 * 2 ** 30) {
      renderers.clear(); thumbCache.clear(); lintCache.clear();
      for (const [k, j] of jobs) if (j.status !== 'running' && Date.now() - j.startedAt > 3600_000) jobs.delete(k);
      studioLog('memory guard: caches cleared');
    }
  }, 30_000);
  guard.unref();

  /** Validated human patch (dry run first so nothing invalid ever hits disk). */
  const humanPatch = (l: Loaded, ops: PatchOp[], note = 'edited in AnimaGen Studio') => {
    const trial = patchProject(l, ops, { who: human, changeRequest: note, dryRun: true });
    const bad = validateSchema(trial.next);
    if (bad.length) throw new HttpError(422, `edit rejected: ${bad[0].path ?? ''} ${bad[0].message}`.trim());
    const errs = prepare(trial.next).errors;
    if (errs.length) throw new HttpError(422, `edit rejected: ${errs[0]}`);
    return patchProject(l, ops, { who: human, changeRequest: note }).loaded;
  };

  const newJob = (project: string, kind: string, message: string): Job => {
    const j: Job = { id: `${kind}-${Date.now().toString(36)}`, project, kind, status: 'running', done: 0, total: 0, message, startedAt: Date.now() };
    jobs.set(j.id, j);
    emit(project, 'job', j);
    return j;
  };
  const finish = (j: Job, status: 'done' | 'error', message: string, result?: unknown) => {
    Object.assign(j, { status, message, result, endedAt: Date.now() });
    emit(j.project, 'job', j);
  };

  const lastEmit = new Map<string, number>();
  const progressJob = (j: Job, message: string, frac?: number) => {
    j.message = message;
    if (frac !== undefined) { j.done = Math.round(frac * 1000); j.total = 1000; }
    const now = Date.now();
    if (now - (lastEmit.get(j.id) ?? 0) > 300) { lastEmit.set(j.id, now); emit(j.project, 'job', j); }
  };

  /** Runs a CLI verb as the human in a child process (keeps the server responsive during slow, synchronous work like TTS). */
  /** Running export processes by job id, so an export can be stopped. */
  const jobProcs = new Map<string, ReturnType<typeof spawn>>();
  const runCli = (dir: string, args: string[], onProgress?: (done: number, total: number) => void, jobId?: string): Promise<Record<string, unknown>> => new Promise((res) => {
    const cli = join(here, 'cli.mjs');
    const p = spawn(process.execPath, [cli, ...args, '--project', dir, '--who', human, '--change-request', 'requested in AnimaGen Studio', '--json', ...(onProgress ? ['--progress'] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', partial = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => {
      if (!onProgress) { err += d; return; }
      // "@progress done total" lines drive the job bar; anything else is kept for the error message.
      const lines = (partial + String(d)).split('\n');
      partial = lines.pop() ?? '';
      for (const ln of lines) {
        const m = /^@progress (\d+) (\d+)/.exec(ln);
        if (m) onProgress(Number(m[1]), Number(m[2])); else err = (err + ln + '\n').slice(-8000);
      }
    });
    if (jobId) { jobProcs.set(jobId, p); p.on('close', () => jobProcs.delete(jobId)); }
    p.on('error', (e) => res({ ok: false, error: { message: e.message } }));
    p.on('close', () => {
      try { res(JSON.parse(out.trim().split('\n').pop() ?? '{}')); } catch { res({ ok: false, error: { message: err.trim() || out.trim() || 'failed' } }); }
    });
  });

  const gen = generateRoutes({ root, human, uniqueId: (b) => uniqueId(b), slug, dirOf, newJob, progress: progressJob, finish, runCli, body });

  const chars = characterRoutes({ body, saveUpload, dirOf, humanPatch: (l, ops, note) => humanPatch(l, ops, note) });

  const RES: Record<string, number> = { '480p': 854, '720p': 1280, '1080p': 1920, '1440p': 2560, '4k': 3840 };

  async function projectPost(id: string, action: string, req: IncomingMessage, url: URL): Promise<unknown> {
    const dir = dirOf(id);
    if (action === 'upload') {
      // Raw file body; saved under assets/ (images, fonts) or audio/ (sound).
      const name = basename(url.searchParams.get('name') ?? 'file').replace(/[^A-Za-z0-9_.-]/g, '_');
      const ext = extname(name).toLowerCase();
      const sub = ['.wav', '.mp3', '.m4a', '.ogg'].includes(ext) ? 'audio' : 'assets';
      if (!TYPES[ext]) throw new HttpError(415, `unsupported file type ${ext}`);
      mkdirSync(join(dir, sub), { recursive: true });
      let file = name, i = 1;
      while (existsSync(join(dir, sub, file))) file = name.replace(/(\.[^.]+)?$/, `-${i++}$1`);
      await saveUpload(req, join(dir, sub, file), 512 * 1024 * 1024);
      return { ok: true, path: `${sub}/${file}` };
    }
    const b = await body(req);
    const l = load(dir);
    if (b.expectRev !== undefined && b.expectRev !== l.project.meta.rev) throw new HttpError(409, `the project changed (now version ${l.project.meta.rev}); reloaded`);
    let out: Loaded | undefined;
    switch (action) {
      case 'patch': {
        const before = l.project.meta.rev;
        out = humanPatch(l, b.ops as PatchOp[]);
        redo.set(id, []);
        void before;
        break;
      }
      case 'comment': out = addComment(l, String(b.sceneId), { author: human, text: String(b.text), frame: b.frame as number | undefined, box: b.box as [number, number, number, number] | undefined, at: new Date().toISOString() }).loaded; break;
      case 'approve': out = approve(l, { stage: String(b.stage), who: human, via: 'review-page', note: b.note as string | undefined }); break;
      case 'request-changes': out = requestChanges(l, { stage: String(b.stage), who: human, note: String(b.note ?? ''), sceneId: b.sceneId as string | undefined, frame: b.frame as number | undefined }); break;
      case 'resolve': out = resolveComment(l, String(b.id), human, b.note as string | undefined); break;
      case 'publish': {
        // Upload kit per platform (child process: renders and reflows). The user clicked it in Studio.
        const platforms = (Array.isArray(b.platforms) ? b.platforms : ['youtube']).map(String).filter((x) => /^[a-z]+$/.test(x));
        const quality = b.quality === 'draft' ? 'draft' : 'final';
        const j = newJob(id, 'publish', `Making the upload kit (${platforms.join(', ')})…`);
        runCli(dir, ['publish', '--platforms', platforms.join(','), '--quality', quality, '--res', String(b.res ?? '1080p')], (d, n) => { j.done = d; j.total = n; emit(id, 'job', j); }, j.id)
          .then((r) => r.ok ? finish(j, 'done', `Upload kit ready: ${(r.kit as { name: string; skipped?: string }[]).map((k) => k.skipped ? `${k.name} (skipped: ${k.skipped})` : k.name).join(', ')}.`, r) : finish(j, 'error', exportError(String((r.error as { message?: string })?.message ?? 'failed'))));
        return { ok: true, job: j };
      }
      case 'web-new': {
        // A starter page and its layer (the CLI writes the file and patches as the human).
        const name = String(b.name ?? '').trim();
        if (!/^[A-Za-z0-9 _-]{1,60}$/.test(name)) throw new HttpError(400, 'use letters, digits, spaces, - or _ for the name');
        const r = await runCli(dir, ['web', 'new', name.replace(/ /g, '-'), ...(b.scene ? ['--scene', String(b.scene)] : [])]);
        if (!r.ok) throw new HttpError(400, String((r.error as { message?: string })?.message ?? 'failed'));
        return { ok: true, layer: r.layer, file: r.file, rev: r.rev };
      }
      case 'web-add': {
        // A HyperFrames registry item (downloaded once into web/<name>/, credited).
        const name = String(b.name ?? '').trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(name)) throw new HttpError(400, 'registry names are lowercase letters, digits and dashes, e.g. data-chart');
        const r = await runCli(dir, ['web', 'add', name, ...(b.scene ? ['--scene', String(b.scene)] : [])]);
        if (!r.ok) throw new HttpError(400, String((r.error as { message?: string })?.message ?? 'failed'));
        return { ok: true, layer: r.layer, credit: r.credit, rev: r.rev };
      }
      case 'web-bake': {
        // Web layers are captured by a headless browser in a child process (stoppable like exports).
        const j = newJob(id, 'web-bake', 'Capturing web layers…');
        const args = ['web', 'bake', ...(b.layer ? ['--layer', String(b.layer)] : []), ...(b.force ? ['--force'] : []), ...(b.width ? ['--width', String(Number(b.width))] : [])];
        runCli(dir, args, (d, n) => { j.done = d; j.total = n; emit(id, 'job', j); }, j.id)
          .then((r) => r.ok ? finish(j, 'done', `Web layers ready (${(r.web as { renderer?: string } | undefined)?.renderer ?? 'no browser needed'}).`, r) : finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed')));
        return { ok: true, job: j };
      }
      case 'stop-job': {
        // Stops a running export (its process and its ffmpeg end; the half-written file is removed).
        const j = jobs.get(String(b.job ?? ''));
        const p = j && jobProcs.get(j.id);
        if (!j || j.project !== id || !p) return { ok: false, error: 'that job is not running' };
        (j as Job & { stopped?: boolean }).stopped = true;
        j.message = 'Stopping…'; emit(id, 'job', j);
        if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' }); else p.kill('SIGTERM');
        return { ok: true };
      }
      case 'undo': {
        const hist = readHistory(dir);
        const undone = new Set(hist.filter((e) => e.kind === 'undo').map((e) => Number(/undo rev (\d+)/.exec(e.note ?? '')?.[1])));
        const mineIdx = hist.map((e, i) => [e, i] as const).reverse().find(([e]) => e.kind === 'patch' && e.who === human && !undone.has(e.rev))?.[1];
        if (mineIdx === undefined) throw new HttpError(409, 'nothing of yours to undo');
        const mine = hist[mineIdx];
        const other = hist.slice(mineIdx + 1).find((e) => e.who !== human && e.kind !== 'begin' && e.kind !== 'end');
        if (other) throw new HttpError(409, `can't undo: ${other.who.startsWith('human:') ? 'someone' : 'Claude'} changed the project after your edit`);
        const snap = snapshot(dir, mine.rev - 1);
        if (!snap) throw new HttpError(409, 'no saved version to undo to');
        out = save(l, snap, human, 'undo', `undo rev ${mine.rev}`);
        redo.set(id, [...(redo.get(id) ?? []), { content: mine.rev, afterRev: out.project.meta.rev }]);
        break;
      }
      case 'redo': {
        const stack = redo.get(id) ?? [];
        const top = stack[stack.length - 1];
        if (!top || top.afterRev !== l.project.meta.rev) { redo.set(id, []); throw new HttpError(409, 'nothing to redo'); }
        const snap = snapshot(dir, top.content);
        if (!snap) throw new HttpError(409, 'that version is gone');
        out = save(l, snap, human, 'patch', `redo rev ${top.content}`);
        stack.pop();
        if (stack.length) stack[stack.length - 1].afterRev = out.project.meta.rev;
        redo.set(id, stack);
        break;
      }
      case 'style': {
        const base = b.scene ? `/scenes/${b.scene}/style` : '/style';
        const has = b.scene ? !!l.project.scenes.find((s) => s.id === b.scene)?.style : !!l.project.style;
        const ops: PatchOp[] = b.kit ? [{ op: 'add', path: base, value: { kit: String(b.kit), ...(b.params && Object.keys(b.params as object).length ? { params: b.params } : {}) } }] : has ? [{ op: 'remove', path: base }] : [];
        out = ops.length ? humanPatch(l, ops) : l;
        break;
      }
      case 'captions': {
        out = captions(l, { maxWords: b.maxWords as number | undefined, position: b.position as 'bottom' | undefined, size: b.size as number | undefined, remove: !!b.remove }, { who: human, changeRequest: 'requested in AnimaGen Studio' }).loaded;
        break;
      }
      case 'voiceover':
      case 'align': {
        const j = newJob(id, action, action === 'voiceover' ? 'Generating the voice… (about 2 s per second of speech)' : 'Aligning your recording to the script…');
        const args = action === 'voiceover'
          ? ['audio', 'voiceover', ...(b.script ? ['--script', String(b.script)] : []), '--voice', String(b.voice ?? 'af_heart'), '--speed', String(b.speed ?? 1), ...(b.fit ? ['--fit'] : [])]
          : ['audio', 'align', '--file', join(dir, String(b.file)), ...(b.script ? ['--script', String(b.script)] : []), ...(b.fit ? ['--fit'] : [])];
        void runCli(dir, args).then((r) => r.ok ? finish(j, 'done', `${action === 'voiceover' ? 'Voice ready' : 'Recording aligned'}: ${r.words ?? 0} words synced.`, r) : finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed')));
        return { ok: true, job: j };
      }
      case 'render': {
        const quality = b.quality === 'final' ? 'final' : 'draft';
        if (quality === 'final' && !b.force) {
          const errs = ((await runLint(id)) as { severity: string; message: string; code: string; frame?: number }[]).filter((f) => f.severity === 'error');
          if (errs.length) return { ok: false, blocked: errs };
        }
        const fmt = l.project.formats[0];
        const long = RES[String(b.res ?? '1080p')] ?? 1920;
        const width = fmt.w >= fmt.h ? long : Math.round((long * 9) / 16);
        const fps = Number(b.fps ?? l.project.timebase.fps);
        const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
        const alpha = b.alpha === 'prores' || b.alpha === 'webm' ? b.alpha : undefined;
        const platform = typeof b.platform === 'string' ? b.platform : 'youtube';
        const { PLATFORMS, checkVideo } = await import('../render/check.js');
        const loudness = b.loudness === null || alpha ? undefined : Number(b.loudness ?? (quality === 'final' ? (PLATFORMS[platform]?.lufs ?? -14) : NaN));
        const out = join(dir, 'renders', `${quality === 'final' ? 'final' : 'preview'}${alpha ? '-overlay' : ''}-${b.res ?? '1080p'}-${fps}fps-${stamp}.${alpha === 'webm' ? 'webm' : alpha ? 'mov' : 'mp4'}`);
        mkdirSync(dirname(out), { recursive: true });
        const j = newJob(id, 'render', quality === 'final' ? 'Rendering the final video (with motion blur)…' : 'Rendering a quick preview…');
        let last = 0;
        // The export runs in its own process: rendering is the heaviest thing the app does, and if
        // it ever runs out of memory it must fail as one job, not take the whole Studio down.
        const motionBlur = b.motionBlur ?? quality === 'final';
        const args = ['render', '--quality', quality, '--width', String(width), '--fps', String(fps), '--out', out, '--force',
          '--motion-blur', motionBlur ? 'on' : 'off', '--loudness', isFinite(Number(loudness)) ? String(loudness) : 'off',
          ...(b.audio === false ? ['--no-audio'] : []), ...(alpha ? ['--alpha', alpha] : [])];
        runCli(dir, args, (d, n) => { j.done = d; j.total = n; if (Date.now() - last > 250) { last = Date.now(); emit(id, 'job', j); } }, j.id)
          .then(async (rr) => {
            // A killed ffmpeg can hold the half-written file for a moment on Windows: retry the delete.
            if ((j as Job & { stopped?: boolean }).stopped) { await removeSoon(out); return finish(j, 'error', 'Export stopped.'); }
            if (!rr.ok) throw new Error(exportError(String((rr.error as { message?: string })?.message ?? 'the export failed')));
            const r = rr as unknown as { file: string; width: number; height: number; fps: number };
            // A caption file beside it, and the finished file measured for where it's going.
            let subtitles: string | undefined;
            if (b.subtitles !== false && l.project.cues?.words?.length) {
              const { captionCues, toSrt } = await import('../render/subtitles.js');
              subtitles = basename(out).replace(/\.[a-z0-9]+$/i, '.srt');
              writeFileSync(join(dir, 'renders', subtitles), toSrt(captionCues(l.project)));
            }
            j.message = 'Checking the finished file…'; emit(id, 'job', j);
            const check = alpha ? undefined : await checkVideo(r.file, { platform }).catch(() => undefined);
            finish(j, 'done', `Saved ${basename(r.file)} (${r.width}×${r.height}, ${r.fps} fps).`, { ...r, url: `/api/p/${id}/files/renders/${basename(r.file)}`, name: basename(r.file), subtitles, check: check && { loudness: check.loudness, findings: check.findings, platform: PLATFORMS[platform]?.name } });
          })
          .catch((e: Error) => finish(j, 'error', e.message));
        return { ok: true, job: j };
      }
      case 'reflow': {
        // The same video in another shape, as a new project (child process: rebuilds every scene).
        const aspect = String(b.aspect ?? '');
        if (!['16x9', '9x16', '1x1'].includes(aspect)) throw new HttpError(400, 'shape must be 16x9, 9x16 or 1x1');
        const target = join(root, `${id}-${aspect}`);
        let outDir = target, n = 2;
        while (existsSync(join(outDir, 'project.json'))) outDir = `${target}-${n++}`;
        const j = newJob(id, 'reflow', `Rebuilding the video as ${aspect.replace('x', ':')}…`);
        void runCli(dir, ['reflow', '--aspect', aspect, '--out', outDir]).then((r) => {
          if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed'));
          finish(j, 'done', r.mode === 'rebuilt' ? 'Done: every scene was laid out again for the new shape.' : 'Done: elements were moved and scaled to the new shape; give it a look.', { ...r, project: basename(outDir) });
        });
        return { ok: true, job: j };
      }
      case 'brand': {
        const site = String(b.url ?? '').trim();
        if (!/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$|^https?:\/\//i.test(site)) throw new HttpError(400, 'Type a website, e.g. example.com');
        const j = newJob(id, 'brand', `Reading ${site}…`);
        void runCli(dir, ['brand', site, '--apply']).then((r) => {
          if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'could not read the site'));
          const fonts = (r.fonts as string[] | undefined)?.length ? ` Fonts: ${(r.fonts as string[]).join(', ')}.` : '';
          finish(j, 'done', `${r.name ?? site}: colours applied.${fonts}${r.note ? ` ${r.note}` : ''}`, r);
        });
        return { ok: true, job: j };
      }
      case 'sound-design': {
        // Music composed to the cut and effects on the moments that matter (child process: a few seconds).
        const args = ['sound', 'design', ...(b.mood && b.mood !== 'auto' ? ['--mood', String(b.mood)] : []), ...(b.music === false ? ['--no-music'] : []), ...(b.sfx === false ? ['--no-sfx'] : [])];
        const j = newJob(id, 'sound-design', b.music === false ? 'Placing sound effects…' : 'Composing music and placing sound effects…');
        void runCli(dir, args).then((r) => {
          if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed'));
          const fx = (r.sfx as unknown[] | undefined)?.length ?? 0;
          finish(j, 'done', `${r.mood ? `Music: ${r.mood}${r.bpm ? `, ${r.bpm} BPM` : ''}. ` : ''}${fx} sound effect${fx === 1 ? '' : 's'} placed.`, r);
        });
        return { ok: true, job: j };
      }
      case 'sound-clear': {
        const j = newJob(id, 'sound-clear', 'Removing generated music and effects…');
        void runCli(dir, ['sound', 'clear']).then((r) => finish(j, r.ok ? 'done' : 'error', r.ok ? 'Generated music and effects removed (your own sounds stay).' : 'failed', r));
        return { ok: true, job: j };
      }
      case 'sound-add': {
        const sid = String(b.id ?? '');
        if (!/^(ov:[\w-]+|[a-z0-9-]+)$/.test(sid)) throw new HttpError(400, 'unknown sound');
        const j = newJob(id, 'sound-add', sid.startsWith('ov:') ? 'Fetching the sound…' : 'Adding the sound…');
        void runCli(dir, ['sounds', 'add', sid, '--at', String(Math.max(0, Math.round(Number(b.at ?? 0)))), ...(b.lane ? ['--lane', String(b.lane)] : []), ...(b.variant ? ['--variant', String(b.variant)] : []), ...(b.music ? ['--music'] : [])]).then((r) => {
          if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed'));
          finish(j, 'done', `Added ${(r.clip as { name?: string })?.name ?? 'the sound'}.`, r);
        });
        return { ok: true, job: j };
      }
      case 'beats':
      case 'snap': {
        // Music: find the beat (child process: decoding and analysis take a few seconds), or cut on it.
        const j = newJob(id, action, action === 'beats' ? 'Listening for the beat…' : 'Moving cuts onto the beat…');
        void runCli(dir, ['audio', action, ...(b.track ? ['--track', String(b.track)] : [])]).then((r) => {
          if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'failed'));
          if (action === 'beats') finish(j, 'done', `${r.bpm} BPM: ${r.beats} beats in ${r.bars} bars${(r.moments as unknown[])?.length ? `, ${(r.moments as unknown[]).length} big moments` : ''}.`, r);
          else finish(j, 'done', (r.moved as unknown[])?.length ? `Moved ${(r.moved as unknown[]).length} cuts onto the beat.` : 'Every cut is already on the beat (or a word is in the way).', r);
        });
        return { ok: true, job: j };
      }
      case 'ai-edit': {
        // Prompt-to-edit from the editor. Runs as a job; the editor reloads via the change event.
        if (gen.isBusy(id)) throw new HttpError(409, 'This video is still being built; try again when it finishes.');
        const req: EditRequest = { prompt: String(b.prompt ?? '').slice(0, 2000), model: (['sonnet', 'opus', 'haiku', 'local'].includes(String(b.model)) ? b.model : 'sonnet') as EditRequest['model'], scope: (['element', 'scene', 'video'].includes(String(b.scope)) ? b.scope : 'scene') as EditRequest['scope'], sceneId: b.sceneId as string | undefined, layerId: b.layerId as string | undefined, frame: b.frame as number | undefined };
        if (req.prompt.trim().length < 2) throw new HttpError(400, 'Describe the change first.');
        const j = newJob(id, 'ai-edit', 'Thinking…');
        runAiEdit(dir, req, human, (m, f) => progressJob(j, m, f))
          .then((r) => {
            if (r.rebuild === 'full') { finish(j, 'done', `${r.summary} Re-recording the voice and rebuilding…`, r); void gen.rebuild(id); }
            else finish(j, 'done', r.summary, r);
          })
          .catch((e: Error) => finish(j, 'error', e.message));
        return { ok: true, job: j };
      }
      case 'reveal': {
        const f = b.file ? join(dir, 'renders', basename(String(b.file))) : dir;
        if (process.platform === 'win32') execFile('explorer.exe', b.file ? [`/select,${f}`] : [f]);
        else execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [b.file ? dirname(f) : f]);
        return { ok: true };
      }
      case 'duplicate': {
        const nid = uniqueId(slug(`${l.project.meta.title} copy`));
        cpSync(dir, join(root, nid), { recursive: true, filter: (src) => !/[\\/](renders|\.animagen)([\\/]|$)/.test(src.slice(dir.length)) });
        const p = JSON.parse(readFileSync(join(root, nid, 'project.json'), 'utf8')) as Project;
        p.id = nid; p.meta = { ...p.meta, title: `${p.meta.title} (copy)`, rev: 1, updatedBy: human, updatedAt: new Date().toISOString() };
        create(join(root, nid), p);
        return { ok: true, id: nid };
      }
      case 'trash': {
        if (o.legacyDir && id === legacyId) throw new HttpError(400, 'this project was opened directly; close it first');
        const tdir = join(root, '.trash');
        mkdirSync(tdir, { recursive: true });
        watchers.get(id)?.close(); watchers.delete(id);
        renameSync(dir, join(tdir, `${id}-${Date.now()}`));
        return { ok: true, trashed: id, where: tdir };
      }
      default: throw new HttpError(404, 'unknown action');
    }
    return { ok: true, rev: out.project.meta.rev };
  }

  const uniqueId = (base: string) => { let id = base, i = 2; while (existsSync(join(root, id))) id = `${base}-${i++}`; return id; };

  /** New project from the home page: blank, from a script (one scene per paragraph), or a copy. */
  function createProject(b: Record<string, unknown>) {
    const title = String(b.title ?? '').trim() || 'Untitled video';
    const id = uniqueId(slug(title));
    const dir = join(root, id);
    const p = newProject({ id, title, aspect: String(b.aspect ?? '16x9'), fps: Number(b.fps ?? 30), mode: 'autopilot' });
    p.meta.updatedBy = human;
    const script = String(b.script ?? '').trim();
    if (b.start === 'script' && script) {
      const paras = script.split(/\n\s*\n/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40);
      const wpm = 150;
      p.story = { storylines: [], beats: paras.map((t, i) => ({ id: `b${String(i + 1).padStart(2, '0')}`, intent: t.slice(0, 80), vo: t })) } as Project['story'];
      p.scenes = paras.map((t, i): Scene => {
        const words = t.split(' ').length;
        const secs = Math.max(2.5, (words / wpm) * 60 + 1.2);
        const n = String(i + 1).padStart(2, '0');
        const fmt = p.formats[0];
        const unit = Math.min(fmt.w, fmt.h);
        return {
          id: `s${n}`, name: t.split(' ').slice(0, 4).join(' '), durationFrames: Math.round(secs * p.timebase.fps), background: '{color.bg}', beatIds: [`b${n}`],
          ...(i > 0 ? { transitionIn: { preset: 'cut.crossfade' } } : {}),
          storyboard: { keyframes: [] },
          // Ids are unique across the whole project (scene-suffixed).
          layers: [{ id: `line${n}`, type: 'text', anchor: 'center', props: { text: t, size: Math.round(unit * (words > 14 ? 0.05 : 0.068)), weight: 650, color: '{color.fg}', font: '{type.family.display}', maxWidth: Math.round(fmt.w * 0.72) } }],
          motions: [{ id: `m_line${n}_in`, preset: 'enter.perWord', target: `line${n}`, at: 4 }, { id: `m_push${n}`, preset: 'ambient.push', target: 'camera', at: 0, params: { zoomTo: 1.03 } }],
        } as Scene;
      });
    }
    create(dir, p);
    for (const d of ['assets', 'audio', 'refs', 'renders']) mkdirSync(join(dir, d), { recursive: true });
    return { ok: true, id };
  }

  const legacyPaths = new Set(['/project', '/lint', '/events', '/comment', '/approve', '/request-changes', '/resolve', '/patch', '/undo', '/redo']);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let path = url.pathname;
    // Legacy single-project endpoints map onto the opened project.
    if (legacyId && (legacyPaths.has(path) || path.startsWith('/files/'))) path = `/api/p/${legacyId}${path}`;
    try {
      if (req.method === 'GET') {
        if (path === '/' || path === '/index.html') return send(res, 200, readFileSync(join(here, 'studio.html'), 'utf8'), TYPES['.html']);
        if (path === '/studio.js') return send(res, 200, readFileSync(join(here, 'studio.js'), 'utf8'), TYPES['.js']);
        if (path === '/api/config') return send(res, 200, { human, root, openProject: legacyId ?? null });
        if (path === '/api/projects') return send(res, 200, listProjects());
        if (path === '/api/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
          res.write(': hi\n\n');
          homeClients.add(res);
          req.on('close', () => homeClients.delete(res));
          return;
        }
        if (path === '/fonts/list') {
          const fams = new Map<string, number>();
          for (const f of systemFaces()) fams.set(f.family, (fams.get(f.family) ?? 0) + 1);
          return send(res, 200, [...fams.entries()].filter(([n]) => n && !/^(Marlett|Webdings|Wingdings.*|Symbol|MT Extra|HoloLens.*|Segoe MDL2.*|Segoe Fluent.*)$/i.test(n)).sort((a, b) => a[0].localeCompare(b[0])).map(([family, faces]) => ({ family, faces })));
        }
        if (path === '/fonts/family') {
          const pid = url.searchParams.get('project');
          if (pid) { try { const d = dirOf(pid); registerProjectFonts(load(d).project, d); } catch { /* ignore */ } }
          return send(res, 200, facesFor(url.searchParams.get('name') ?? '').map(({ file: _f, ...info }) => info));
        }
        if (path === '/fonts/file') {
          const face = faceByKey(url.searchParams.get('key') ?? '');
          if (!face) return send(res, 404, { error: 'unknown font' });
          res.writeHead(200, { 'content-type': 'font/ttf', 'cache-control': 'max-age=3600' });
          return res.end(readFileSync(face.file));
        }
        if (path === '/api/sounds') {
          const lib = await import('../sound/library.js');
          return send(res, 200, { sfx: lib.sfxCatalog(), moods: lib.moodCatalog() });
        }
        if (path === '/api/sounds/preview') {
          // A built-in effect's bytes (plain octet-stream, see /sound).
          const lib = await import('../sound/library.js');
          const f = lib.sfxFile(String(url.searchParams.get('id') ?? ''), Number(url.searchParams.get('v') ?? 0));
          return sendFile(res, f, { 'content-type': 'application/octet-stream', 'cache-control': 'private, max-age=86400' });
        }
        if (path === '/api/sounds/search') {
          const lib = await import('../sound/library.js');
          const kind = url.searchParams.get('kind');
          const results = await lib.searchOnline(String(url.searchParams.get('q') ?? ''), { kind: kind === 'music' || kind === 'sound_effect' ? kind : undefined });
          for (const r of results) onlineSeen.set(r.id, r.url);
          return send(res, 200, results);
        }
        if (path === '/api/sounds/online-preview') {
          // Proxy for previews of search results only (never an arbitrary URL), as plain bytes.
          const src = onlineSeen.get(String(url.searchParams.get('id') ?? ''));
          if (!src) return send(res, 404, { error: 'search first' });
          const r = await fetch(src, { headers: { 'user-agent': 'AnimaGen/1.0' }, signal: AbortSignal.timeout(30000) });
          if (!r.ok) return send(res, 502, { error: `HTTP ${r.status}` });
          const buf = Buffer.from(await r.arrayBuffer());
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': buf.length });
          return res.end(buf);
        }
        const cg = await chars.get(path, url, res);
        if (cg === null) return;
        if (cg !== undefined) return send(res, 200, cg);
        const gg = await gen.get(path, url);
        if (gg !== undefined) return send(res, 200, gg);
        const m = /^\/api\/p\/([^/]+)\/(.*)$/.exec(path);
        if (m) {
          const id = decodeURIComponent(m[1]);
          const rest = m[2];
          const dir = dirOf(id);
          if (rest === 'project') { ensureWatch(id); return send(res, 200, { project: load(dir).project, human, id, jobs: [...jobs.values()].filter((j) => j.project === id && (j.status === 'running' || Date.now() - (j.endedAt ?? j.startedAt) < 60_000)) }); }
          if (rest === 'lint') return send(res, 200, await runLint(id));
          if (rest === 'sound') {
            // Sound bytes for the editor's Web Audio mixer. Deliberately not an audio URL or type:
            // download managers (IDM and the like) grab any .wav/.mp3 a page loads and pop up a download.
            const enc = url.searchParams.get('f');
            const rel = normalize(enc ? Buffer.from(enc.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : String(url.searchParams.get('path') ?? '')).replace(/^[/\\]+/, '');
            const file = join(dir, rel);
            if (!rel || rel.includes('..') || !file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: 'not found' });
            return sendFile(res, file, { 'content-type': 'application/octet-stream', 'cache-control': url.searchParams.get('v') ? 'private, max-age=31536000, immutable' : 'no-store' });
          }
          if (rest === 'web') {
            // The current bake per web layer (stale: captured from an older page) and where Live pages are served.
            const { bestBake, hasAnyBake } = await import('../render/webcache.js');
            const { servePages } = await import('../render/webbake.js');
            const project = load(dir).project, fps = project.timebase.fps;
            const live = (livePages[dir] ??= servePages(dir, { bridge: true }));
            const srvL = await live;
            const out: Record<string, unknown> = {};
            const walk = (ls: Layer[] = []) => { for (const ly of ls) { if (ly.type === 'web') { srvL.vars.set(ly.id, ly.web?.vars ?? {}); const b = bestBake(dir, ly, fps); out[ly.id] = b ? { ...b.meta, key: b.key, size: b.size, liveBase: srvL.base } : { stale: hasAnyBake(dir, ly.id), liveBase: srvL.base, frames: [] }; } walk(ly.children); } };
            for (const sc of project.scenes) walk(sc.layers);
            return send(res, 200, { ...out, liveBase: srvL.base });
          }
          if (rest === 'webframe') {
            // One baked frame, as opaque bytes like /sound.
            const { webCacheDir } = await import('../render/webcache.js');
            const layer = String(url.searchParams.get('layer') ?? ''), key = String(url.searchParams.get('key') ?? ''), size = String(url.searchParams.get('size') ?? '');
            const i = Math.max(0, Math.floor(Number(url.searchParams.get('i') ?? 0)));
            if (!/^[A-Za-z0-9_.-]+$/.test(layer) || !/^[0-9a-f]+$/.test(key) || !/^\d+x\d+$/.test(size)) return send(res, 404, { error: 'not found' });
            const [w, h] = size.split('x').map(Number);
            const file = join(webCacheDir(dir, layer, key, [w, h]), `f${String(i).padStart(6, '0')}.png`);
            if (!existsSync(file)) return send(res, 404, { error: 'not found' });
            return sendFile(res, file, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
          }
          if (rest === 'audio') {
            // What the editor needs to show and play the sound: does each file exist, and a version key.
            return send(res, 200, (load(dir).project.audio?.tracks ?? []).map((t) => {
              const f = join(dir, t.path);
              const st = existsSync(f) ? statSync(f) : null;
              return { id: t.id, path: t.path, exists: !!st, size: st?.size ?? 0, version: st ? `${Math.round(st.mtimeMs)}-${st.size}` : '' };
            }));
          }
          if (rest === 'history') return send(res, 200, readHistory(dir).slice(-Number(url.searchParams.get('last') ?? 50)));
          if (rest === 'thumb.png') {
            const f = url.searchParams.get('f');
            return send(res, 200, await thumb(id, f ? Number(f) : undefined, Math.min(960, Number(url.searchParams.get('w') ?? 480))), 'image/png');
          }
          if (rest === 'events') {
            ensureWatch(id);
            res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
            res.write(': hi\n\n');
            if (!clients.has(id)) clients.set(id, new Set());
            clients.get(id)!.add(res);
            req.on('close', () => clients.get(id)?.delete(res));
            return;
          }
          if (rest === 'renders') {
            const rdir = join(dir, 'renders');
            const list = existsSync(rdir) ? readdirSync(rdir).filter((f) => /\.(mp4|mov|webm)$/i.test(f)).map((f) => { const st = statSync(join(rdir, f)); return { name: f, size: st.size, mtime: st.mtimeMs, url: `/api/p/${id}/files/renders/${f}` }; }).sort((a, b) => b.mtime - a.mtime) : [];
            return send(res, 200, list);
          }
          if (rest.startsWith('files/')) {
            const rel = normalize(decodeURIComponent(rest.slice(6))).replace(/^[/\\]+/, '');
            const file = join(dir, rel);
            if (rel.includes('..') || !file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: 'not found' });
            const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
            const size = statSync(file).size;
            // Range requests so <video>/<audio> can seek.
            const range = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range ?? ''));
            if (range) {
              const start = range[1] ? Number(range[1]) : 0;
              const end = range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
              res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
              return void createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
            }
            return sendFile(res, file, { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
          }
        }
        return send(res, 404, { error: 'not found' });
      }
      if (req.method === 'POST') {
        // Writes are the human's. Same-origin only.
        const origin = req.headers.origin;
        if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'cross-origin' });
        if (path === '/api/projects') return send(res, 200, createProject(await body(req)));
        if (path === '/api/reverse') {
          // Recreate a reference video as an editable project (Phase 6). The upload is the raw file.
          const name = basename(url.searchParams.get('name') ?? 'reference.mp4').replace(/[^A-Za-z0-9 ._-]/g, '_');
          if (!/\.(mp4|mov|webm|mkv|m4v|gif)$/i.test(name)) return send(res, 400, { error: 'Choose a video file (MP4, MOV, WebM, MKV or GIF).' });
          const tmp = join(tmpdir(), `animagen-ref-${Date.now()}-${name}`);
          await saveUpload(req, tmp, 4 * 1024 ** 3);
          const id = uniqueId(slug(`recreate ${name.replace(/\.[a-z0-9]+$/i, '')}`));
          const outDir = join(root, id);
          const j = newJob(id, 'reverse', 'Studying the video: shots, colours, shapes and motion…');
          const args = ['reverse', tmp, '--out', outDir, '--title', `${name.replace(/[.][a-z0-9]+$/i, '')} (recreated)`, ...(url.searchParams.get('keepAudio') === '0' ? ['--no-audio'] : [])];
          void runCli(outDir, args).then((r) => {
            try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
            if (!r.ok) return finish(j, 'error', String((r.error as { message?: string })?.message ?? 'could not recreate the video'));
            finish(j, 'done', `Rebuilt ${r.shots} shots with ${r.objects} editable shapes${r.text ? ` and ${r.text} text blocks to retype` : ''}.`, { ...r, project: id });
          });
          return send(res, 200, { ok: true, job: j, project: id });
        }
        const cp = await chars.post(path, url, req);
        if (cp !== undefined) return send(res, 200, cp);
        const gp = await gen.post(path, req);
        if (gp !== undefined) return send(res, 200, gp);
        const m = /^\/api\/p\/([^/]+)\/([a-z-]+)$/.exec(path);
        if (m) {
          const r = await projectPost(decodeURIComponent(m[1]), m[2], req, url);
          return send(res, 200, r);
        }
        return send(res, 404, { error: 'not found' });
      }
      send(res, 405, { error: 'method' });
    } catch (e) {
      const err = e as Error & { status?: number; code?: string };
      const status = err.status ?? (err.code === 'E_STALE_REV' ? 409 : err.code === 'E_LOCKED' ? 423 : 500);
      if (!res.headersSent) send(res, status, { error: err.message, code: err.code });
    }
  });
  await new Promise<void>((r, rej) => { server.once('error', rej); server.listen(o.port ?? 5180, '127.0.0.1', r); });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
}
