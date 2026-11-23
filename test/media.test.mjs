// Finishing and media: caption files, the export check (loudness, flashing), music beats
// and cutting on them, reflowing a video to another shape, recreating a reference video
// (Phase 6), and reading a brand kit from a website.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const CLI = resolve('bin/animagen.mjs');
const dir = mkdtempSync(join(tmpdir(), 'animagen-media-'));
const ag = (args) => { const j = JSON.parse(execFileSync('node', [CLI, ...args, '--json'], { encoding: 'utf8', maxBuffer: 64e6 }).trim().split('\n').pop()); if (!j.ok) throw new Error(JSON.stringify(j.error)); return j; };

let m, ffmpeg;
test('setup: bundle the modules and find ffmpeg', async () => {
  const out = join(dir, 'm.mjs');
  writeFileSync(join(dir, 'entry.ts'), [['render/subtitles', '*'], ['render/beats', '*'], ['project/music', '*'], ['render/check', '*'], ['render/ffmpeg', '*'], ['gen/brand', '*']]
    .map(([f]) => `export * from ${JSON.stringify(resolve(`src/${f}.ts`))};`).join('\n'));
  await build({ entryPoints: [join(dir, 'entry.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent', external: ['@napi-rs/canvas'] });
  m = await import(pathToFileURL(out).href);
  ffmpeg = m.findFfmpeg().ffmpeg;
});

const ff = (args) => { const r = spawnSync(ffmpeg, ['-v', 'error', '-y', ...args]); if (r.status !== 0) throw new Error(String(r.stderr)); };

test('caption files: words grouped at pauses and punctuation, valid SRT and VTT', () => {
  const w = (text, f0, f1) => ({ text, f0, f1 });
  const p = { timebase: { fps: 30 }, cues: { words: [w('Seasons', 10, 25), w('happen', 26, 40), w('because', 41, 55), w('of', 56, 60), w('tilt.', 61, 80), w('Not', 120, 130), w('distance.', 131, 160)] } };
  const cues = m.captionCues(p);
  assert.equal(cues.length, 2, 'a full stop ends a caption');
  assert.equal(cues[0].text, 'Seasons happen because of tilt.');
  assert.ok(cues[0].end <= cues[1].start + 1e-9, 'captions never overlap');
  const srt = m.toSrt(cues);
  assert.match(srt, /^1\n00:00:00,333 --> 00:00:0\d,\d{3}\nSeasons happen because of tilt\.\n/);
  assert.match(m.toVtt(cues), /^WEBVTT\n\n00:00:00\.333 --> /);
});

test('export check: flashing is an error, loudness and peaks are measured', async () => {
  const flash = join(dir, 'flash.mp4');
  ff(['-f', 'lavfi', '-i', "color=c=black:s=160x90:r=30:d=4,geq=lum='if(lt(mod(N\\,6)\\,3)\\,235\\,16)':cb=128:cr=128", '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', flash]);
  const r = await m.checkVideo(flash, { platform: 'youtube' });
  assert.ok(r.flashes >= 4, `flashes counted: ${r.flashes}`);
  assert.ok(r.findings.some((f) => f.code === 'flashing' && f.severity === 'error'));
  assert.ok(isFinite(r.loudness.integrated) && isFinite(r.loudness.truePeak));
  const calm = join(dir, 'calm.mp4');
  ff(['-f', 'lavfi', '-i', 'color=c=navy:s=160x90:r=30:d=4', '-f', 'lavfi', '-i', 'sine=f=220:d=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', calm]);
  const c = await m.checkVideo(calm);
  assert.ok(!c.findings.some((f) => f.code === 'flashing'));
});

test('music: tempo, beats, bars and the drop of a click track', async () => {
  const wav = join(dir, 'click.wav');
  ff(['-f', 'lavfi', '-i', "aevalsrc='(if(lt(t,10),0.25,0.9))*exp(-60*mod(t,60/120))*sin(2*PI*90*t)':s=44100:d=20", wav]);
  const map = await m.analyzeMusic(wav);
  assert.ok(Math.abs(map.bpm - 120) < 1.5, `bpm ${map.bpm}`);
  assert.ok(Math.abs(map.beats.length - 40) <= 2, `beats ${map.beats.length}`);
  assert.ok(Math.abs(map.downbeats.length - 10) <= 1);
  assert.ok(map.moments.some((x) => x.kind === 'drop' && Math.abs(x.t - 10) < 0.6), JSON.stringify(map.moments));
});

test('cutting on the beat: cuts move to bars, never inside a word', () => {
  const p = {
    timebase: { fps: 30 },
    scenes: [{ id: 's01', durationFrames: 95 }, { id: 's02', durationFrames: 100 }, { id: 's03', durationFrames: 90 }],
    cues: { beats: { bpm: 120, frames: Array.from({ length: 20 }, (_, i) => i * 15), downbeats: Array.from({ length: 5 }, (_, i) => i * 60) }, words: [{ text: 'held', f0: 175, f1: 185 }] },
  };
  const r = m.snapCuts(p);
  const s01 = r.moved.find((x) => x.scene === 's01');
  assert.equal(s01.to, 90, 'the first cut moves to the nearest beat');
  assert.ok(!r.moved.some((x) => x.to > 175 && x.to < 185), 'no cut lands inside a word');
  const durs = Object.fromEntries(r.ops.map((o) => [o.path.split('/')[2], o.value]));
  assert.equal((durs.s01 ?? 95) + (durs.s02 ?? 100) + (durs.s03 ?? 90), 285, 'the total length is unchanged');
});

test('reflow: a generated video rebuilt as vertical, lint-clean, same voice timing', () => {
  const plan = { title: 'Reflow', scenes: [
    { narration: 'Why do we have seasons at all?', caption: 'Why seasons?', layout: 'title', items: [{ visual: 'earth', label: 'Earth' }], action: 'none' },
    { narration: 'The tilt of the Earth changes how directly sunlight lands.', caption: 'Tilt matters', layout: 'diagram', items: [{ visual: 'earth', label: 'Earth' }], action: 'none', diagram: { type: 'angle', degrees: 23.5, labels: ['Spin axis', 'Vertical'] } },
    { narration: 'Direct light, then slanted light, and three steps to remember.', caption: 'Three steps', layout: 'steps', items: [{ visual: 'sun', label: 'Sun' }, { visual: 'earth', label: 'Tilt' }, { visual: 'snowflake', label: 'Winter' }], action: 'none' },
    { narration: 'That is all.', caption: 'Done', layout: 'ending', items: [{ visual: 'star', label: 'Star' }], action: 'none' },
  ] };
  const pf = join(dir, 'reflow-plan.json');
  writeFileSync(pf, JSON.stringify({ plan }));
  const src = join(dir, 'wide');
  ag(['generate', '--plan', pf, '--no-voice', '--offline', '--aspect', '16x9', '--out', src, '--project', src]);
  const r = ag(['reflow', '--aspect', '9x16', '--project', src, '--out', join(dir, 'tall')]);
  assert.equal(r.mode, 'rebuilt');
  const tall = JSON.parse(readFileSync(join(dir, 'tall', 'project.json'), 'utf8'));
  const wide = JSON.parse(readFileSync(join(src, 'project.json'), 'utf8'));
  assert.deepEqual([tall.formats[0].w, tall.formats[0].h], [1080, 1920]);
  assert.deepEqual(tall.scenes.map((s) => s.durationFrames), wide.scenes.map((s) => s.durationFrames), 'scene timing (the voice) is kept');
  assert.equal(ag(['validate', '--project', join(dir, 'tall')]).valid, true);
  assert.equal(ag(['lint', '--project', join(dir, 'tall')]).counts.error, 0);
});

test('recreate a reference video (Phase 6): shots, shapes, motion, diff', () => {
  // Two shots: a yellow box sliding right on navy, then a red circle on white.
  const a = join(dir, 'a.mp4'), b = join(dir, 'b.mp4'), ref = join(dir, 'reference.mp4');
  ff(['-f', 'lavfi', '-i', "color=c=0x14205a:s=640x360:r=30:d=2[bg];color=c=0xffc83c:s=100x100:r=30:d=2[box];[bg][box]overlay=x='60+t*150':y=130", '-pix_fmt', 'yuv420p', a]);
  ff(['-f', 'lavfi', '-i', "color=c=white:s=640x360:r=30:d=2,geq=r='if(lt(hypot(X-320\\,Y-180)\\,70)\\,230\\,255)':g='if(lt(hypot(X-320\\,Y-180)\\,70)\\,40\\,255)':b='if(lt(hypot(X-320\\,Y-180)\\,70)\\,50\\,255)'", '-pix_fmt', 'yuv420p', b]);
  writeFileSync(join(dir, 'list.txt'), `file '${a.replace(/\\/g, '/')}'\nfile '${b.replace(/\\/g, '/')}'\n`);
  ff(['-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-c', 'copy', ref]);
  const out = join(dir, 'recreated');
  const r = ag(['reverse', ref, '--out', out, '--no-audio']);
  assert.equal(r.shots, 2, 'one cut found');
  assert.ok(existsSync(join(out, 'REVERSE.md')) && existsSync(join(out, 'refs', 'reference.mp4')));
  const p = JSON.parse(readFileSync(join(out, 'project.json'), 'utf8'));
  const box = p.scenes[0].layers.find((l) => l.type === 'rect');
  assert.ok(box, 'the box is a rectangle');
  const xs = p.scenes[0].tracks?.[`${box.id}.x`];
  assert.ok(xs && xs[xs.length - 1].v - xs[0].v > 300, 'and it slides right');
  assert.ok(p.scenes[1].layers.some((l) => l.type === 'ellipse'), 'the circle is an ellipse');
  assert.equal(ag(['validate', '--project', out]).valid, true);
  assert.equal(ag(['lint', '--project', out]).counts.error, 0);
  const d = ag(['reverse', 'diff', '--project', out]);
  assert.ok(d.average >= 85, `rebuild matches the reference: ${d.average}%`);
});

test('brand kit: colours, fonts and logo from a site', async () => {
  const css = ':root{--brand-primary:#0060df;--accent-color:#d70022}body{background:#ffffff;color:#111111;font-family:"Acme Sans",Arial,sans-serif}a{color:#0060df}.btn{background-color:#0060df}h1{font-family:"Acme Display",serif}';
  const html = `<html><head><title>Acme</title><meta name="theme-color" content="#0060df"><link rel="stylesheet" href="/s.css"></head><body><img class="site-logo" src="/logo.svg"><h1>Hi</h1></body></html>`;
  const srv = createServer((req, res) => { res.writeHead(200, { 'content-type': req.url === '/s.css' ? 'text/css' : 'text/html' }); res.end(req.url === '/s.css' ? css : html); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const k = await m.brandFromSite(`http://127.0.0.1:${srv.address().port}/`);
    assert.equal(k.name, 'Acme');
    assert.deepEqual(k.fonts.slice(0, 2).sort(), ['Acme Display', 'Acme Sans']);
    assert.match(k.logo, /logo\.svg$/);
    assert.equal(k.colors.find((c) => c.role === 'accent').hex, '#0060df');
    assert.equal(k.tokens.color.bg.$value, '#ffffff');
  } finally { srv.close(); }
});

test('cleanup', () => rmSync(dir, { recursive: true, force: true }));
