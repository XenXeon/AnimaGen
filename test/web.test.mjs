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
