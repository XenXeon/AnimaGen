// Motion-quality regression tests: smooth sub-pixel text, continuous springs,
// ambient pushes that keep moving through cuts, motion blur, 60 fps export,
// and graceful fallback for characters a font lacks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-motion-'));
const proj = join(dir, 'm');

function ag(args, env = {}) {
  const out = execFileSync('node', [CLI, ...args, '--project', proj, '--json'], { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const j = JSON.parse(out.trim().split('\n').pop());
  if (!j.ok) throw new Error(JSON.stringify(j.error));
  return j;
}
const rev = () => JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).meta.rev;
const patch = (ops) => execFileSync('node', [CLI, 'patch', 'apply', '-', '--expect-rev', String(rev()), '--project', proj, '--json'], { input: JSON.stringify(ops), encoding: 'utf8' });

test('setup: two scenes, slow push on text, springy accents, a whip cut', () => {
  execFileSync('node', [CLI, 'init', proj, '--title', 'Motion', '--json']);
  patch([{ op: 'replace', path: '/scenes', value: [
    { id: 's01', durationFrames: 60, background: '#000000', layers: [
      { id: 'txt', type: 'text', anchor: 'center', props: { text: 'Every idea starts small.', size: 46, weight: 500, color: '#ffffff' } },
      { id: 'icon', type: 'rect', anchor: 'B2', props: { w: 80, h: 80, radius: 12, fill: '#ff4d2e' } },
    ], motions: [
      { id: 'push', preset: 'ambient.push', target: 'camera', at: 0, params: { zoomTo: 1.06 } },
      { id: 'pop', preset: 'accent.pop', target: 'icon', at: 10 },
    ] },
    { id: 's02', durationFrames: 40, background: '#111111', transitionIn: { preset: 'cut.whip' }, layers: [
      { id: 'card', type: 'rect', anchor: 'center', props: { w: 400, h: 240, radius: 24, fill: '#eeeeee' } },
    ], motions: [{ id: 'snap', preset: 'enter.snap', target: 'card', at: 8 }] },
  ] }]);
  assert.equal(ag(['validate']).valid, true);
});

test('text under a slow push moves smoothly (vector glyphs, not snapped bitmaps)', () => {
  // After the icon's pop has settled: only the camera push moves.
  const now = ag(['smooth', '--range', '42:60', '--scale', '0.5']).reports[0];
  const old = ag(['smooth', '--range', '42:60', '--scale', '0.5'], { ANIMAGEN_CANVAS_TEXT: '1' }).reports[0];
  assert.ok(now.R < 1.0, `glyph text should be smooth (R=${now.R})`);
  assert.ok(old.R > now.R * 1.6, `canvas text steps much more (old R=${old.R}, new R=${now.R})`);
});

test('accent.pop is one continuous spring: no jumps, returns exactly to rest', () => {
  const scales = [];
  for (let f = 9; f <= 40; f++) scales.push(ag(['inspect', '--frame', String(f)]).layers.find((l) => l.id === 'icon').props.scale);
  const steps = scales.slice(1).map((v, i) => Math.abs(v - scales[i]));
  assert.ok(Math.max(...scales) > 1.08, 'it actually pops');
  assert.ok(Math.max(...steps) < 0.09, `no single-frame jump (max step ${Math.max(...steps)})`);
  assert.equal(scales.at(-1), 1, 'settles back to rest');
});

test('ambient push keeps moving through the outgoing side of a transition', () => {
  const end = ag(['inspect', '--frame', '59']).camera.zoom;
  const tr = ag(['inspect', '--frame', '63']).transition;
  assert.equal(tr.outgoingScene, 's01');
  assert.ok(tr.outgoingCamera.zoom > end, `outgoing camera still pushing (${tr.outgoingCamera.zoom} > ${end})`);
});

test('60 fps export renders real in-between frames; motion blur engages only on fast motion', () => {
  const r = ag(['render', '--quality', 'draft', '--fps', '60', '--motion-blur', 'on', '--width', '640', '--out', join(dir, 'v.mp4')]);
  assert.equal(r.fps, 60);
  assert.equal(r.probe.frames, 200);
  assert.ok(Math.abs(r.probe.duration - 100 / 30) < 0.05);
  assert.ok(r.blurStats.blurredFrames > 0, 'whip/snap frames are blurred');
  assert.ok(r.blurStats.blurredFrames < 60, `static/slow frames are not blurred (${r.blurStats.blurredFrames})`);
});

test('characters missing from the font fall back to canvas text and are reported', () => {
  patch([{ op: 'replace', path: '/scenes/s01/layers/txt/props/text', value: 'Launch day 🎉' }]);
  const l = ag(['lint', '--rule', 'text-fallback']);
  assert.equal(l.counts.info, 1);
  const s = ag(['still', '--at', '30', '--out', join(dir, 'st')]);
  assert.equal(s.files.length, 1);
});

test('voice sync: word cues, text.speak reveals each word on time, phrase-based captions', () => {
  const words = 'Every single one of them is a tiny factory. And you never notice.'.split(' ')
    .map((text, i) => ({ text, f0: 5 + i * 6, f1: 5 + i * 6 + 5 }));
  patch([
    { op: 'add', path: '/cues/words', value: words },
    { op: 'replace', path: '/scenes/s01/layers/txt/props/text', value: 'a tiny factory.' },
    { op: 'add', path: '/scenes/s01/motions/-', value: { id: 'speak', preset: 'text.speak', target: 'txt', at: 0 } },
    { op: 'add', path: '/scenes/s01/motions/-', value: { id: 'cueTest', preset: 'accent.wiggle', target: 'icon', at: { cue: 'word:factory' } } },
  ]);
  assert.equal(ag(['validate']).valid, true);
  // "factory." is word 8 -> f0 = 53; wiggle starts there.
  const before = ag(['inspect', '--frame', '52']).layers.find((l) => l.id === 'icon').props.rotation;
  const during = ag(['inspect', '--frame', '57']).layers.find((l) => l.id === 'icon').props.rotation;
  assert.equal(before, 0);
  assert.notEqual(during, 0);
  const cap = ag(['captions']);
  assert.ok(cap.groups >= 3);
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  const caps = p.scenes.flatMap((s) => s.layers).filter((l) => l.id.startsWith('cap_')).map((l) => l.props.text);
  assert.ok(caps.every((t) => t.split(' ').length <= 5), `balanced captions: ${JSON.stringify(caps)}`);
  assert.ok(caps.some((t) => t.endsWith('factory.')), 'phrases end at punctuation');
  const lint = ag(['lint']);
  assert.equal(lint.counts.error, 0);
  ag(['captions', '--remove']);
  const p2 = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.ok(!p2.scenes.some((s) => s.layers.some((l) => l.id.startsWith('cap_'))), 'captions --remove cleans up');
});

test('style kits: deterministic, restyle without touching scenes, scene override, blur + style export', () => {
  const before = JSON.stringify(JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).scenes);
  const kits = ag(['style', 'list']).kits.map((k) => k.id);
  for (const k of ['pixel', 'riso', 'ascii', 'blueprint', 'ink']) assert.ok(kits.includes(k), k);
  for (const k of ['pixel', 'riso', 'ascii', 'blueprint', 'ink']) {
    ag(['style', 'set', k]);
    const a = ag(['still', '--at', '30', '--out', join(dir, `${k}-a`)]).files[0];
    const b = ag(['still', '--at', '30', '--out', join(dir, `${k}-b`)]).files[0];
    assert.ok(readFileSync(a).equals(readFileSync(b)), `${k} renders identically twice`);
  }
  assert.equal(JSON.stringify(JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).scenes), before, 'restyle leaves scenes untouched');
  ag(['style', 'set', 'blueprint', '--scene', 's02']);
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.equal(p.scenes.find((s) => s.id === 's02').style.kit, 'blueprint');
  const r = ag(['render', '--quality', 'draft', '--motion-blur', 'on', '--width', '480', '--out', join(dir, 'styled.mp4')]);
  assert.equal(r.probe.width, 480);
  ag(['style', 'clear', '--scene', 's02']);
  ag(['style', 'clear']);
  assert.equal(JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).style, undefined);
});

