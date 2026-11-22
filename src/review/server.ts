// Review server: serves the review page, the live project (SSE on change),
// project assets, lint results, and human-only write endpoints
// (comments, approve, request changes, resolve).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, watch, statSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { userInfo } from 'node:os';
import { load, patchProject, readHistory, save, snapshot } from '../project/store.js';
import { validateSchema } from '../project/validate.js';
import { prepare } from '../core/evaluate.js';
import type { PatchOp } from '../project/idpath.js';
import { approve, requestChanges, addComment, resolveComment } from '../project/pipeline.js';
import { lint } from '../lint/lint.js';
import { nodeMeasurer, loadAssets, imageSizer } from '../render/node.js';
import { facesFor, faceByKey, registerProjectFonts, nodeGlyphText } from '../render/fonts-node.js';

const here = dirname(fileURLToPath(import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2',
};

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((res, rej) => {
    let s = '';
    req.on('data', (d) => (s += d));
    req.on('end', () => { try { res(s ? JSON.parse(s) : {}); } catch (e) { rej(e); } });
  });
}

function send(res: ServerResponse, code: number, data: unknown, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(data) : (data as string | Buffer));
}

export async function startReview(dir: string, port = 5180): Promise<string> {
  const human = `human:${userInfo().username}`;
  const clients = new Set<ServerResponse>();
  let lastLint: unknown = null;
  let lintRev = -1;

  const runLint = async () => {
    const l = load(dir);
    if (lintRev === l.project.meta.rev && lastLint) return lastLint;
    const images = await loadAssets(l.project, dir).catch(() => new Map());
    lastLint = lint(l.project, { measurer: nodeMeasurer(), glyphs: nodeGlyphText(), dir, imageSize: imageSizer(images) });
    lintRev = l.project.meta.rev;
    return lastLint;
  };

  let timer: NodeJS.Timeout | null = null;
  watch(join(dir, 'project.json'), () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      for (const c of clients) c.write(`event: changed\ndata: {}\n\n`);
    }, 120);
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      if (req.method === 'GET') {
        if (url.pathname === '/') return send(res, 200, readFileSync(join(here, 'review.html'), 'utf8'), TYPES['.html']);
        if (url.pathname === '/app.js') return send(res, 200, readFileSync(join(here, 'review-app.js'), 'utf8'), TYPES['.js']);
        if (url.pathname === '/project') {
          const l = load(dir);
          return send(res, 200, { project: l.project, human });
        }
        if (url.pathname === '/lint') return send(res, 200, await runLint());
        if (url.pathname === '/fonts/family') {
          registerProjectFonts(load(dir).project, dir);
          const faces = facesFor(url.searchParams.get('name') ?? '').map(({ file: _f, ...info }) => info);
          return send(res, 200, faces);
        }
        if (url.pathname === '/fonts/file') {
          const face = faceByKey(url.searchParams.get('key') ?? '');
          if (!face) return send(res, 404, { error: 'unknown font' });
          res.writeHead(200, { 'content-type': 'font/ttf', 'cache-control': 'max-age=3600' });
          return res.end(readFileSync(face.file));
        }
        if (url.pathname === '/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
          res.write(': hi\n\n');
          clients.add(res);
          req.on('close', () => clients.delete(res));
          return;
        }
        if (url.pathname.startsWith('/files/')) {
          const rel = normalize(decodeURIComponent(url.pathname.slice(7))).replace(/^[/\\]+/, '');
          const file = join(dir, rel);
          if (rel.includes('..') || !file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: 'not found' });
          return send(res, 200, readFileSync(file), TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream');
        }
        return send(res, 404, { error: 'not found' });
      }
      if (req.method === 'POST') {
        // Writes from the review page are the human's. Same-origin only.
        const origin = req.headers.origin;
        if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'cross-origin' });
        const b = await body(req);
        const l = load(dir);
        if (b.expectRev !== undefined && b.expectRev !== l.project.meta.rev) return send(res, 409, { error: `project changed (rev ${l.project.meta.rev}); reloaded`, rev: l.project.meta.rev });
        let out;
        switch (url.pathname) {
          case '/comment': out = addComment(l, String(b.sceneId), { author: human, text: String(b.text), frame: b.frame as number | undefined, box: b.box as [number, number, number, number] | undefined, at: new Date().toISOString() }).loaded; break;
          case '/approve': out = approve(l, { stage: String(b.stage), who: human, via: 'review-page', note: b.note as string | undefined }); break;
          case '/request-changes': out = requestChanges(l, { stage: String(b.stage), who: human, note: String(b.note ?? ''), sceneId: b.sceneId as string | undefined, frame: b.frame as number | undefined }); break;
          case '/resolve': out = resolveComment(l, String(b.id), human, b.note as string | undefined); break;
          case '/patch': {
            // The user's direct edits. Same rev-checked, validated path as the CLI; never partial.
            const ops = b.ops as PatchOp[];
            const trial = patchProject(l, ops, { who: human, changeRequest: 'edited in the review page', dryRun: true });
            const bad = validateSchema(trial.next);
            if (bad.length) return send(res, 422, { error: `edit rejected: ${bad[0].message}` });
            const errs = prepare(trial.next).errors;
            if (errs.length) return send(res, 422, { error: `edit rejected: ${errs[0]}` });
            out = patchProject(l, ops, { who: human, changeRequest: 'edited in the review page' }).loaded;
            break;
          }
          case '/undo': {
            // Revert the user's most recent edit, unless someone else has written since.
            const hist = readHistory(dir);
            const undone = new Set(hist.filter((e) => e.kind === 'undo').map((e) => Number(/undo rev (\d+)/.exec(e.note ?? '')?.[1])));
            const mineIdx = hist.map((e, i) => [e, i] as const).reverse().find(([e]) => e.kind === 'patch' && e.who === human && !undone.has(e.rev))?.[1];
            if (mineIdx === undefined) return send(res, 409, { error: 'nothing of yours to undo' });
            const mine = hist[mineIdx];
            const other = hist.slice(mineIdx + 1).find((e) => e.who !== human && e.kind !== 'begin' && e.kind !== 'end');
            if (other) return send(res, 409, { error: `can't undo: ${other.who} changed the project after your edit` });
            const snap = snapshot(dir, mine.rev - 1);
            if (!snap) return send(res, 409, { error: 'no snapshot to undo to' });
            out = save(l, snap, human, 'undo', `undo rev ${mine.rev}`);
            break;
          }
          default: return send(res, 404, { error: 'not found' });
        }
        return send(res, 200, { ok: true, rev: out.project.meta.rev });
      }
      send(res, 405, { error: 'method' });
    } catch (e) {
      send(res, 500, { error: (e as Error).message });
    }
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return `http://127.0.0.1:${port}/`;
}
