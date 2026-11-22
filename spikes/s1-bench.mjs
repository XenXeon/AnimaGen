// S1: rasterizer benchmark. Measures draw + raw-RGBA readback per frame
// (readback is what an ffmpeg pipe needs, and skia-canvas rasterizes lazily
// at export time, so draw-only numbers would be misleading).
//
//   node s1-bench.mjs                      -> full matrix, writes results/s1.json
//   node s1-bench.mjs --quick              -> fewer frames
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync, mkdirSync } from 'node:fs';
import { drawScene } from './scenes.mjs';

async function makeRenderer(lib, W, H) {
  if (lib === 'napi') {
    const { createCanvas } = await import('@napi-rs/canvas');
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    return { ctx, render: async () => canvas.data() };
  }
  if (lib === 'skia' || lib === 'skia-gpu') {
    const { Canvas } = await import('skia-canvas');
    const canvas = new Canvas(W, H);
    canvas.gpu = lib === 'skia-gpu';
    const ctx = canvas.getContext('2d');
    return { ctx, canvas, render: async () => canvas.toBufferSync('raw') };
  }
  throw new Error('unknown lib ' + lib);
}

const FPS = 30;

async function renderFrames(lib, scene, W, H, frames, offset = 0) {
  const r = await makeRenderer(lib, W, H);
  let bytes = 0;
  for (let i = 0; i < frames; i++) {
    drawScene(r.ctx, scene, (offset + i) / FPS, W, H);
    const buf = await r.render();
    bytes += buf.length;
  }
  return bytes;
}

if (!isMainThread) {
  const { lib, scene, W, H, frames, offset } = workerData;
  await renderFrames(lib, scene, W, H, 2, offset); // warmup
  parentPort.postMessage('ready');
  parentPort.once('message', async () => {
    const t0 = performance.now();
    await renderFrames(lib, scene, W, H, frames, offset);
    parentPort.postMessage(performance.now() - t0);
  });
} else {
  const quick = process.argv.includes('--quick');
  const N = quick ? 12 : 30;
  const sizes = { '1080p': [1920, 1080], '4K': [3840, 2160] };
  const libs = ['skia', 'napi', 'skia-gpu'];
  const scenes = ['flat', 'heavy', 'kinetic'];
  const WORKERS = 8;
  const results = [];

  async function single(lib, scene, W, H) {
    await renderFrames(lib, scene, W, H, 3); // warmup
    const t0 = performance.now();
    await renderFrames(lib, scene, W, H, N);
    return (performance.now() - t0) / N;
  }

  async function parallel(lib, scene, W, H, workers) {
    const per = Math.ceil((N * 2) / workers);
    const ws = [];
    for (let i = 0; i < workers; i++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { lib, scene, W, H, frames: per, offset: i * per } });
      ws.push(w);
    }
    await Promise.all(ws.map((w) => new Promise((res, rej) => { w.once('message', res); w.once('error', rej); })));
    const t0 = performance.now();
    await Promise.all(ws.map((w) => new Promise((res, rej) => { w.once('message', res); w.once('error', rej); w.postMessage('go'); })));
    const wall = performance.now() - t0;
    await Promise.all(ws.map((w) => w.terminate()));
    return (per * workers) / (wall / 1000); // frames per second
  }

  for (const [sizeName, [W, H]] of Object.entries(sizes)) {
    for (const scene of scenes) {
      for (const lib of libs) {
        const row = { size: sizeName, scene, lib };
        try {
          row.msPerFrame1T = +(await single(lib, scene, W, H)).toFixed(1);
          if (lib !== 'skia-gpu') row.fps8W = +(await parallel(lib, scene, W, H, WORKERS)).toFixed(1);
        } catch (e) {
          row.error = String(e.message || e).slice(0, 200);
        }
        results.push(row);
        console.log(JSON.stringify(row));
      }
    }
  }
  mkdirSync('results', { recursive: true });
  writeFileSync('results/s1.json', JSON.stringify({ cpu: 'Ryzen 7 3750H', node: process.version, N, results }, null, 2));
}
