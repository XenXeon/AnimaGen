// Craft recipes learned from motionmaxxing / koubo / shotcraft: the statement layout lands words
// one by one with the payoff word last and larger; a stat number counts up with its unit in the label;
// arrivals use enter.land, and only the signature transition appears between ordinary scenes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-craft-'));
const ag = (args) => { const j = JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6 }).trim().split('\n').pop()); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };

test('statement hook, number spike and measured arrivals', () => {
  const plan = { title: 'Bees', scenes: [
    { narration: 'How does a bee give directions?', caption: 'How does a bee give directions?', layout: 'statement', shot: 'statement.stack', items: [] },
    { narration: 'A hive sends out twenty thousand foragers.', caption: 'Foragers', layout: 'stat', number: '20000 foragers', items: [{ visual: 'bee', label: 'Hive', word: 'foragers' }] },
    { narration: 'That is the dance.', caption: 'The dance', layout: 'ending', items: [{ visual: 'star', label: 'Dance', word: 'dance' }] },
  ] };
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan));
  const out = join(dir, 'bees');
  ag(['generate', '--plan', join(dir, 'plan.json'), '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--out', out]);
  const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
  const s0 = JSON.stringify(p.scenes[0]);
  for (const w of ['How', 'bee', 'directions?']) assert.ok(s0.includes(`"${w}"`), `statement word ${w}`);
  assert.ok(s0.includes('enter.land'), 'words land from oversize');
  const s1 = JSON.stringify(p.scenes[1]);
  assert.ok(s1.includes('"count"'), 'the number counts up');
  assert.ok(s1.includes('20000') && !s1.includes('"20000 foragers"'), 'the unit word moved to the label');
  assert.ok(!JSON.stringify(p).includes('enter.popIn'), 'no pop-ins');
  assert.equal(ag(['lint', '--project', out]).counts.error, 0);
});

test('every art direction builds lint-clean, with its own fonts and backdrop', () => {
  const plan = { title: 'Looks', scenes: [
    { narration: 'Why does the sky turn red at sunset?', caption: 'Why is sunset red?', layout: 'statement', items: [] },
    { narration: 'Light travels through more air.', caption: 'More air', layout: 'hero', items: [{ visual: 'sun', label: 'Sunlight', word: 'light' }] },
  ] };
  writeFileSync(join(dir, 'looks.json'), JSON.stringify(plan));
  const looks = ['editorial', 'noir', 'archive', 'swiss', 'aurora', 'blueprint', 'impact', 'storybook', 'chalk', 'luxe', 'pastel', 'terminal'];
  for (const look of looks) {
    const out = join(dir, `look-${look}`);
    ag(['generate', '--plan', join(dir, 'looks.json'), '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--look', look, '--out', out]);
    const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
    assert.equal(p.extensions.generator.options.look, look);
    assert.ok(Object.values(p.assets).some((a) => a.kind === 'font'), `${look}: fonts travel with the project`);
    assert.ok(p.scenes[1].layers.some((l) => l.role === 'ambient'), `${look}: backdrop layers`);
    assert.equal(ag(['lint', '--project', out]).counts.error, 0, `${look}: lint-clean`);
  }
});

test('every shot in the library builds lint-clean, landscape and vertical', () => {
  const it = (v, l, w) => ({ visual: v, label: l, word: w });
  const items = { 0: [], 1: [it('cup', 'Coffee', 'coffee')], 2: [it('cup', 'Coffee', 'coffee'), it('leaf', 'Tea', 'tea')], 3: [it('bean', 'Beans', 'beans'), it('fire', 'Roast', 'roast'), it('cup', 'Brew', 'brew')], 4: [it('bean', 'Beans', 'beans'), it('fire', 'Roast', 'roast'), it('cup', 'Brew', 'brew'), it('heart', 'Enjoy', 'enjoy')] };
  const want = [
    ['hero.poster', 'hero', 1], ['hero.split', 'hero', 1], ['hero.frame', 'hero', 3], ['hero.ring', 'hero', 1], ['hero.iris', 'hero', 1], ['hero.callouts', 'hero', 3],
    ['list.cards', 'list', 3], ['list.bento', 'list', 4], ['list.numbered', 'list', 3], ['list.stack', 'list', 3], ['list.spotlight', 'list', 3], ['list.radial', 'list', 4], ['list.checklist', 'list', 3],
    ['steps.path', 'steps', 4], ['steps.stairs', 'steps', 4], ['steps.timeline', 'steps', 4],
    ['compare.split', 'compare', 2], ['compare.wipe', 'compare', 2], ['compare.scale', 'compare', 2], ['compare.versus', 'compare', 2],
    ['stat.dots', 'stat', 1, '64%'], ['stat.bar', 'stat', 1, '37 trillion'], ['stat.ring', 'stat', 1, '70%'], ['stat.poster', 'stat', 1, '2 billion cups'],
    ['statement.flash', 'statement', 0], ['statement.marker', 'statement', 0], ['statement.split', 'statement', 0],
    ['statement.marker > list.cards', 'list', 3], ['ending.frame', 'ending', 1],
  ];
  const scenes = want.map(([shot, layout, n, number]) => ({ shot, layout, items: items[n], caption: 'Coffee runs the world', narration: `Coffee runs the world, from the ${items[n].map((x) => x.word).join(' and the ') || 'first sip'} to the last, one after another as we say them.`, ...(number ? { number } : {}) }));
  writeFileSync(join(dir, 'shots.json'), JSON.stringify({ title: 'Shots', scenes }));
  for (const aspect of ['16x9', '9x16']) {
    const out = join(dir, `shots-${aspect}`);
    ag(['generate', '--plan', join(dir, 'shots.json'), '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--aspect', aspect, '--look', 'editorial', '--out', out]);
    const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
    assert.deepEqual(p.extensions.generator.plan.scenes.map((s) => s.shot), want.map(([w]) => w), 'shots kept as written');
    const lint = ag(['lint', '--project', out]);
    assert.equal(lint.counts.error, 0, `${aspect}: ${JSON.stringify((lint.issues ?? lint.findings).filter((i) => i.severity === 'error').slice(0, 4))}`);
  }
});

test('the director varies shots: no repeats back to back', () => {
  const it = (v, l, w) => ({ visual: v, label: l, word: w });
  const scenes = Array.from({ length: 10 }, (_, i) => ({ layout: 'list', items: [it('bean', 'Beans', 'beans'), it('fire', 'Roast', 'roast'), it('cup', 'Brew', 'brew')], caption: `Point ${i + 1}`, narration: `Here is point ${i + 1} about beans, roast and brew.` }));
  writeFileSync(join(dir, 'vary.json'), JSON.stringify({ title: 'Variety', scenes }));
  const out = join(dir, 'vary');
  ag(['generate', '--plan', join(dir, 'vary.json'), '--brain', 'noai', '--no-voice', '--no-music', '--no-sfx', '--offline', '--out', out]);
  const shots = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8')).extensions.generator.plan.scenes.map((s) => s.shot.split(' > ').pop());
  for (let i = 1; i < shots.length; i++) assert.notEqual(shots[i], shots[i - 1], `scene ${i + 1} repeats ${shots[i]}`);
  assert.ok(new Set(shots).size >= 5, `at least 5 different shots in 10 list scenes (got ${[...new Set(shots)]})`);
});
