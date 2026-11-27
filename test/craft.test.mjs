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
    { narration: 'How does a bee give directions?', caption: 'How does a bee give directions?', layout: 'statement', items: [] },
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
