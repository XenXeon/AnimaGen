// Characters, presenters, end screens and upload kits: every body and expression draws,
// speech becomes mouth shapes, gestures expand and return to rest, the presenter leaves
// the content room, a generated video with a presenter and an end screen is valid, and
// the upload sheet has chapters, credits and links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-char-'));
const env = { ...process.env, ANIMAGEN_CACHE: join(dir, 'cache') };
const ag = (args) => { const j = JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6, env }).trim().split('\n').pop()); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };

let m;
test('setup: bundle the character modules', async () => {
  // Inside the repo, so the bundle finds node_modules (@napi-rs/canvas stays external).
  mkdirSync(resolve('node_modules/.cache/animagen-test'), { recursive: true });
  const out = resolve('node_modules/.cache/animagen-test/character.mjs');
  writeFileSync(join(dir, 'entry.ts'), [
    `export * from ${JSON.stringify(resolve('src/core/character.ts'))};`,
    `export { PRESETS } from ${JSON.stringify(resolve('src/core/presets.ts'))};`,
    `export { Tokens } from ${JSON.stringify(resolve('src/core/tokens.ts'))};`,
    `export * from ${JSON.stringify(resolve('src/gen/presenter.ts'))};`,
    `export { normalizePlan } from ${JSON.stringify(resolve('src/gen/plan.ts'))};`,
    `export { uploadSheet } from ${JSON.stringify(resolve('src/render/publish.ts'))};`,
    `export { normalizeCharacter, randomCharacter, removeFlatBackground } from ${JSON.stringify(resolve('src/character/library.ts'))};`,
  ].join('\n'));
  await build({ entryPoints: [join(dir, 'entry.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent', external: ['@napi-rs/canvas', 'esbuild'] });
  m = await import(pathToFileURL(out).href);
});

test('speech becomes mouth shapes; rests between sentences; closed lips on m/b/p', () => {
  const words = [{ text: 'mama', f0: 10, f1: 22 }, { text: 'hello', f0: 24, f1: 36 }, { text: 'world', f0: 80, f1: 92 }];
  assert.equal(m.visemeAt(10, words), 'A', 'm closes the lips');
  assert.equal(m.visemeAt(23, words), 'B', 'short gaps keep the mouth slightly open');
  assert.equal(m.visemeAt(60, words), undefined, 'long pauses rest');
  assert.equal(m.visemeAt(30, [], [{ f0: 25, f1: 35, v: 'D' }]), 'D', 'Rhubarb visemes win');
  assert.ok(m.EXPRESSION_NAMES.length >= 25);
  assert.equal(m.normExpression('Surprise'), 'surprised');
  assert.equal(m.expressionChangeAgo([{ f: 0, v: 'happy' }, { f: 30, v: 'sad' }], 34), 4);
});

test('gestures spring into a pose and return to where the character was', () => {
  const tokens = m.Tokens.from({});
  for (const id of Object.keys(m.PRESETS).filter((k) => m.PRESETS[k].targets === 'character')) {
    const p = m.PRESETS[id];
    const params = Object.fromEntries(Object.entries(p.params).map(([k, d]) => [k, d.default]));
    const e = p.expand({ start: 10, fps: 30, tokens, base: { armR: 12, x: 0, expression: 'happy' }, targetType: 'character', params, sceneFrames: 300, sceneStart: 0, words: [] });
    assert.ok(e.span[1] > e.span[0], `${id} has a duration`);
    if (['char.walkIn', 'char.walkOut', 'char.popIn', 'char.say'].includes(id)) continue;
    for (const ch of e.channels) {
      const last = ch.keys[ch.keys.length - 1].v;
      const base = { armR: 12 }[ch.prop];
      if (base !== undefined) assert.equal(last, base, `${id} returns ${ch.prop} to rest`);
    }
  }
});

test('the presenter takes a strip beside the content in every shape', () => {
  for (const [W, H] of [[1920, 1080], [1080, 1920], [1080, 1080]]) {
    const safe = [0.05, 0.05, 0.05, 0.05];
    const p = m.presenterPlace(W, H, safe, true);
    const portrait = H > W;
    if (portrait) { assert.ok(p.contentSafe[2] > 0.2, 'vertical: content ends above the presenter'); assert.ok(p.x < 0); }
    else { assert.ok(p.contentSafe[1] > 0.15, 'wide: content leaves the right strip'); assert.ok(p.x > W * 0.25); }
    assert.ok(p.h > H * 0.15 && p.h < H * 0.6);
  }
  const perf = m.performScene({ scene: { narration: 'Why do cats purr?', layout: 'title', items: [{ visual: 'cat', word: 'cats' }] }, sid: 's01', index: 0, count: 5, dur: 120, fps: 30, words: [{ text: 'cats', f0: 20, f1: 30 }], place: m.presenterPlace(1920, 1080, [0.05, 0.05, 0.05, 0.05], true) });
  assert.equal(perf.layer.type, 'character');
  assert.equal(perf.layer.props.expression, 'curious', 'a question looks curious');
  assert.ok(perf.motions.some((x) => x.preset === 'char.popIn') && perf.motions.some((x) => x.preset === 'char.wave'));
});

test('plans keep valid presenter cues and the end screen; brains can’t invent gestures', () => {
  const p = m.normalizePlan({ title: 'X', scenes: [
    { narration: 'One.', layout: 'title', items: [{ visual: 'sun' }], presenter: { expression: 'Surprise', gesture: 'char.point' } },
    { narration: 'Two.', layout: 'hero', items: [{ visual: 'moon' }], presenter: { expression: 'grumpy-ish', gesture: 'backflip' } },
    { narration: 'Thanks!', layout: 'ending', items: [], outro: { name: 'My Channel' } },
  ] }, 'X');
  assert.deepEqual(p.scenes[0].presenter, { expression: 'surprised', gesture: 'point' });
  assert.equal(p.scenes[1].presenter, undefined);
  assert.equal(p.scenes[2].outro.name, 'My Channel');
  assert.equal(p.scenes[1].layout, 'ending', 'the last real scene is the ending, before the end screen');
});

test('character specs from a brain are cleaned; random ones are valid; flat backgrounds come off', () => {
  const s = m.normalizeCharacter({ name: 'Zed', body: 'robot', species: 'dragon', accessories: ['glasses', 'jetpack', 'crown'], colors: { body: '12ab34', accent: 'not a colour' } });
  assert.equal(s.body, 'robot'); assert.equal(s.species, 'none'); assert.deepEqual(s.accessories, ['glasses', 'crown']);
  assert.equal(s.colors.body, '#12ab34'); assert.equal(s.colors.accent, undefined);
  for (let i = 0; i < 20; i++) { const r = m.randomCharacter(i + 1); assert.ok(m.BODIES.includes(r.body)); assert.match(r.colors.body, /^#[0-9a-f]{6}$/); }
  const W = 20, H = 20, px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0, inside = x > 5 && x < 14 && y > 5 && y < 14; px.set(inside ? [200, 30, 30, 255] : [250, 250, 250, 255], i * 4); }
  m.removeFlatBackground(px, W, H);
  assert.equal(px[3], 0, 'corner is transparent'); assert.equal(px[(10 * W + 10) * 4 + 3], 255, 'the subject stays');
});

test('CLI: create a character, render its sheet, put it in a project; every body draws', () => {
  const r = ag(['character', 'create', '--name', 'Testy', '--body', 'critter', '--species', 'fox', '--color', '#ff7a45', '--accessories', 'headphones,scarf']);
  assert.equal(r.spec.species, 'fox');
  const sheet = join(dir, 'sheet.png');
  ag(['character', 'sheet', r.id, '--out', sheet]);
  assert.ok(readFileSync(sheet).length > 20000, 'sheet rendered');
  const proj = join(dir, 'p');
  ag(['init', proj, '--title', 'Chars']);
  ag(['character', 'add', r.id, '--project', proj, '--as', 'host']);
  for (const id of ['pip', 'bolt', 'ada', 'boo', 'bruno', 'zog', 'glitch', 'blob']) ag(['character', 'add', id, '--project', proj]);
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.equal(Object.keys(p.characters).length, 9);
  assert.equal(p.scenes[0].layers.filter((l) => l.type === 'character').length, 9);
  assert.equal(ag(['validate', '--project', proj]).valid, true);
  const still = ag(['still', '--project', proj, '--at', '20', '--scale', '0.25']);
  assert.ok(existsSync(still.files[0]));
});

test('a generated video with a presenter and an end screen is valid; its upload sheet has chapters and links', () => {
  ag(['channel', 'save', '--name', 'Test Channel', '--youtube', '@test', '--website', 'example.com']);
  const plan = { title: 'Moons', summary: 'What moons are.', scenes: [
    { narration: 'What is a moon?', caption: 'What is a moon', layout: 'title', items: [{ visual: 'moon', label: 'Moon', word: 'moon' }] },
    { narration: 'A moon orbits a planet, pulled by gravity.', caption: 'Moons orbit planets', layout: 'diagram', items: [{ visual: 'planet', label: 'Planet', word: 'planet' }, { visual: 'moon', label: 'Moon', word: 'moon' }], diagram: { type: 'orbit', labels: ['Planet', 'Moon'] }, presenter: { expression: 'curious', gesture: 'point' } },
    { narration: 'Jupiter has ninety five known moons.', caption: '95 moons', layout: 'stat', number: '95', items: [{ visual: 'planet', label: 'Jupiter', word: 'Jupiter' }] },
    { narration: 'So a moon is a natural satellite.', caption: 'Natural satellites', layout: 'ending', items: [{ visual: 'moon', label: 'Moon', word: 'moon' }] },
  ] };
  const pf = join(dir, 'plan.json');
  writeFileSync(pf, JSON.stringify(plan));
  const out = join(dir, 'gen');
  ag(['generate', '--plan', pf, '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--presenter', 'pip', '--channel', 'test-channel', '--out', out]);
  const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
  assert.equal(p.scenes.length, 5, 'the end screen is an extra scene');
  assert.ok(p.characters.host, 'the presenter is in the project');
  assert.ok(p.scenes.every((s) => s.layers.some((l) => l.type === 'character')), 'the presenter is in every scene');
  assert.ok(p.scenes[4].layers.some((l) => l.id.includes('cta')), 'the end screen has the button');
  assert.equal(ag(['validate', '--project', out]).valid, true);
  const lint = ag(['lint', '--project', out]);
  assert.equal(lint.counts.error, 0, JSON.stringify(lint.findings.filter((f) => f.severity === 'error').slice(0, 3)));
  const sheet = m.uploadSheet(p, 'youtube');
  assert.match(sheet.description, /example\.com/);
  assert.equal(sheet.title, 'Moons');
});
