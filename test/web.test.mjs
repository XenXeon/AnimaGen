// Web layers (Phase A): any HTML page as a layer, baked frame-exact by a headless browser
// and drawn by the native engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CLI = resolve('bin/animagen.mjs');
const root = mkdtempSync(join(tmpdir(), 'animagen-web-'));
const run = (args, env = {}) => {
  let out;
  try { out = execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout ?? ''); } // errors exit non-zero with their JSON on stdout
  return JSON.parse(out.trim().split('\n').pop());
};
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

// --- Task 4: browser driver and bake (src/render/webbake.ts) ---
async function webbake() {
  const { build } = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const outfile = resolve('node_modules/.cache/animagen-test/webbake.mjs');
  await build({ entryPoints: [resolve('src/render/webbake.ts')], bundle: true, format: 'esm', platform: 'node', packages: 'external', outfile, logLevel: 'silent', loader: { '.json': 'json' } });
  return import(pathToFileURL(outfile).href);
}
const { cpSync, readdirSync, statSync, readFileSync: readF, appendFileSync } = await import('node:fs');
/** A 90-frame project whose only page is the colors fixture, shown full frame. */
function colorsProject(page = 'test/fixtures/web/colors/index.html') {
  const dir = join(root, `c${++n}`);
  ag(['init', dir]);
  mkdirSync(join(dir, 'web', 'colors'), { recursive: true });
  cpSync(resolve(page), join(dir, 'web', 'colors', 'index.html'));
  const rev = ag(['validate', '--project', dir]).rev;
  const ops = join(dir, 'ops.json');
  writeFileSync(ops, JSON.stringify([{ op: 'add', path: '/scenes/s01/layers/-', value: { id: 'w', type: 'web', anchor: 'center', web: { src: 'web/colors/index.html' }, props: { x: 0, y: 0, w: 1920, h: 1080 } } }]));
  ag(['patch', 'apply', ops, '--expect-rev', String(rev), '--project', dir]);
  return dir;
}
const loadProject = (dir) => JSON.parse(readF(join(dir, 'project.json'), 'utf8'));
async function pixel(file) {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  const img = await loadImage(readF(file)); const c = createCanvas(img.width, img.height); const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  return [...g.getImageData(img.width >> 1, img.height >> 1, 1, 1).data];
}
const { findBrowser } = await webbake();
const hasBrowser = !!findBrowser();

test('bake captures frames at page times', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  const r = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  assert.equal(r.layers.length, 1);
  const L = r.layers[0];
  assert.equal(L.frames, 90);
  assert.equal(L.cached, false);
  assert.deepEqual((await pixel(join(L.dir, 'f000015.png'))).slice(0, 3), [255, 0, 0]);
  assert.deepEqual((await pixel(join(L.dir, 'f000045.png'))).slice(0, 3), [0, 255, 0]);
  assert.deepEqual((await pixel(join(L.dir, 'f000075.png'))).slice(0, 3), [0, 0, 255]);
  assert.ok(typeof r.renderer === 'string' && r.renderer.length > 0);
});

test('second bake is cached; an edited page re-bakes', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  const a = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  const f = join(a.layers[0].dir, 'f000015.png'), m = statSync(f).mtimeMs;
  const b = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  assert.equal(b.layers[0].cached, true);
  assert.equal(b.layers[0].key, a.layers[0].key);
  assert.equal(statSync(f).mtimeMs, m);
  appendFileSync(join(dir, 'web', 'colors', 'index.html'), '\n<!-- edited -->\n');
  const c = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  assert.notEqual(c.layers[0].key, a.layers[0].key);
  assert.equal(c.layers[0].cached, false);
});

test('page without __hf fails clearly', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  writeFileSync(join(dir, 'web', 'colors', 'index.html'), '<!doctype html><p>no contract</p><script>console.error("boom from page")</script>');
  const t0 = Date.now();
  await assert.rejects(bakeWebLayers(loadProject(dir), dir, { scale: 0.25, readyMs: 3000 }), (e) => e.code === 'E_WEB_NOT_READY' && e.message.includes('w') && e.message.includes('boom from page'));
  assert.ok(Date.now() - t0 < 25000);
});

