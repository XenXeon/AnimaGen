// End-to-end tests of the shared-file contract between the review GUI (human)
// and the CLI (agent): revs, locks, human-only approvals, history, undo, bake.
// Run: npm test   (builds first)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-test-'));
const proj = join(dir, 'p');

function ag(args, { input, allowFail = false } = {}) {
  try {
    const out = execFileSync('node', [CLI, ...args, '--project', proj, '--json'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    return JSON.parse(out.trim().split('\n').pop());
  } catch (e) {
    const j = JSON.parse(String(e.stdout).trim().split('\n').pop());
    if (!allowFail) throw new Error(JSON.stringify(j));
    return j;
  }
}
const patch = (ops, extra = [], o = {}) => ag(['patch', 'apply', '-', ...extra], { input: JSON.stringify(ops), ...o });
const rev = () => JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).meta.rev;

test('init + validate + lint', () => {
  const r = execFileSync('node', [CLI, 'init', proj, '--title', 'Contract', '--json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(r).ok, true);
  assert.equal(ag(['validate']).valid, true);
  assert.equal(ag(['lint']).counts.error, 0);
});

test('patch requires the current rev; stale patches are refused', () => {
  const r0 = rev();
  ag(['history', 'begin', '--who', 'claude']);
  const ok = patch([{ op: 'replace', path: '/scenes/s01/layers/title/props/text', value: 'Hello' }], ['--expect-rev', String(r0)]);
  assert.equal(ok.ok, true);
  assert.equal(rev(), r0 + 1);
  const stale = patch([{ op: 'replace', path: '/scenes/s01/layers/title/props/text', value: 'Nope' }], ['--expect-rev', String(r0)], { allowFail: true });
  assert.equal(stale.error.code, 'E_STALE_REV');
  const noRev = patch([{ op: 'replace', path: '/meta/title', value: 'x' }], [], { allowFail: true });
  assert.equal(noRev.error.code, 'E_NEED_REV');
});

test('ID paths address array elements by id', () => {
  const r = patch([{ op: 'add', path: '/scenes/s01/layers/-', value: { id: 'dot', type: 'ellipse', anchor: 'B2', props: { w: 40, h: 40, fill: '{color.accent}' } } }], ['--expect-rev', String(rev())]);
  assert.equal(r.ok, true);
  const r2 = patch([{ op: 'replace', path: '/scenes/s01/layers/dot/props/w', value: 60 }], ['--expect-rev', String(rev())]);
  assert.equal(r2.ok, true);
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.equal(p.scenes[0].layers.find((l) => l.id === 'dot').props.w, 60);
});

test('schema-breaking patches are rejected and reverted', () => {
  const before = readFileSync(join(proj, 'project.json'), 'utf8');
  const bad = patch([{ op: 'replace', path: '/scenes/s01/durationFrames', value: -5 }], ['--expect-rev', String(rev())], { allowFail: true });
  assert.equal(bad.error.code, 'E_SCHEMA');
  assert.equal(JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).scenes[0].durationFrames, JSON.parse(before).scenes[0].durationFrames);
});

test('the agent cannot write approvals or stage status', () => {
  const r = patch([{ op: 'add', path: '/approvals/-', value: { id: 'x', stage: 'brief', target: '/brief', by: 'human:me', at: 'now', contentHash: 'h', via: 'tty' } }], ['--expect-rev', String(rev())], { allowFail: true });
  assert.equal(r.error.code, 'E_HUMAN_ONLY');
  const r2 = patch([{ op: 'replace', path: '/pipeline/stages/brief/status', value: 'approved' }], ['--expect-rev', String(rev())], { allowFail: true });
  assert.equal(r2.error.code, 'E_HUMAN_ONLY');
  const r3 = ag(['approve', 'brief'], { allowFail: true });
  assert.equal(r3.error.code, 'E_HUMAN_ONLY');
});

test('review server: human approval locks content; agent needs a change request; lint flags stale approval', async () => {
  const srv = spawn('node', [CLI, 'review', '--project', proj, '--port', '5197', '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { srv.stdout.once('data', res); srv.once('error', rej); setTimeout(() => rej(new Error('server timeout')), 10000); });
  try {
    const base = 'http://127.0.0.1:5197';
    const proj0 = await (await fetch(`${base}/project`)).json();
    assert.ok(proj0.project.meta.rev >= 1);
    // Agent submits the brief for review (allowed), human approves via the page.
    ag(['stage', 'submit', 'brief']);
    const cur = rev();
    const ap = await fetch(`${base}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage: 'brief', expectRev: cur }) });
    assert.equal(ap.status, 200);
    const stale = await fetch(`${base}/comment`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sceneId: 's01', text: 'x', expectRev: cur }) });
    assert.equal(stale.status, 409, 'page writes with an old rev are refused');
    const cm = await fetch(`${base}/comment`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sceneId: 's01', text: 'Make the title bigger', frame: 20, box: [0.3, 0.4, 0.4, 0.2], expectRev: rev() }) });
    assert.equal(cm.status, 200);
    const lintRes = await (await fetch(`${base}/lint`)).json();
    assert.ok(Array.isArray(lintRes));
  } finally {
    srv.kill();
  }
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.equal(p.pipeline.stages.brief.status, 'approved');
  assert.ok(p.approvals[0].by.startsWith('human:'));
  // Locked path: refused without a change request.
  const locked = patch([{ op: 'add', path: '/brief/durationTargetSec', value: 20 }], ['--expect-rev', String(rev())], { allowFail: true });
  assert.equal(locked.error.code, 'E_LOCKED');
  const cr = patch([{ op: 'add', path: '/brief/durationTargetSec', value: 20 }], ['--expect-rev', String(rev()), '--change-request', 'user asked for 20s']);
  assert.equal(cr.ok, true);
  const l = ag(['lint', '--rule', 'approval-stale']);
  assert.equal(l.counts.warn, 1, 'approval is now stale');
  // Agent sees the human's actions since its last turn.
  const since = ag(['history', 'since', 'claude']);
  assert.equal(since.openComments, 1);
});

test('review page edits: validated human patches, chained undo that respects others', async () => {
  const srv = spawn('node', [CLI, 'review', '--project', proj, '--port', '5196', '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { srv.stdout.once('data', res); srv.once('error', rej); setTimeout(() => rej(new Error('server timeout')), 10000); });
  const base = 'http://127.0.0.1:5196';
  const postJ = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const title = () => JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).scenes[0].layers.find((l) => l.id === 'title').props;
    const r1 = await postJ('/patch', { ops: [{ op: 'add', path: '/scenes/s01/layers/title/props/size', value: 77 }], expectRev: rev() });
    assert.equal(r1.status, 200);
    const r2 = await postJ('/patch', { ops: [{ op: 'add', path: '/scenes/s01/layers/title/props/x', value: 33 }], expectRev: rev() });
    assert.equal(r2.status, 200);
    assert.equal(title().size, 77);
    const bad = await postJ('/patch', { ops: [{ op: 'add', path: '/scenes/s01/durationFrames', value: -1 }], expectRev: rev() });
    assert.equal(bad.status, 422, 'invalid edits are rejected, nothing written');
    assert.equal((await postJ('/undo', {})).status, 200);
    assert.equal(title().x ?? 0, 0, 'last edit undone');
    assert.equal(title().size, 77, 'earlier edit kept');
    assert.equal((await postJ('/undo', {})).status, 200);
    assert.notEqual(title().size, 77, 'chained undo reverts the earlier edit too');
    const h = ag(['history', 'since', 'claude']);
    assert.ok(h.changes.some((c) => c.kind === 'undo'), 'agent sees the user\'s edits and undos');
    // After the agent writes, the user can't undo across it.
    await postJ('/patch', { ops: [{ op: 'add', path: '/scenes/s01/layers/title/props/size', value: 88 }], expectRev: rev() });
    patch([{ op: 'replace', path: '/meta/title', value: 'Agent was here' }], ['--expect-rev', String(rev())]);
    assert.equal((await postJ('/undo', {})).status, 409);
  } finally {
    srv.kill();
  }
});

test('comments: agent resolves, never approves', () => {
  const list = ag(['comments', 'list', '--open']);
  assert.equal(list.comments.length, 1);
  const r = ag(['comments', 'resolve', list.comments[0].id, '--note', 'title size 120']);
  assert.equal(r.ok, true);
  assert.equal(ag(['comments', 'list', '--open']).comments.length, 0);
});

test('external edits are detected and logged', () => {
  const f = join(proj, 'project.json');
  const p = JSON.parse(readFileSync(f, 'utf8'));
  p.scenes[0].layers[0].props.size = 120;
  writeFileSync(f, JSON.stringify(p, null, 2));
  const h = ag(['history', 'since', 'claude']);
  const ext = h.changes.find((c) => c.kind === 'external');
  assert.ok(ext, 'external edit entry present');
  assert.ok(ext.summary.some((s) => s.includes('/props/size')));
});

test('preset bake converts a live motion into raw tracks', () => {
  patch([{ op: 'add', path: '/scenes/s01/motions/-', value: { id: 'm_dot', preset: 'enter.scaleSettle', target: 'dot', at: 10 } }], ['--expect-rev', String(rev())]);
  const b = ag(['preset', 'bake', 'm_dot', '--expect-rev', String(rev())]);
  assert.deepEqual(b.tracks.sort(), ['dot.opacity', 'dot.scale']);
  const p = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  assert.ok(!p.scenes[0].motions.some((m) => m.id === 'm_dot'));
  assert.ok(p.scenes[0].tracks['dot.scale'].length >= 2);
});

test('undo restores the snapshot from before the agent turn (refuses over others\' edits)', () => {
  const blocked = ag(['history', 'undo', '--who', 'claude'], { allowFail: true });
  assert.equal(blocked.error.code, 'E_CONFLICT');
  ag(['history', 'begin', '--who', 'claude']);
  const before = JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8'));
  patch([{ op: 'replace', path: '/meta/title', value: 'Changed' }], ['--expect-rev', String(rev())]);
  const u = ag(['history', 'undo', '--who', 'claude']);
  assert.equal(u.ok, true);
  assert.equal(JSON.parse(readFileSync(join(proj, 'project.json'), 'utf8')).meta.title, before.meta.title);
});

test('cleanup', () => rmSync(dir, { recursive: true, force: true }));
