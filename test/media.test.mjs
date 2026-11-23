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
  writeFileSync(join(dir, 'entry.ts'), [['render/subtitles', '*'], ['render/beats', '*'], ['project/music', '*'], ['render/check', '*'], ['render/ffmpeg', '*'], ['gen/brand', '*'], ['sound/sfx', '*'], ['sound/music', '*'], ['sound/design', '*']]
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

test('sound effects: every built-in effect renders, is audible, peaks where its timing says', () => {
  const list = m.SFX_LIST;
  assert.ok(list.length >= 30, `${list.length} effects`);
  for (const d of list) {
    const s = m.renderSfx(d.id, 0);
    let pk = 0, nan = 0;
    for (let i = 0; i < s.length; i++) { if (!Number.isFinite(s.L[i])) nan++; pk = Math.max(pk, Math.abs(s.L[i]), Math.abs(s.R[i])); }
    assert.equal(nan, 0, `${d.id} has no broken samples`);
    assert.ok(pk > 0.3 && pk <= 0.95, `${d.id} peak ${pk}`);
    assert.ok(Math.abs(s.length / 44100 - d.seconds) < 0.02, `${d.id} length`);
  }
  // Variations differ from the reference take (so repeats don't sound copied).
  const a = m.renderSfx('pop', 0), b = m.renderSfx('pop', 2);
  let diff = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) diff += Math.abs(a.L[i] - b.L[i]);
  assert.ok(diff > 1, 'variant 2 is a different take');
});

test('music: every mood composes, keeps time, and ends on its button chord', () => {
  for (const id of Object.keys(m.MOODS)) {
    const sc = m.compose({ mood: id, seconds: 20, endCue: 17, avgShot: 4 });
    assert.ok(sc.notes.length > 20, `${id} has notes`);
    assert.ok(sc.bpm >= m.MOODS[id].bpm[0] && sc.bpm <= m.MOODS[id].bpm[1], `${id} tempo in range`);
    assert.ok(sc.notes.every((n) => n.t <= sc.button + 1e-6), `${id}: nothing starts after the button`);
    assert.ok(sc.notes.some((n) => Math.abs(n.t - sc.button) < 1e-6), `${id} lands on the button`);
  }
  // Short shots ask for a quicker pulse than long ones.
  assert.ok(m.tempoFor(m.MOODS.calm, 2) > m.tempoFor(m.MOODS.calm, 7));
  const s = m.renderScore(m.compose({ mood: 'upbeat', seconds: 8, endCue: 6 }));
  let e = 0; for (let i = 0; i < s.length; i++) e += s.L[i] * s.L[i];
  assert.ok(Math.sqrt(e / s.length) > 0.02, 'audible');
});