test('a HyperFrames composition gets the runtime and seeks its CSS animation', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject('test/fixtures/web/css/index.html');
  const L = (await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 })).layers[0];
  const a = await pixel(join(L.dir, 'f000000.png')), b = await pixel(join(L.dir, 'f000060.png'));
  assert.ok(a[0] > 200 && a[2] < 60, `start should be red: ${a}`);
  assert.ok(b[2] > 200 && b[0] < 60, `end should be blue: ${b}`);
});

// --- Task 5: the native engine draws baked frames ---
/** Applies ops to a project (append-style RFC 6902 with ID paths). */
function patch(dir, ops) {
  const rev = ag(['validate', '--project', dir]).rev;
  const f = join(dir, 'ops.json');
  writeFileSync(f, JSON.stringify(ops));
  ag(['patch', 'apply', f, '--expect-rev', String(rev), '--project', dir]);
}
const rect = (id, x, w, fill) => ({ id, type: 'rect', anchor: 'center', props: { x, y: 0, w, h: 1080, fill } });
async function pixelAt(file, x, y) {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  const img = await loadImage(readF(file)); const c = createCanvas(img.width, img.height); const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  return [...g.getImageData(x, y, 1, 1).data];
}
const still = (dir, at) => ag(['still', '--project', dir, '--at', String(at), '--scale', '0.25']).files[0];

test('web layer draws under and over native layers', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  // A (left half, white) under the page; B (right quarter, black) over it.
  patch(dir, [{ op: 'remove', path: '/scenes/s01/layers/w' }]);
  patch(dir, [
    { op: 'add', path: '/scenes/s01/layers/-', value: rect('a', -480, 960, '#ffffff') },
    { op: 'add', path: '/scenes/s01/layers/-', value: { id: 'w', type: 'web', anchor: 'center', web: { src: 'web/colors/index.html' }, props: { x: 0, y: 0, w: 1920, h: 1080 } } },
    { op: 'add', path: '/scenes/s01/layers/-', value: rect('b', 720, 480, '#000000') },
  ]);
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  const f = still(dir, 15);
  assert.deepEqual((await pixelAt(f, 120, 135)).slice(0, 3), [255, 0, 0], 'the page covers A');
  assert.deepEqual((await pixelAt(f, 420, 135)).slice(0, 3), [0, 0, 0], 'B covers the page');
});

test('web layer draws during a transition', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  patch(dir, [
    { op: 'replace', path: '/scenes/s01/background', value: '#000000' },
    { op: 'add', path: '/scenes/-', value: { id: 's02', name: 'Next', durationFrames: 60, background: '#000000', layers: [], transitionIn: { preset: 'cut.crossfade', params: { frames: 10 } } } },
  ]);
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  // Frame 94: s02 local 4. The outgoing s01 is at its local 94, past its end, so the page is
  // at 3 s (blue): the bake must cover the transition tail.
  const p = await pixelAt(still(dir, 94), 240, 135);
  assert.ok(p[2] > 60, `the outgoing page should show through the dissolve: ${p}`);
});

test('holds last frame past page duration', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject('test/fixtures/web/css/index.html');
  patch(dir, [{ op: 'replace', path: '/scenes/s01/durationFrames', value: 120 }]);
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  const p = await pixelAt(still(dir, 110), 240, 135);
  assert.ok(p[2] > 200 && p[0] < 60, `page time holds at 2 s (blue): ${p}`);
});

