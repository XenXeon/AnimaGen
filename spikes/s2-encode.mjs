// S2: encode ceiling + end-to-end export.
//  Part A: pipe pre-rendered raw RGBA frames into ffmpeg -> encode-only fps per encoder.
//  Part B: real pipeline: N worker threads render frames into a fixed ring of
//          SharedArrayBuffer slots -> main thread writes slots to ffmpeg in order.
//          No per-frame allocation, so 4K doesn't churn memory.
//
//   node s2-encode.mjs [lib]           lib = napi | skia (default napi)
//   E2E_ONLY=4K E2E_ENC=h264_amf node s2-encode.mjs napi   (rerun a subset)
import { spawn } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { drawScene } from './scenes.mjs';

const FFMPEG = process.env.FFMPEG ||
  'C:/Users/USER/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe';
const FPS = 30;

async function makeRenderer(lib, W, H) {
  if (lib === 'napi') {
    const { createCanvas } = await import('@napi-rs/canvas');
    const c = createCanvas(W, H);
    return { ctx: c.getContext('2d'), raw: () => c.data() };
  }
  const { Canvas } = await import('skia-canvas');
  const c = new Canvas(W, H);
  c.gpu = false;
  return { ctx: c.getContext('2d'), raw: () => c.toBufferSync('raw') };
}

if (!isMainThread) {
  const { lib, scene, W, H, slots } = workerData;
  const views = slots.map((s) => new Uint8Array(s));
  const r = await makeRenderer(lib, W, H);
  parentPort.on('message', ({ i, slot }) => {
    drawScene(r.ctx, scene, i / FPS, W, H);
    views[slot].set(r.raw());
    parentPort.postMessage({ i, slot });
  });
  parentPort.postMessage('ready');
} else {
  const lib = process.argv[2] || 'napi';
  mkdirSync('results/video', { recursive: true });

  function ffmpeg(W, H, encArgs, outFile) {
    const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS),
      '-i', 'pipe:0', ...encArgs, '-pix_fmt', 'yuv420p', outFile];
    const p = spawn(FFMPEG, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    p.stdin.on('error', (e) => console.error('ffmpeg stdin:', e.code));
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const done = new Promise((res) => p.on('close', (code) => res({ code, err })));
    // Resolves once ffmpeg has consumed the bytes, so the caller may reuse the buffer.
    const write = (buf) => new Promise((res) => p.stdin.write(buf, res));
    return { write, end: () => { p.stdin.end(); return done; } };
  }

  const ENCODERS = {
    'x264-ultrafast': ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20'],
    'x264-veryfast': ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'],
    'x264-medium': ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20'],
    'h264_amf': ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', '20', '-qp_p', '22'],
  };

  // Part A: encode-only.
  async function encodeOnly(W, H, enc, total, distinct) {
    const { createCanvas } = await import('@napi-rs/canvas');
    const c = createCanvas(W, H);
    const frames = [];
    for (let i = 0; i < distinct; i++) {
      drawScene(c.getContext('2d'), 'flat', i / FPS, W, H);
      frames.push(Buffer.from(c.data()));
    }
    const f = ffmpeg(W, H, ENCODERS[enc], `results/video/s2-${enc}-${H}p.mp4`);
    const t0 = performance.now();
    for (let i = 0; i < total; i++) await f.write(frames[i % distinct]);
    const { code, err } = await f.end();
    const s = (performance.now() - t0) / 1000;
    return code === 0 ? { fps: +(total / s).toFixed(1) } : { error: err.trim().split('\n').slice(-2).join(' | ') };
  }

  // Part B: render workers -> slot ring -> ffmpeg.
  async function endToEnd(W, H, scene, enc, total, nWorkers) {
    const NSLOTS = nWorkers * 2;
    const slots = Array.from({ length: NSLOTS }, () => new SharedArrayBuffer(W * H * 4));
    const slotBufs = slots.map((s) => Buffer.from(s)); // views, not copies
    const free = [...slots.keys()];
    const ws = [];
    for (let k = 0; k < nWorkers; k++) ws.push(new Worker(new URL(import.meta.url), { workerData: { lib, scene, W, H, slots } }));
    await Promise.all(ws.map((w) => new Promise((res) => w.once('message', res))));
    const out = `results/video/s2-e2e-${scene}-${lib}-${H}p-${enc}.mp4`;
    const f = ffmpeg(W, H, ENCODERS[enc], out);
    const t0 = performance.now();
    let next = 0, written = 0, flushing = false;
    const pending = new Map(); // frame index -> slot
    const idle = [...ws];
    await new Promise((resolve) => {
      const dispatch = () => {
        while (idle.length && free.length && next < total) idle.pop().postMessage({ i: next++, slot: free.pop() });
      };
      const flush = async () => {
        if (flushing) return;
        flushing = true;
        while (pending.has(written)) {
          const slot = pending.get(written);
          pending.delete(written);
          await f.write(slotBufs[slot]);
          free.push(slot);
          written++;
          dispatch();
        }
        flushing = false;
        if (written === total) resolve();
      };
      for (const w of ws) {
        w.on('message', ({ i, slot }) => {
          pending.set(i, slot);
          idle.push(w);
          dispatch();
          flush();
        });
      }
      dispatch();
    });
    const { code, err } = await f.end();
    const s = (performance.now() - t0) / 1000;
    await Promise.all(ws.map((w) => w.terminate()));
    return code === 0
      ? { fps: +(total / s).toFixed(1), seconds: +s.toFixed(1), mb: +(statSync(out).size / 1e6).toFixed(1), file: out }
      : { error: err.trim() };
  }

  const only = process.env.E2E_ONLY;
  const fast = process.env.E2E_ENC || 'x264-veryfast';
  const nWorkers = Number(process.env.WORKERS || 7);
  const results = { lib, partA: [], partB: [] };
  for (const [name, W, H, distinct] of only ? [] : [['1080p', 1920, 1080, 30], ['4K', 3840, 2160, 12]]) {
    for (const enc of Object.keys(ENCODERS)) {
      const r = { size: name, enc, ...(await encodeOnly(W, H, enc, 150, distinct)) };
      results.partA.push(r);
      console.log('A', JSON.stringify(r));
    }
  }
  // End-to-end: 10 s of video each.
  for (const [name, W, H] of [['1080p', 1920, 1080], ['4K', 3840, 2160]].filter(([n]) => !only || n === only)) {
    for (const scene of ['flat', 'heavy', 'kinetic']) {
      const r = { size: name, scene, enc: fast, workers: nWorkers, ...(await endToEnd(W, H, scene, fast, 300, nWorkers)) };
      results.partB.push(r);
      console.log('B', JSON.stringify(r));
    }
  }
  writeFileSync(`results/s2-${lib}${only ? '-' + only : ''}-${fast}.json`, JSON.stringify(results, null, 2));
}