test('morph.to: shapes and text morph smoothly and land exactly on the target', () => {
  const star = 'M0,-60 C10,-15 15,-10 60,0 C15,10 10,15 0,60 C-10,15 -15,10 -60,0 C-15,-10 -10,-15 0,-60 Z';
  // Quiet window in s01 (after the icon's pop settles): frames 38-58.
  patch([
    { op: 'add', path: '/scenes/s01/layers/-', value: { id: 'blob', type: 'path', anchor: 'E2', props: { d: 'M-50,-50 L50,-50 L50,50 L-50,50 Z', fill: '#ff4d2e' } } },
    { op: 'add', path: '/scenes/s01/layers/-', value: { id: 'word', type: 'text', anchor: 'D5', props: { text: 'Idea', size: 90, color: '#ffffff' } } },
    { op: 'add', path: '/scenes/s01/motions/-', value: { id: 'mp', preset: 'morph.to', target: 'blob', at: 38, params: { to: star, dur: 18 } } },
    { op: 'add', path: '/scenes/s01/motions/-', value: { id: 'mt', preset: 'morph.to', target: 'word', at: 38, params: { to: 'Video', dur: 18 } } },
  ]);
  assert.equal(ag(['validate']).valid, true);
  const mid = ag(['inspect', '--frame', '47']).layers.find((l) => l.id === 'blob').props;
  assert.ok(mid.morph > 0 && mid.morph < 1, `mid-morph (${mid.morph})`);
  const end = ag(['inspect', '--frame', '58']).layers.find((l) => l.id === 'blob').props;
  assert.equal(end.morph, 1);
  assert.equal(end.morphTo, star);
  const s = ag(['smooth', '--range', '37:59']).reports[0];
  assert.equal(s.jumps.length, 0, `no pops during the morph ${JSON.stringify(s.jumps)}`);
  assert.equal(ag(['still', '--at', '40,47,55', '--out', join(dir, 'morph')]).files.length, 3);
});

test('cleanup', () => rmSync(dir, { recursive: true, force: true }));
