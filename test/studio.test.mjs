// AnimaGen Studio (the standalone app): multi-project API, creation from a
// script, human edits with undo/redo, styles, thumbnails, export jobs,
// duplicate/trash, and the browser font-cache regression behind the editor stutter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const CLI = resolve('bin/animagen.mjs');
const root = mkdtempSync(join(tmpdir(), 'animagen-studio-'));
const PORT = 5195;
const base = `http://127.0.0.1:${PORT}`;
let srv;

const getJ = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json() }; };
const postJ = async (p, b = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
const proj = (id) => JSON.parse(readFileSync(join(root, id, 'project.json'), 'utf8'));

test('studio starts and serves the app', async () => {
  srv = spawn('node', [CLI, 'studio', '--root', root, '--port', String(PORT), '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { srv.stdout.once('data', res); srv.once('error', rej); setTimeout(() => rej(new Error('server timeout')), 10000); });
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /studio\.js/);
  assert.equal((await fetch(base + '/studio.js')).status, 200);
  assert.deepEqual((await getJ('/api/projects')).body, []);
});

let id;
test('new video from a script: one scene per paragraph, unique ids, lint-clean', async () => {
  const r = await postJ('/api/projects', { title: 'Bees', aspect: '9x16', fps: 30, start: 'script', script: 'Bees dance.\n\nThe angle points to flowers.\n\nThe length says how far.' });
  assert.equal(r.status, 200);
  id = r.body.id;
  const p = proj(id);
  assert.equal(p.scenes.length, 3);
  assert.deepEqual([p.formats[0].w, p.formats[0].h], [1080, 1920]);
  const ids = p.scenes.flatMap((s) => [...s.layers.map((l) => l.id), ...(s.motions ?? []).map((m) => m.id)]);
  assert.equal(new Set(ids).size, ids.length, 'layer and motion ids are unique across the project');
  const lint = JSON.parse(execFileSync('node', [CLI, 'lint', '--project', join(root, id), '--json'], { encoding: 'utf8' }));
  assert.equal(lint.counts.error, 0, JSON.stringify(lint.findings.filter((f) => f.severity === 'error')));
  const list = (await getJ('/api/projects')).body;
  assert.equal(list[0].id, id);
  assert.ok(list[0].seconds > 3);
});

test('human edits: validated patch, undo, redo, and redo is dropped after a new edit', async () => {
  const size = () => proj(id).scenes[0].layers[0].props.size;
  const s0 = size();
  let r = await postJ(`/api/p/${id}/patch`, { ops: [{ op: 'add', path: '/scenes/s01/layers/line01/props/size', value: 99 }], expectRev: proj(id).meta.rev });
  assert.equal(r.status, 200);
  assert.equal(size(), 99);
  assert.equal(proj(id).meta.updatedBy.startsWith('human:'), true);
  r = await postJ(`/api/p/${id}/patch`, { ops: [{ op: 'add', path: '/scenes/s01/durationFrames', value: -5 }], expectRev: proj(id).meta.rev });
  assert.equal(r.status, 422, 'invalid edit rejected');
  r = await postJ(`/api/p/${id}/patch`, { ops: [{ op: 'add', path: '/scenes/s01/layers/line01/props/size', value: 50 }], expectRev: 1 });
  assert.equal(r.status, 409, 'stale revision rejected');
  assert.equal((await postJ(`/api/p/${id}/undo`)).status, 200);
  assert.equal(size(), s0);
  assert.equal((await postJ(`/api/p/${id}/redo`)).status, 200);
  assert.equal(size(), 99);
  assert.equal((await postJ(`/api/p/${id}/undo`)).status, 200);
  await postJ(`/api/p/${id}/patch`, { ops: [{ op: 'add', path: '/scenes/s01/layers/line01/props/size', value: 70 }] });
  assert.equal((await postJ(`/api/p/${id}/redo`)).status, 409, 'a new edit clears redo');
  assert.equal(size(), 70);
});

test('style from the UI: whole video, one scene, and back to original', async () => {
  await postJ(`/api/p/${id}/style`, { kit: 'riso', params: { grain: 0.2 } });
  assert.equal(proj(id).style.kit, 'riso');
  await postJ(`/api/p/${id}/style`, { kit: 'pixel', scene: 's02' });
  assert.equal(proj(id).scenes[1].style.kit, 'pixel');
  await postJ(`/api/p/${id}/style`, { kit: null });
  await postJ(`/api/p/${id}/style`, { kit: null, scene: 's02' });
  assert.equal(proj(id).style, undefined);
  assert.equal(proj(id).scenes[1].style, undefined);
});

test('thumbnails, notes and quick export with progress', async () => {
  const png = Buffer.from(await (await fetch(`${base}/api/p/${id}/thumb.png?w=240`)).arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal((await postJ(`/api/p/${id}/comment`, { sceneId: 's01', frame: 10, text: 'bigger please' })).status, 200);
  assert.equal((await getJ('/api/projects')).body[0].openNotes, 1);
  const r = await postJ(`/api/p/${id}/render`, { quality: 'draft', res: '480p', fps: 30, audio: false });
  assert.equal(r.body.ok, true);
  assert.equal(r.body.job.kind, 'render');
  const t0 = Date.now();
  let renders = [];
  while (Date.now() - t0 < 60000) {
    renders = (await getJ(`/api/p/${id}/renders`)).body;
    const job = (await getJ(`/api/p/${id}/project`)).body.jobs.find((j) => j.id === r.body.job.id);
    if (job?.status === 'done') break;
    if (job?.status === 'error') assert.fail(job.message);
    await new Promise((res) => setTimeout(res, 500));
  }
  assert.equal(renders.length, 1);
  assert.match(renders[0].name, /^preview-480p-30fps-/);
  const head = await fetch(`${base}${renders[0].url}`, { headers: { range: 'bytes=0-99' } });
  assert.equal(head.status, 206, 'videos are seekable (range requests)');
  const full = await fetch(`${base}${renders[0].url}`);
  assert.equal(Number(full.headers.get('content-length')), renders[0].size, 'whole files are streamed with their length');
});

test('exports run in their own process: stopping one leaves Studio running and no file behind', async () => {
  const r = await postJ(`/api/p/${id}/render`, { quality: 'final', res: '1080p', fps: 60, audio: false, force: true });
  const jid = r.body.job.id;
  const job = async () => (await getJ(`/api/p/${id}/project`)).body.jobs.find((j) => j.id === jid);
  const t0 = Date.now();
  while (Date.now() - t0 < 30000 && !((await job())?.done > 0)) await new Promise((res) => setTimeout(res, 300));
  assert.equal((await postJ(`/api/p/${id}/stop-job`, { job: jid })).body.ok, true);
  let j;
  while (Date.now() - t0 < 60000 && (j = await job())?.status === 'running') await new Promise((res) => setTimeout(res, 300));
  assert.equal(j.status, 'error');
  assert.match(j.message, /stopped/i);
  assert.equal((await getJ(`/api/p/${id}/renders`)).body.filter((x) => x.name.startsWith('final')).length, 0, 'the half-written file is removed');
  assert.equal((await getJ('/api/config')).status, 200, 'Studio is still serving');
});

test('duplicate and trash keep the projects folder tidy', async () => {
  const d = await postJ(`/api/p/${id}/duplicate`);
  assert.ok(existsSync(join(root, d.body.id, 'project.json')));
  assert.equal(proj(d.body.id).meta.rev, 1);
  assert.ok(!existsSync(join(root, d.body.id, 'renders', 'x')), 'renders are not copied');
  assert.equal((await postJ(`/api/p/${d.body.id}/trash`)).status, 200);
  assert.ok(!existsSync(join(root, d.body.id)));
  assert.equal(readdirSync(join(root, '.trash')).length, 1);
  // Deleting a watched project folder behind the app's back must not crash the server.
  rmSync(join(root, id), { recursive: true, force: true });
  await new Promise((res) => setTimeout(res, 300));
  assert.equal((await getJ('/api/projects')).status, 200);
});

test('glyph text never caches "no font" (fonts load asynchronously in the browser)', async () => {
  const out = join(root, 'fonts.mjs');
  await build({ entryPoints: ['src/core/fonts.ts'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });
  const { GlyphText } = await import(pathToFileURL(out).href);
  const faces = [];
  class P { constructor() {} }
  const g = new GlyphText({ faces: () => faces }, P);
  const spec = { family: 'X', weight: 700, italic: false, size: 64 };
  assert.equal(g.face(spec), null, 'nothing loaded yet');
  faces.push({ key: 'k', family: 'X', weight: 700, italic: false, font: { charToGlyphIndex: () => 1 } });
  assert.equal(g.face(spec)?.key, 'k', 'found once the font arrives (this miss was cached forever before)');
});

// --- Web layers in Studio ---
const wbOut = join(root, 'webbrowser.mjs');
await build({ entryPoints: ['src/render/webbrowser.ts'], bundle: true, format: 'esm', platform: 'node', packages: 'external', outfile: wbOut, logLevel: 'silent' });
const hasBrowser = !!(await import(pathToFileURL(wbOut).href)).findBrowser();

test('bake job serves frames', { skip: !hasBrowser }, async () => {
  execFileSync('node', [CLI, 'init', join(root, 'webby'), '--json']);
  execFileSync('node', [CLI, 'web', 'new', 'hello', '--project', join(root, 'webby'), '--json']);
  const r = await postJ('/api/p/webby/web-bake', {});
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  const t0 = Date.now();
  let job;
  while (Date.now() - t0 < 90000) {
    job = (await getJ('/api/p/webby/project')).body.jobs.find((j) => j.id === r.body.job.id);
    if (job?.status !== 'running') break;
    await new Promise((res) => setTimeout(res, 500));
  }
  assert.equal(job?.status, 'done', job?.message);
  const meta = (await getJ('/api/p/webby/web')).body;
  assert.ok(meta.hello?.frames?.length > 0, JSON.stringify(meta));
  const f = await fetch(`${base}/api/p/webby/webframe?layer=hello&key=${meta.hello.key}&size=${meta.hello.size}&i=${meta.hello.frames[0]}`);
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'application/octet-stream');
  assert.equal(Buffer.from(await f.arrayBuffer()).subarray(1, 4).toString(), 'PNG');
});

test('live pages come from another origin, with a seek bridge (review I8)', { skip: !hasBrowser }, async () => {
  const meta = (await getJ('/api/p/webby/web')).body;
  assert.ok(meta.liveBase, JSON.stringify(meta));
  assert.notEqual(new URL(meta.liveBase).port, String(PORT));
  const html = await (await fetch(`${meta.liveBase}/web/hello/index.html`)).text();
  assert.match(html, /agSeek/);
});

test('unknown web layer is 404', async () => {
  assert.equal((await fetch(`${base}/api/p/${id}/webframe?layer=nope&i=0`)).status, 404);
});

test('cleanup', () => {
  srv?.kill();
  rmSync(root, { recursive: true, force: true });
});
