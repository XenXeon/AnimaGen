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
  writeFileSync(join(dir, 'entry.ts'), ['plan', 'svg', 'graphics', 'mathexpr', 'tex', 'code', 'length', 'scatter'].map((m) => `export * from ${JSON.stringify(resolve(`src/gen/${m}.ts`))};`).join('\n'));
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
    assert.ok(p.scenes.every((s) => s.layers.length >= 3 && s.motions.length + Object.keys(s.tracks ?? {}).length >= 3), 'every scene is composed and animated');
    const tr = p.scenes.slice(1).map((s) => s.transitionIn?.preset ?? s.transitionIn?.type ?? null);
    assert.ok(tr.filter(Boolean).length < tr.length, 'most scenes hard-cut on motion (no transition on every cut)');
    assert.ok(p.scenes.at(-1).transitionIn, 'the ending is set apart by a transition');
    // Each scene renders at its storyboard moment.
    const starts = []; let acc = 0; for (const s of p.scenes) { starts.push(acc); acc += s.durationFrames; }
    const frames = p.scenes.map((s, i) => starts[i] + s.storyboard.keyframes[0].frame);
    const st = ag(['still', '--project', out, '--at', frames.join(','), '--scale', '0.25']);
    assert.equal(st.files.length, frames.length);
  }
});

test('maths, TeX and code helpers', () => {
  const f = gen.evalExpr('1000*1.07^x');
  assert.ok(Math.abs(f(10) - 1967.15) < 0.1);
  assert.equal(gen.evalExpr('2x + 3')(4), 11, 'implicit multiplication');
  assert.ok(Math.abs(gen.evalExpr('sin(pi/2) + sqrt(16)')(0) - 5) < 1e-9);
  assert.ok(Number.isNaN(gen.evalExpr('alert(1)')(0)), 'no arbitrary code');
  const m = (t, s) => t.length * s * 0.5;
  const box = gen.layoutTex('E = mc^2', 100, m);
  const texts = box.items.filter((i) => i.kind === 'text').map((i) => i.text);
  assert.deepEqual(texts, ['E', '=', 'm', 'c', '2']);
  const sup = box.items.find((i) => i.text === '2');
  assert.ok(sup.size < 100 && sup.y < 0, 'superscript is smaller and raised');
  const frac = gen.layoutTex('\\frac{a}{b}', 100, m);
  assert.ok(frac.items.some((i) => i.kind === 'rule'), 'fraction bar');
  assert.ok(frac.items.find((i) => i.text === 'a').y < 0 && frac.items.find((i) => i.text === 'b').y > 0);
  const toks = gen.tokenizeCode('for n in nums:  # loop', 'python');
  assert.equal(toks.find((t) => t.text === 'for').kind, 'keyword');
  assert.equal(toks.at(-1).kind, 'comment');
  assert.equal(gen.tokenizeCode('print("hi")', 'python').find((t) => t.text === 'print').kind, 'func');
});

test('free-form length: numbers, units, clock times and plain words', () => {
  const L = gen.parseLength;
  assert.equal(L('3 min').seconds, 180);
  assert.equal(L('1:30').seconds, 90);
  assert.equal(L('2 minutes 30 seconds').seconds, 150);
  assert.equal(L('45 seconds').seconds, 45);
  assert.equal(L('1 hour').seconds, 3600, 'no upper limit');
  assert.equal(L('5').seconds, 300, 'a small bare number means minutes');
  assert.equal(L('90').seconds, 90, 'a larger bare number means seconds');
  assert.equal(L(120).seconds, 120);
  assert.equal(L('as short as possible').seconds, 25);
  const open = L('as long as it needs to be');
  assert.equal(open.seconds, undefined, 'open length lets the brain decide');
  assert.match(open.note, /as long as/);
  assert.equal(L('').seconds, 60);
});