// --- Task 6: CLI verbs; render and still bake first ---
test('web new + draft render', { skip: !hasBrowser }, () => {
  const dir = join(root, `n${++n}`);
  ag(['init', dir]);
  const w = ag(['web', 'new', 'hello', '--project', dir]);
  assert.ok(existsSync(w.file), w.file);
  assert.equal(w.layer, 'hello');
  assert.equal(ag(['validate', '--project', dir]).valid, true);
  const r = ag(['render', '--quality', 'draft', '--range', '0:30', '--width', '480', '--no-audio', '--project', dir]);
  assert.ok(existsSync(r.out ?? r.file ?? r.path), JSON.stringify(r).slice(0, 300));
  assert.ok(r.web.layers[0].frames > 0);
  assert.ok(r.web.renderer);
});

test('native project needs no browser', () => {
  const env = { ANIMAGEN_BROWSER: '__missing__', ANIMAGEN_NO_HF: '1' };
  const plain = join(root, `n${++n}`);
  ag(['init', plain]);
  ag(['still', '--project', plain, '--at', '0', '--scale', '0.25'], env);
  const dir = project();
  addLayer(dir, { src: 'web/a/index.html' });
  const r = run(['still', '--project', dir, '--at', '0', '--scale', '0.25'], env);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'E_NO_BROWSER');
  assert.ok(r.error.message.includes('setup.ps1 -Web'), r.error.message);
});

// --- Task 8: HyperFrames registry and lint ---
test('web add from a local registry', () => {
  const dir = join(root, `r${++n}`);
  ag(['init', dir]);
  const env = { ANIMAGEN_HF_REGISTRY: resolve('test/fixtures/hf-registry') };
  const r = ag(['web', 'add', 'demo-block', '--vars', 'title=Hi', '--project', dir], env);
  assert.ok(existsSync(join(dir, 'web', 'demo-block', 'demo-block.html')));
  const layer = loadProject(dir).scenes[0].layers.find((l) => l.id === r.layer);
  assert.equal(layer.web.src, 'web/demo-block/demo-block.html');
  assert.equal(layer.web.vars.title, 'Hi');
  assert.equal(layer.web.vars.tone, 'warm');
  assert.deepEqual(layer.web.viewport, [1280, 720]);
  assert.match(layer.web.source.credit, /Test Author/);
  assert.match(r.credit, /Test Author/);
  assert.equal(ag(['validate', '--project', dir]).valid, true);
});

const lintCodes = (dir) => ag(['lint', '--project', dir]).findings.map((f) => f.code);

test('lint notes an unbaked web layer', () => {
  const dir = project();
  addLayer(dir, { src: 'web/a/index.html' });
  assert.ok(lintCodes(dir).includes('web-not-baked'));
});

test('lint warns when page is shorter than layer', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject('test/fixtures/web/css/index.html'); // 2 s page, 3 s scene
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  const codes = lintCodes(dir);
  assert.ok(codes.includes('web-duration'), codes.join());
  assert.ok(!codes.includes('web-not-baked'));
});

test('lint warns on network use', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  writeFileSync(join(dir, 'web', 'colors', 'index.html'), '<!doctype html><img src="http://example.invalid/x.png"><script>window.__hf = { duration: 3, seek() {} };</script>');
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  assert.ok(lintCodes(dir).includes('web-network'));
});

test('a playing web page is motion: no dead-stretch', () => {
  const dir = project();
  addLayer(dir, { src: 'web/a/index.html' });
  patch(dir, [
    { op: 'replace', path: '/scenes/s01/durationFrames', value: 300 },
    { op: 'add', path: '/scenes/-', value: { id: 's02', name: 'After', durationFrames: 60, layers: [] } },
  ]);
  assert.ok(!lintCodes(dir).includes('dead-stretch'), lintCodes(dir).join());
});

test('web gpu needs no project', { skip: !hasBrowser }, () => {
  const r = run(['web', 'gpu', '--project', join(root, 'no-such-project')]);
  assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.ok(r.renderer);
  assert.equal(typeof r.gpu, 'boolean');
});

