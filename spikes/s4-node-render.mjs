// Renders every parity case with both Skia bindings to results/parity/*.png,
// and the S5 variable-font sweep ink counts to results/s5-node.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { Canvas } from 'skia-canvas';
import { CASES, W, H, VF_WEIGHTS, drawWeight, inkCount } from './parity-cases.mjs';

mkdirSync('results/parity', { recursive: true });
const makers = {
  napi: () => { const c = createCanvas(W, H); return { c, ctx: c.getContext('2d'), png: () => c.toBuffer('image/png') }; },
  skia: () => { const c = new Canvas(W, H); c.gpu = false; return { c, ctx: c.getContext('2d'), png: () => c.toBufferSync('png') }; },
};

const errors = {};
for (const [lib, make] of Object.entries(makers)) {
  for (const [name, fn] of Object.entries(CASES)) {
    const r = make();
    try { fn(r.ctx); writeFileSync(`results/parity/${name}.${lib}.png`, r.png()); }
    catch (e) { errors[`${name}.${lib}`] = String(e.message); }
  }
}

const vf = {};
const metrics = {};
for (const [lib, make] of Object.entries(makers)) {
  vf[lib] = VF_WEIGHTS.map((w) => {
    const r = make();
    drawWeight(r.ctx, w);
    return inkCount(r.ctx.getImageData(0, 0, W, H).data);
  });
  const r = make();
  metrics[lib] = {};
  for (const f of ['48px Arial', 'bold 32px Arial', '44px "Segoe UI"', '64px Bahnschrift']) {
    r.ctx.font = f;
    metrics[lib][f] = +r.ctx.measureText('Hamburgefonstiv 123').width.toFixed(2);
  }
}
writeFileSync('results/s5-node.json', JSON.stringify({ weights: VF_WEIGHTS, ink: vf, metrics, errors }, null, 2));
console.log(JSON.stringify({ weights: VF_WEIGHTS, ink: vf, metrics, errors }, null, 2));
