// S8: why does slowly zooming text stutter?
// Renders "Every idea starts small." under a slow zoom (1.00 -> 1.06 over 105
// frames, like ambient.push) and measures the sub-pixel position of the ink's
// right edge per frame. Smooth text moves a tiny bit every frame; snapped text
// holds still for several frames then jumps.
//   node spikes/s8-text-jitter.mjs [mode...]
import { createCanvas, Path2D } from '@napi-rs/canvas';

const W = 960, H = 540, N = 105;
const TEXT = 'Every idea starts small.';

// Ink-weighted right edge: for each row, sum coverage; use column moments of the
// rightmost 40px band to get a sub-pixel estimate.
function rightEdge(ctx) {
  const d = ctx.getImageData(0, 0, W, H).data;
  let maxX = 0;
  for (let y = 0; y < H; y++) for (let x = W - 1; x > maxX; x--) if (d[(y * W + x) * 4] > 8) { maxX = x; break; }
  let sw = 0, sx = 0;
  for (let y = 0; y < H; y++) for (let x = Math.max(0, maxX - 40); x <= maxX; x++) {
    const v = d[(y * W + x) * 4] / 255;
    sw += v; sx += v * x;
  }
  return sx / sw;
}

import opentype from 'opentype.js';
import { readFileSync } from 'node:fs';
const font = opentype.parse(readFileSync('C:/Windows/Fonts/seguisb.ttf').buffer);
const otPath = font.getPath(TEXT, 0, 0, 23);
const bb = otPath.getBoundingBox();
const textPath = new Path2D(font.getPath(TEXT, -(bb.x1 + bb.x2) / 2, -(bb.y1 + bb.y2) / 2, 23).toPathData(3));

function scaleAt(i) { return 1 + 0.06 * (i / (N - 1)); }

const MODES = {
  fillText(ctx, s) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    ctx.font = '500 23px "Segoe UI"'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TEXT, 0, 0);
  },
  geometric(ctx, s) {
    ctx.textRendering = 'geometricPrecision';
    MODES.fillText(ctx, s);
  },
  bigFontScaledDown(ctx, s) {
    // Rasterize at 8x font size under a 1/8 transform: hinting has less effect.
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.scale(s / 8, s / 8);
    ctx.font = '500 184px "Segoe UI"'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TEXT, 0, 0);
  },
  outlinePath(ctx, s) {
    // Glyph outlines from the font file, filled as a vector path.
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    ctx.fillStyle = '#fff';
    ctx.fill(textPath);
  },
  ellipse(ctx, s) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 140, 10, 0, 0, Math.PI * 2); ctx.fill();
  },
};

// Temporal smoothness: R = mean|I(t+1) - 2I(t) + I(t-1)| / mean|I(t+1) - I(t)|.
// Smooth slow motion changes each pixel steadily (R well below 1); stepping
// (frozen, then jump) approaches R = 2.
export function smoothness(frames) {
  let d1 = 0, d2 = 0;
  for (let t = 1; t < frames.length - 1; t++) {
    const a = frames[t - 1], b = frames[t], c = frames[t + 1];
    for (let i = 0; i < b.length; i += 4) {
      d1 += Math.abs(c[i] - b[i]);
      d2 += Math.abs(c[i] - 2 * b[i] + a[i]);
    }
  }
  return d2 / d1;
}

const modes = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(MODES);
for (const m of modes) {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  const frames = [];
  for (let i = 0; i < N; i++) { MODES[m](ctx, scaleAt(i)); frames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data)); }
  console.log(`${m.padEnd(18)} R = ${smoothness(frames).toFixed(3)}  (lower is smoother; ~2 = stepping)`);
}
void rightEdge; void Path2D;
