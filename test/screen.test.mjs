// Screenshots in plans ("screen" diagrams) and TeX in labels: the picture becomes a project
// asset with its size measured, highlight boxes are built inside the zooming picture, and
// labels written in TeX read as Unicode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-screen-'));
const ag = (args) => { const j = JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6 }).trim().split('\n').pop()); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };

test('a plan with screenshots: copied in, measured, framed and highlighted', async () => {
  // A 320×180 PNG made with the engine's own canvas.
  const { createCanvas } = await import('@napi-rs/canvas');
  const c = createCanvas(320, 180), g = c.getContext('2d');
  g.fillStyle = '#223'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#f80'; g.fillRect(20, 20, 80, 40);
  mkdirSync(join(dir, 'shots'), { recursive: true });
  writeFileSync(join(dir, 'shots', 'app.png'), c.toBuffer('image/png'));
  const plan = { title: 'App tour', scenes: [
    { narration: 'Welcome to the app.', caption: 'Welcome', layout: 'title', items: [{ visual: 'computer', label: 'App', word: 'app' }] },
    { narration: 'The orange button starts everything.', caption: 'The button', layout: 'diagram', items: [], diagram: { type: 'screen', image: 'shots/app.png', title: 'My App', notes: ['0.06,0.11,0.25,0.22: The button'] } },
    { narration: 'That is all.', caption: 'Done', layout: 'ending', items: [{ visual: 'star', label: 'Done', word: 'all' }] },
  ] };
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan));
  const out = join(dir, 'tour');
  ag(['generate', '--plan', join(dir, 'plan.json'), '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--out', out]);
  const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
  const d = p.extensions.generator.plan.scenes[1].diagram;
  assert.match(d.image, /^scr_app/);
  assert.deepEqual(d.size, [320, 180], 'the PNG size is measured');
  assert.ok(existsSync(join(out, p.assets[d.image].path)), 'the screenshot is copied into the project');
  const layers = JSON.stringify(p.scenes[1].layers);
  assert.ok(layers.includes('"clip":true') && layers.includes(d.image), 'the picture is clipped inside a window');
  assert.ok(layers.includes('The button'), 'the highlight label is there');
  assert.equal(ag(['lint', '--project', out]).counts.error, 0);
  ag(['still', '--project', out, '--at', '60', '--scale', '0.25']);
});

test('TeX in on-screen labels reads as Unicode', async () => {
  mkdirSync(resolve('node_modules/.cache/animagen-test'), { recursive: true });
  const outfile = resolve('node_modules/.cache/animagen-test/tex.mjs');
  writeFileSync(join(dir, 'e.ts'), `export { texToPlain } from ${JSON.stringify(resolve('src/gen/tex.ts'))};`);
  await build({ entryPoints: [join(dir, 'e.ts')], bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'silent' });
  const { texToPlain } = await import(pathToFileURL(outfile).href);
  assert.equal(texToPlain(String.raw`\alpha_i: weight of email i`), 'αᵢ: weight of email i');
  assert.equal(texToPlain(String.raw`x_i \cdot x: support vector`), 'xᵢ · x: support vector');
  assert.equal(texToPlain(String.raw`\|w\|: length of w`), '‖w‖: length of w');
  assert.equal(texToPlain('plain words stay'), 'plain words stay');
});