test('sound design: mood from the topic, restraint, levels under the voice', () => {
  assert.equal(m.moodFor('Explain what fibromyalgia is'), 'gentle');
  assert.equal(m.moodFor('Why do we have seasons on Earth'), 'wonder');
  assert.equal(m.moodFor('How AI language models work'), 'tech');
  // A generated project: four scenes, a title, a counter, a whip transition, an end card.
  const pdir = join(dir, 'design');
  const plan = { title: 'Design', scenes: [
    { narration: 'Why do bees dance?', caption: 'Why do bees dance?', layout: 'title', items: [{ visual: 'bee', label: 'Bee' }], action: 'none' },
    { narration: 'A hive holds fifty thousand bees.', caption: 'A big hive', layout: 'diagram', items: [], action: 'none', diagram: { type: 'counter', values: [50000], labels: ['bees'] } },
    { narration: 'They dance to share where flowers are.', caption: 'The dance', layout: 'hero', items: [{ visual: 'flower', label: 'Flower' }], action: 'none' },
    { narration: 'That is the waggle dance.', caption: 'Done', layout: 'ending', items: [{ visual: 'star', label: 'Star' }], action: 'none' },
  ] };
  writeFileSync(join(dir, 'design-plan.json'), JSON.stringify({ plan }));
  ag(['generate', '--plan', join(dir, 'design-plan.json'), '--no-voice', '--offline', '--out', pdir, '--project', pdir]);
  const p = JSON.parse(readFileSync(join(pdir, 'project.json'), 'utf8'));
  const tracks = p.audio?.tracks ?? [];
  const music = tracks.find((t) => t.lane === 'music');
  assert.ok(music && existsSync(join(pdir, music.path)), 'generation added composed music');
  const fx = tracks.filter((t) => t.lane === 'sfx');
  assert.ok(fx.length >= 2 && fx.length <= 8, `a few effects, not one per move: ${fx.length}`);
  assert.ok(fx.every((t) => existsSync(join(pdir, t.path))));
  assert.ok(fx.every((t) => (t.gainDb ?? 0) <= 0), 'effects never boosted');
  const starts = fx.map((t) => t.startFrame).sort((a, b) => a - b);
  // No two effects pile on top of each other.
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 15, `spacing ${starts[i] - starts[i - 1]}`);
  // Re-running replaces generated sound, and keeps the user's own.
  const own = { id: 'mine', lane: 'sfx', path: music.path, startFrame: 10 };
  const rev = p.meta.rev;
  writeFileSync(join(dir, 'own.json'), JSON.stringify([{ op: 'add', path: '/audio/tracks/-', value: own }]));
  ag(['patch', 'apply', join(dir, 'own.json'), '--expect-rev', String(rev), '--project', pdir]);
  ag(['sound', 'design', '--mood', 'upbeat', '--project', pdir]);
  const p2 = JSON.parse(readFileSync(join(pdir, 'project.json'), 'utf8'));
  assert.ok(p2.audio.tracks.some((t) => t.id === 'mine'), 'user sound kept');
  assert.equal(p2.audio.tracks.filter((t) => t.lane === 'music').length, 1, 'one music bed');
  assert.match(p2.audio.tracks.find((t) => t.lane === 'music').path, /upbeat/);
});

test('mix: lanes, trims, fades, mute/solo and an exact duck under the voice', () => {
  const pdir = join(dir, 'mix');
  ag(['init', pdir]);
  ff(['-f', 'lavfi', '-i', 'sine=f=330:d=8', '-ac', '2', join(pdir, 'audio', 'tone.wav')]);
  ff(['-f', 'lavfi', '-i', 'sine=f=880:d=8', '-ac', '2', join(pdir, 'audio', 'beep.wav')]);
  const f = join(pdir, 'project.json');
  const p = JSON.parse(readFileSync(f, 'utf8'));
  p.scenes[0].durationFrames = 210;
  p.audio = { tracks: [{ id: 'music', lane: 'music', path: 'audio/tone.wav', duck: true, fadeIn: 0.5 }, { id: 'fx', lane: 'sfx', path: 'audio/beep.wav', startFrame: 150, trimStart: 1, durationFrames: 15 }] };
  p.cues = { words: [{ text: 'hello', f0: 60, f1: 80 }, { text: 'there', f0: 85, f1: 120 }] };
  writeFileSync(f, JSON.stringify(p, null, 2));
  const out = join(dir, 'mix.mp4');
  ag(['render', '--project', pdir, '--quality', 'draft', '--out', out, '--force']);
  const rms = (at, len = 0.4) => { const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-ss', String(at), '-t', String(len), '-i', out, '-vn', '-af', 'astats=metadata=0', '-f', 'null', '-'], { encoding: 'utf8' }); const v = /RMS level dB: (-?inf|-?[\d.]+)/.exec(r.stderr.split('Overall').pop())?.[1]; return v === undefined ? NaN : /inf/.test(v) ? -Infinity : Number(v); };
  const before = rms(1.0), during = rms(2.8);
  assert.ok(Math.abs(before - during - 11) < 1, `the music dips ~11 dB while words are spoken: ${before} vs ${during}`);
  assert.ok(rms(0.0, 0.1) < before - 6, 'fade in');
  // The effect clip is trimmed to 15 frames starting at frame 150 (5 s): louder there than just after.
  assert.ok(rms(5.1, 0.3) > rms(5.8, 0.3) + 3, 'effect plays only for its length');
  // Solo the effects lane: the music disappears.
  p.audio.lanes = [{ id: 'sfx', solo: true }];
  writeFileSync(f, JSON.stringify(p, null, 2));
  ag(['render', '--project', pdir, '--quality', 'draft', '--out', out, '--force']);
  assert.ok(rms(1.0) < -60, 'soloed lane only');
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
