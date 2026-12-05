// Web layers (Phase A): any HTML page as a layer, baked frame-exact by a headless browser
// and drawn by the native engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CLI = resolve('bin/animagen.mjs');
const root = mkdtempSync(join(tmpdir(), 'animagen-web-'));
const run = (args, env = {}) => JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6, env: { ...process.env, ...env } }).trim().split('\n').pop());
const ag = (args, env) => { const j = run(args, env); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };
let n = 0;
/** A fresh project with one page at web/a/index.html. */
function project(page = '<!doctype html><div data-composition-id="a" data-duration="2"></div>') {
  const dir = join(root, `p${++n}`);
  ag(['init', dir]);
  mkdirSync(join(dir, 'web', 'a'), { recursive: true });
  writeFileSync(join(dir, 'web', 'a', 'index.html'), page);
  return dir;
}
function addLayer(dir, web, props = { x: 0, y: 0, w: 640, h: 360 }) {
  const rev = ag(['validate', '--project', dir]).rev;
  const ops = join(dir, 'ops.json');
  writeFileSync(ops, JSON.stringify([{ op: 'add', path: '/scenes/s01/layers/-', value: { id: 'w', type: 'web', web, props } }]));
  return run(['patch', 'apply', ops, '--expect-rev', String(rev), '--project', dir]);
}

test('web layer with src validates', () => {
  const dir = project();
  assert.equal(addLayer(dir, { src: 'web/a/index.html' }).ok, true);
  const v = ag(['validate', '--project', dir]);
  assert.equal(v.valid, true, JSON.stringify(v.findings));
});

test('web layer without src or block is an error', () => {
  const dir = project();
  addLayer(dir, {});
  const v = ag(['validate', '--project', dir]);
  assert.equal(v.valid, false);
  assert.ok(v.findings.some((f) => f.path === '/scenes/s01/layers/w/web'), JSON.stringify(v.findings));
});

test('missing page file is an error', () => {
  const dir = project();
  addLayer(dir, { src: 'web/nope.html' });
  const v = ag(['validate', '--project', dir]);
  assert.equal(v.valid, false);
  assert.ok(v.findings.some((f) => f.message.includes('nope.html')), JSON.stringify(v.findings));
});

// --- Task 3: page timing, viewport and fit (src/core/webtime.ts, browser-safe) ---
async function webtime() {
  const { build } = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const outfile = resolve('node_modules/.cache/animagen-test/webtime.mjs');
  await build({ entryPoints: [resolve('src/core/webtime.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile, logLevel: 'silent' });
  return import(pathToFileURL(outfile).href);
}

test('page time follows offset and rate, clamped to the page', async () => {
  const { webTime, webFrameIndex } = await webtime();
  assert.equal(webTime({ offset: 1, rate: 2 }, 30, 30, 10), 3);
  assert.equal(webTime({ offset: 1, rate: 2 }, 400, 30, 10), 10);
  assert.equal(webTime({ offset: 1, rate: 2 }, 0, 30, 10), 1);
  assert.equal(webTime({}, 15, 30, 10), 0.5);
  assert.equal(webFrameIndex({ offset: 1, rate: 2 }, 30, 30, 10), 90);
});

test('viewport defaults to the box shape, long side at least 1280', async () => {
  const { resolveViewport } = await webtime();
  assert.deepEqual(resolveViewport({}, 640, 360), [1280, 720]);
  assert.deepEqual(resolveViewport({}, 2000, 1000), [2000, 1000]);
  assert.deepEqual(resolveViewport({ viewport: [800, 800] }, 640, 360), [800, 800]);
  assert.deepEqual(resolveViewport({}, 360, 640), [720, 1280]);
});

test('fit: contain letterboxes, cover fills, stretch distorts', async () => {
  const { fitRect } = await webtime();
  const c = fitRect('contain', 800, 800, 1600, 900);
  assert.equal(c.dw, 900); assert.equal(c.dx, 350); assert.equal(c.sw, 800);
  const v = fitRect('cover', 800, 800, 1600, 900);
  assert.equal(v.dw, 1600); assert.equal(v.dh, 900); assert.equal(v.sh, 450); assert.equal(v.sy, 175);
  const s = fitRect('stretch', 800, 800, 1600, 900);
  assert.equal(s.dw, 1600); assert.equal(s.dh, 900); assert.equal(s.dx, 0);
  assert.deepEqual(fitRect(undefined, 800, 800, 1600, 900), c);
});