// --- Final review fixes ---
test('render picks the bake for its settings, not the newest one (review C1)', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 }); // every frame at 480x270
  still(dir, 15); // the default still scale 0.25 is cached; now a bigger partial bake, newer:
  ag(['still', '--project', dir, '--at', '15', '--scale', '0.3']);
  const p = await pixelAt(still(dir, 75), 240, 135);
  assert.ok(p[2] > 200 && p[0] < 60, `frame 75 should be blue: ${p}`);
});

test('an edited page is stale until baked again (review I5)', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  await bakeWebLayers(loadProject(dir), dir, { scale: 0.25 });
  assert.ok(!lintCodes(dir).includes('web-stale'));
  appendFileSync(join(dir, 'web', 'colors', 'index.html'), '\n<!-- edited -->\n');
  const codes = lintCodes(dir);
  assert.ok(codes.includes('web-stale'), codes.join());
});

test('a failed launch leaves no browser profile behind (review I2)', async () => {
  const { tmpdir: td } = await import('node:os');
  const before = new Set(readdirSync(td()).filter((f) => f.startsWith('animagen-web-')));
  const r = run(['web', 'gpu'], { ANIMAGEN_BROWSER: process.execPath });
  assert.equal(r.ok, false);
  const after = readdirSync(td()).filter((f) => f.startsWith('animagen-web-') && !before.has(f));
  assert.deepEqual(after, []);
});

test('pages must live in a folder inside the project (review I3)', () => {
  for (const src of ['index.html', '../outside/index.html']) {
    const dir = project();
    if (src === 'index.html') writeFileSync(join(dir, 'index.html'), '<p>x</p>');
    addLayer(dir, { src });
    const v = ag(['validate', '--project', dir]);
    assert.equal(v.valid, false, src);
  }
});

test('a page denied WebGPU is flagged, and re-baked once a GPU is there (review I4)', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  writeFileSync(join(dir, 'web', 'colors', 'index.html'), '<!doctype html><script>(async () => { const a = navigator.gpu && await navigator.gpu.requestAdapter(); window.__hf = { duration: 1, seek() {} }; })();</script>');
  const a = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25, gpu: 'off' });
  assert.equal(a.layers[0].webgpuMissing, true);
  assert.ok(lintCodes(dir).includes('web-webgpu'));
  const b = await bakeWebLayers(loadProject(dir), dir, { scale: 0.25, gpu: 'on' });
  assert.equal(b.layers[0].cached, false, 'a SwiftShader bake of a WebGPU page is not reused on a GPU');
  assert.ok(!lintCodes(dir).includes('web-webgpu'));
});

test('setup script has no stray control characters (review I6)', () => {
  const s = readF(resolve('scripts/setup.ps1'), 'utf8');
  assert.ok(![...s].some((c) => c.charCodeAt(0) < 32 && !'\r\n\t'.includes(c)));
});

test('web add refuses to overwrite a page folder (review I7)', () => {
  const dir = join(root, `r${++n}`);
  ag(['init', dir]);
  const env = { ANIMAGEN_HF_REGISTRY: resolve('test/fixtures/hf-registry') };
  ag(['web', 'add', 'demo-block', '--project', dir], env);
  const r = run(['web', 'add', 'demo-block', '--project', dir], env);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'E_EXISTS');
});

test('a page without a duration fails clearly (review I9)', { skip: !hasBrowser }, async () => {
  const { bakeWebLayers } = await webbake();
  const dir = colorsProject();
  writeFileSync(join(dir, 'web', 'colors', 'index.html'), '<!doctype html><script>window.__hf = { seek() {} };</script>');
  await assert.rejects(bakeWebLayers(loadProject(dir), dir, { scale: 0.25, readyMs: 5000 }), (e) => e.code === 'E_WEB_NOT_READY' && /duration/.test(e.message));
});

test('a block-only web layer points to web add (review I10)', () => {
  const dir = project();
  addLayer(dir, { block: 'data-chart' });
  const v = ag(['validate', '--project', dir]);
  assert.equal(v.valid, false);
  assert.ok(v.findings.some((f) => f.message.includes('web add')), JSON.stringify(v.findings));
});