test('diagram specs are repaired or dropped', () => {
  assert.equal(gen.normalizeDiagram({ type: 'chart' }), undefined, 'a chart without values is dropped');
  assert.equal(gen.normalizeDiagram({ type: 'teleport' }), undefined);
  const d = gen.normalizeDiagram({ type: 'angle', degrees: '23.5', labels: ['Axis', 7], junk: 1 });
  assert.deepEqual(d, { type: 'angle', labels: ['Axis', '7'], degrees: 23.5 });
  const p = gen.normalizePlan({ scenes: [{ narration: 'a', layout: 'title', items: [{ visual: 'x' }] }, { narration: 'b', layout: 'hero', items: [], diagram: { type: 'counter', values: [3] } }, { narration: 'c', layout: 'ending', items: [{ visual: 'y' }] }] }, 'T');
  assert.equal(p.scenes[1].layout, 'diagram', 'a valid diagram makes the scene a diagram scene');
});

test('every diagram type builds into a valid, lint-clean project (landscape + vertical)', () => {
  const d = (type, diagram, items = []) => ({ narration: `This scene shows a ${type} diagram in action right now.`, caption: `The ${type}`, layout: 'diagram', items: items.map((v) => ({ visual: v, label: v })), action: 'none', diagram: { type, ...diagram } });
  const plan = { title: 'Diagrams', scenes: [
    { narration: 'Diagrams everywhere.', caption: 'Diagrams', layout: 'title', items: [{ visual: 'idea', label: 'Idea' }], action: 'none' },
    d('orbit', { labels: ['Closest: January', 'Farthest: July'] }, ['earth', 'sun']),
    d('orbit', { degrees: 23.5, steps: ['June', 'September', 'December', 'March'] }, ['earth', 'sun']),
    d('angle', { degrees: 23.5, labels: ['Spin axis', 'Vertical'] }, ['earth']),
    d('rays', { degrees: 30 }, ['sun']),
    d('wave', { labels: ['Blue light', 'Red light'], values: [1, 1.7] }),
    d('forces', { steps: ['up: Lift', 'down: Weight', 'right: Thrust', 'left: Drag'] }, ['rocket']),
    d('annotate', { notes: ['top-right: Spike', 'left: Membrane', 'bottom-right: RNA'] }, ['virus']),
    d('chart', { chart: 'bar', labels: ['A', 'B', 'C'], values: [3, 7, 12], unit: '%' }),
    d('chart', { chart: 'line', labels: ['1990', '2000', '2010', '2020'], values: [1, 3, 9, 27] }),
    d('chart', { chart: 'pie', labels: ['Ocean', 'Land'], values: [71, 29] }),
    d('graph', { expr: '2^x', range: [0, 8], axes: ['x', 'y'], notes: ['x=4: sixteen'] }),
    d('equation', { tex: 'F = ma', notes: ['F: force', 'm: mass', 'a: acceleration'] }),
    d('code', { language: 'python', code: 'total = 0\nfor n in [1, 2, 3]:\n    total += n\nprint(total)', notes: ['2: each number', '3: add it'], output: '6' }),
    d('flow', { steps: ['Start', '? Even?', 'Halve', 'Triple + 1'], links: ['1>2', '2>3 yes', '2>4 no', '3>2', '4>2'] }),
    d('timeline', { steps: ['1796: First vaccine', '1885: Rabies', '1955: Polio', '2020: mRNA'] }),
    d('counter', { values: [37], unit: ' trillion', labels: ['cells'] }, ['cell']),
    d('counter', { values: [71], unit: '%', labels: ['ocean'] }),
    d('body', { notes: ['neck: Stiffness', 'shoulders: Tender points', 'lower back: Aching', 'knees: Sore joints'] }),
    d('meter', { values: [3, 7], labels: ['Typical pain', 'With fibromyalgia'], range: [0, 10] }),
    d('meter', { values: [8], labels: ['Energy needed'] }),
    d('signal', { steps: ['Skin', 'Nerves', 'Spinal cord', 'Brain'], values: [1, 1.5, 2, 2.5] }),
    { narration: 'That is all.', caption: 'Done', layout: 'ending', items: [{ visual: 'star', label: 'Star' }], action: 'none' },
  ] };
  const pf = join(dir, 'diagrams.json');
  writeFileSync(pf, JSON.stringify({ plan }));
  for (const aspect of ['16x9', '9x16']) {
    const out = join(dir, `d-${aspect}`);
    ag(['generate', '--plan', pf, '--no-voice', '--offline', '--aspect', aspect, '--out', out, '--project', out]);
    assert.equal(ag(['validate', '--project', out]).valid, true);
    const l = ag(['lint', '--project', out]);
    assert.equal(l.counts.error, 0, `${aspect}: ${JSON.stringify(l.findings.filter((f) => f.severity === 'error').slice(0, 4))}`);
    const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
    for (const s of p.scenes.slice(1, -1)) assert.ok(s.layers.length >= 4 && (s.motions.length + Object.keys(s.tracks ?? {}).length) >= 3, `${s.id} is drawn and animated`);
    const starts = []; let acc = 0; for (const s of p.scenes) { starts.push(acc); acc += s.durationFrames; }
    assert.equal(ag(['still', '--project', out, '--at', p.scenes.map((s, i) => starts[i] + s.storyboard.keyframes[0].frame).join(','), '--scale', '0.25']).files.length, p.scenes.length);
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

test('scatter: the margin is the real maximum margin; support vectors sit on both edges', () => {
  for (const kind of ['separable', 'outlier', 'overlap']) {
    const pts = gen.scatterData(kind);
    const mm = gen.maxMargin(pts);
    assert.ok(mm.m > 0.05, `${kind}: a positive margin`);
    const clean = pts.filter((p) => !p.out);
    for (const p of clean) {
      const v = p.x * mm.nx + p.y * mm.ny - mm.c;
      assert.ok((p.c === 0 ? -v : v) >= mm.m - 1e-6, `${kind}: every point is on its side of the street`);
    }
    assert.ok(new Set(mm.support.map((p) => p.c)).size === 2, `${kind}: support vectors on both sides`);
    assert.deepEqual(gen.scatterData(kind), pts, 'the same points every time (continuity across scenes)');
  }
  const ring = gen.scatterData('ring');
  const inner = Math.max(...ring.filter((p) => p.c === 0).map((p) => Math.hypot(p.x, p.y)));
  const outer = Math.min(...ring.filter((p) => p.c === 1).map((p) => Math.hypot(p.x, p.y)));
  assert.ok(outer > inner, 'ring data has a gap a circle can split');
});

test('equations: words keep their spaces; arrows and Greek letters are known', () => {
  assert.equal(gen.wordsAsText(String.raw`f(x) > 0 \Rightarrow class +1`), String.raw`f(x) > 0 \Rightarrow \text{class} +1`);
  assert.equal(gen.wordsAsText(String.raw`\text{subject to } y_i \geq 1`), String.raw`\text{subject to } y_i \geq 1`);
  assert.equal(gen.wordsAsText(String.raw`\min_{w,b} \frac{1}{2}\|w\|^2`), String.raw`\min_{w,b} \frac{1}{2}\|w\|^2`);
  const m = (t) => t.length * 10;
  const flat = (box) => box.items.filter((i) => i.kind === 'text').map((i) => i.text).join('');
  const box = gen.layoutTex(String.raw`y_i \geq 1 - \xi_i \Rightarrow \text{subject to}`, 40, m);
  const txt = flat(box);
  assert.ok(txt.includes('ξ') && txt.includes('⇒') && txt.includes('subject to'), txt);
});

test('plans keep scatter diagrams and drop unknown elements', () => {
  const p = gen.normalizePlan({ title: 'SVM', scenes: [
    { narration: 'Hi.', layout: 'title', items: [{ visual: 'dot' }] },
    { narration: 'The street.', layout: 'diagram', items: [], diagram: { type: 'scatter', points: 'separable', show: ['points', 'margin', 'fireworks', 'support'], labels: ['A', 'B'] } },
    { narration: 'Bye.', layout: 'ending', items: [{ visual: 'dot' }] },
  ] }, 'SVM');
  assert.equal(p.scenes[1].layout, 'diagram');
  assert.deepEqual(p.scenes[1].diagram.show, ['points', 'margin', 'support']);
  assert.equal(p.scenes[1].diagram.points, 'separable');
});
