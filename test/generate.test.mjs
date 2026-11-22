// Idea -> video generator: plan repair, SVG import, the procedural library, and
// every layout/action built offline from a fixed plan into a valid, lint-clean
// project. (Brains that need Claude, the local model or the internet are not
// exercised here; the plan is what they produce.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-gen-'));
const ag = (args) => { const j = JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6 }).trim().split('\n').pop()); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };

let gen;
test('setup: bundle the generator modules', async () => {
  const out = join(dir, 'gen.mjs');
  writeFileSync(join(dir, 'entry.ts'), `export * from ${JSON.stringify(resolve('src/gen/plan.ts'))};\nexport * from ${JSON.stringify(resolve('src/gen/svg.ts'))};\nexport * from ${JSON.stringify(resolve('src/gen/graphics.ts'))};`);
  await build({ entryPoints: [join(dir, 'entry.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent' });
  gen = await import(pathToFileURL(out).href);
});

test('plan repair: bad layouts, missing labels, too many items, title/ending enforced', () => {
  const p = gen.normalizePlan({ scenes: [
    { narration: 'Hello there.', layout: 'banana', items: [] },
    { narration: 'Two things meet.', layout: 'interaction', items: [{ visual: 'virus' }], action: 'explode' },
    { narration: 'A big number: 37 trillion cells.', layout: 'stat', items: [{ visual: 'cell' }] },
    { narration: '', layout: 'hero', items: [{ visual: 'x' }] },
    { narration: 'Bye.', layout: 'list', items: [{ visual: 'a' }, { visual: 'b' }, { visual: 'c' }, { visual: 'd' }, { visual: 'e' }] },
  ] }, 'Fallback');
  assert.equal(p.title, 'Fallback');
  assert.equal(p.scenes.length, 4, 'empty narration dropped');
  assert.equal(p.scenes[0].layout, 'title');
  assert.equal(p.scenes[1].layout, 'hero', 'interaction with one item degrades');
  assert.equal(p.scenes[1].action, 'none');
  assert.equal(p.scenes[2].number, '37 trillion', 'stat number recovered from narration');
  assert.equal(p.scenes[3].layout, 'ending');
  assert.ok(p.scenes.every((s) => s.items.every((i) => i.label)), 'labels filled');
});

test('library matching: synonyms, plurals and phrases', () => {
  assert.equal(gen.matchGraphic('B cells'), 'b cell');
  assert.equal(gen.matchGraphic('antibodies'), 'antibody');
  assert.equal(gen.matchGraphic('a tiny virus'), 'virus');
  assert.equal(gen.matchGraphic('mRNA'), 'dna');
  assert.equal(gen.matchGraphic('the flu shot'), 'vaccine');
  assert.equal(gen.matchGraphic('quasar'), null);
  for (const name of Object.keys(gen.GRAPHICS)) {
    const g = gen.makeGraphic(name, `t_${name.replace(/\W/g, '')}`);
    const ids = []; const walk = (l) => { ids.push(l.id); l.children?.forEach(walk); };
    walk(g);
    assert.equal(new Set(ids).size, ids.length, `${name}: unique child ids`);
  }
});

test('SVG import: arcs, transforms, gradients, currentColor -> fitted vector paths', () => {
  const svg = `<svg viewBox="0 0 48 48"><defs><linearGradient id="g"><stop stop-color="#f00"/><stop stop-color="#0f0"/></linearGradient></defs>
    <g transform="translate(4 4) scale(2)"><circle cx="10" cy="10" r="8" fill="url(#g)"/><path d="M2 2a4 4 0 0 1 8 0z" fill="currentColor"/></g>
    <rect x="30" y="30" width="10" height="6" rx="2" fill="#123456" opacity=".5"/></svg>`;
  const l = gen.svgToLayer(svg, { idPrefix: 'ic', size: 200, color: '{color.accent}' });
  assert.equal(l.type, 'group');
  assert.equal(l.children.length, 3);
  assert.equal(l.children[0].props.fill, '#0f0', 'gradient -> representative stop');
  assert.equal(l.children[1].props.fill, '{color.accent}', 'currentColor -> palette colour');
  assert.equal(l.children[2].props.opacity, 0.5);
  assert.ok(!/A/i.test(l.children[1].props.d), 'arcs converted to curves');
  const nums = l.children.flatMap((c) => c.props.d.match(/-?\d+(\.\d+)?/g).map(Number));
  assert.ok(Math.max(...nums.map(Math.abs)) <= 100.5, 'fitted into a 200px box centred on 0,0');
});

test('every layout and action builds into a valid, lint-clean project (offline, no voice)', () => {
  const it = (v, label) => ({ visual: v, label: label ?? v, word: v.split(' ')[0] });
  const plan = { title: 'Immune system tour', summary: 'test', scenes: [
    { narration: 'How does your body fight a virus?', caption: 'Your inner army', layout: 'title', items: [it('virus')], action: 'none' },
    { narration: 'Meet the white blood cell, with friends like the antibody and the T cell.', caption: 'The defenders', layout: 'hero', items: [it('white blood cell'), it('antibody'), it('T cell')], action: 'none' },
    { narration: 'First a virus arrives, then cells notice, then antibodies form.', caption: 'Three steps', layout: 'steps', items: [it('virus'), it('cell'), it('antibody')], action: 'none' },
    { narration: 'Without a vaccine you get sick; with one you stay protected.', caption: 'With and without', layout: 'compare', items: [it('person', 'Unvaccinated'), it('shield', 'Vaccinated')], action: 'none' },
    ...['attack', 'enter', 'bind', 'destroy', 'protect', 'produce', 'recognize', 'transform', 'none'].map((a) => ({ narration: `The macrophage will ${a} the virus right now.`, caption: `Action ${a}`, layout: 'interaction', items: [it('macrophage'), it('virus')], action: a })),
    { narration: 'One virus makes millions of copies.', caption: 'Copies', layout: 'multiply', items: [it('virus')], action: 'none' },
    { narration: 'You have about 37 trillion cells.', caption: 'So many cells', layout: 'stat', items: [it('cell', 'Cells in you')], action: 'none', number: '37 trillion' },
    { narration: 'Wash hands, sleep well, and get vaccinated.', caption: 'Stay healthy', layout: 'list', items: [it('water', 'Wash hands'), it('clock', 'Sleep'), it('vaccine', 'Vaccinate')], action: 'none' },
    { narration: 'Infection, response, memory, and back again.', caption: 'The cycle', layout: 'cycle', items: [it('virus'), it('b cell'), it('memory cell')], action: 'none' },
    { narration: 'Zoom into a cell and you find its DNA.', caption: 'Inside', layout: 'zoom', items: [it('cell'), it('dna', 'DNA')], action: 'none' },
    { narration: 'Your immune system: always on duty.', caption: 'Always on duty', layout: 'ending', items: [it('shield')], action: 'none' },
  ] };
  const pf = join(dir, 'plan.json');
  writeFileSync(pf, JSON.stringify({ plan }));
  for (const aspect of ['16x9', '9x16']) {
    const out = join(dir, `p-${aspect}`);
    const r = ag(['generate', '--plan', pf, '--no-voice', '--offline', '--aspect', aspect, '--out', out, '--project', out]);
    assert.equal(r.scenes, plan.scenes.length);
    assert.equal(r.graphics.library, plan.scenes.reduce((n, s) => n + s.items.length, 0), 'every item drawn by the built-in library');
    assert.equal(ag(['validate', '--project', out]).valid, true);
    const l = ag(['lint', '--project', out]);
    assert.equal(l.counts.error, 0, `${aspect}: ${JSON.stringify(l.findings.filter((f) => f.severity === 'error').slice(0, 3))}`);
    const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
    const ids = []; const walk = (x) => { ids.push(x.id); x.children?.forEach(walk); };
    p.scenes.forEach((s) => s.layers.forEach(walk));
    assert.equal(new Set(ids).size, ids.length, 'layer ids unique across the project');
    assert.ok(p.scenes.every((s) => s.layers.length >= 3 && s.motions.length >= 3), 'every scene is composed and animated');
    assert.ok(p.scenes.slice(1).every((s) => s.transitionIn), 'scenes are joined by transitions');
    // Each scene renders at its storyboard moment.
    const starts = []; let acc = 0; for (const s of p.scenes) { starts.push(acc); acc += s.durationFrames; }
    const frames = p.scenes.map((s, i) => starts[i] + s.storyboard.keyframes[0].frame);
    const st = ag(['still', '--project', out, '--at', frames.join(','), '--scale', '0.25']);
    assert.equal(st.files.length, frames.length);
  }
});

test('Studio: edit a generated plan and rebuild it (plan API + build job)', async () => {
  const { spawn } = await import('node:child_process');
  const id = 'p-16x9';
  const srv = spawn('node', [CLI, 'studio', '--root', dir, '--port', '5194', '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { srv.stdout.once('data', res); srv.once('error', rej); setTimeout(() => rej(new Error('server timeout')), 10000); });
  const base = 'http://127.0.0.1:5194';
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  try {
    const proj = () => JSON.parse(readFileSync(join(dir, id, 'project.json'), 'utf8'));
    const plan = proj().extensions.generator.plan;
    assert.ok(plan.scenes.length > 10);
    // Keep title + one spotlight + ending, and rename the spotlight caption.
    const edited = { ...plan, scenes: [plan.scenes[0], { ...plan.scenes[1], caption: 'Edited headline' }, plan.scenes[plan.scenes.length - 1]] };
    const r = await post(`/api/p/${id}/plan`, { plan: edited });
    assert.equal(r.status, 200);
    assert.equal(proj().extensions.generator.plan.scenes.length, 3);
    assert.equal((await post(`/api/p/${id}/build`, {})).status, 200);
    const t0 = Date.now();
    while (Date.now() - t0 < 120000 && proj().extensions.generator.status !== 'built') await new Promise((res) => setTimeout(res, 400));
    while (Date.now() - t0 < 120000 && proj().extensions.generator.status === 'building') await new Promise((res) => setTimeout(res, 400));
    const p = proj();
    assert.equal(p.extensions.generator.status, 'built', p.extensions.generator.error);
    assert.equal(p.scenes.length, 3, 'rebuilt from the edited plan');
    assert.ok(p.scenes[1].layers.some((l) => l.props.text === 'Edited headline'));
  } finally { srv.kill(); }
});

test('cleanup', () => rmSync(dir, { recursive: true, force: true }));
