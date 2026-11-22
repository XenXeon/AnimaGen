// S3: does canvaskit-wasm run SkSL runtime effects on a CPU surface in Node
// (no DOM, no WebGL)? Compare against the same halftone written as a plain
// JS typed-array pass.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { drawScene } from './scenes.mjs';

const require = createRequire(import.meta.url);
const CanvasKitInit = require('canvaskit-wasm');

const W = 1920, H = 1080, CELL = 10, RUNS = 10;
mkdirSync('results/frames', { recursive: true });

// Source frame: the "flat" scene rendered by @napi-rs/canvas.
const src = createCanvas(W, H);
drawScene(src.getContext('2d'), 'flat', 1.0, W, H);
const srcPng = src.toBuffer('image/png');
const srcRGBA = new Uint8ClampedArray(src.getContext('2d').getImageData(0, 0, W, H).data);

const SKSL = `
uniform shader img;
uniform float cell;
half4 main(float2 p) {
  float2 c = (floor(p / cell) + 0.5) * cell;
  half4 col = img.eval(c);
  float lum = dot(col.rgb, half3(0.299, 0.587, 0.114));
  float r = (1.0 - lum) * cell * 0.75;
  float d = length(p - c);
  float ink = 1.0 - smoothstep(r - 0.75, r + 0.75, d);
  return mix(half4(0.96, 0.93, 0.85, 1.0), half4(0.13, 0.25, 0.65, 1.0), ink);
}`;

const out = { W, H, cell: CELL };

// --- CanvasKit path -------------------------------------------------------
let t0 = performance.now();
const CK = await CanvasKitInit();
out.canvaskitInitMs = +(performance.now() - t0).toFixed(0);

const surface = CK.MakeSurface(W, H); // CPU raster surface
out.surfaceCreated = !!surface;
const effect = CK.RuntimeEffect.Make(SKSL, (err) => { out.compileError = err; });
out.effectCompiled = !!effect;

if (surface && effect) {
  const image = CK.MakeImageFromEncoded(srcPng);
  const child = image.makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Nearest, CK.MipmapMode.None);
  const shader = effect.makeShaderWithChildren([CELL], [child]);
  const paint = new CK.Paint();
  paint.setShader(shader);
  const canvas = surface.getCanvas();
  const info = { width: W, height: H, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB };

  const frame = () => {
    canvas.drawRect(CK.LTRBRect(0, 0, W, H), paint);
    surface.flush();
    return canvas.readPixels(0, 0, info);
  };
  frame(); // warmup
  t0 = performance.now();
  let px;
  for (let i = 0; i < RUNS; i++) px = frame();
  out.canvaskitMsPerFrame = +((performance.now() - t0) / RUNS).toFixed(1);

  // Correctness: write a PNG of the result and sample some pixels.
  const ck = createCanvas(W, H);
  const id = ck.getContext('2d').createImageData(W, H);
  id.data.set(px);
  ck.getContext('2d').putImageData(id, 0, 0);
  writeFileSync('results/frames/s3-canvaskit-halftone.png', ck.toBuffer('image/png'));
  let inked = 0;
  for (let i = 0; i < px.length; i += 4 * 97) if (px[i + 2] > 120 && px[i] < 80) inked++;
  out.canvaskitInkedSamples = inked;
}

// --- Plain JS typed-array path -------------------------------------------
function halftoneJS(srcPx, dst) {
  const r0 = 0.96 * 255, g0 = 0.93 * 255, b0 = 0.85 * 255;
  const r1 = 0.13 * 255, g1 = 0.25 * 255, b1 = 0.65 * 255;
  for (let y = 0; y < H; y++) {
    const cy = (Math.floor(y / CELL) + 0.5) * CELL;
    const sy = Math.min(H - 1, Math.floor(cy));
    for (let x = 0; x < W; x++) {
      const cx = (Math.floor(x / CELL) + 0.5) * CELL;
      const si = (sy * W + Math.min(W - 1, Math.floor(cx))) * 4;
      const lum = (srcPx[si] * 0.299 + srcPx[si + 1] * 0.587 + srcPx[si + 2] * 0.114) / 255;
      const r = (1 - lum) * CELL * 0.75;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      let ink = (d - (r - 0.75)) / 1.5;
      ink = ink < 0 ? 1 : ink > 1 ? 0 : 1 - ink * ink * (3 - 2 * ink);
      const o = (y * W + x) * 4;
      dst[o] = r0 + (r1 - r0) * ink;
      dst[o + 1] = g0 + (g1 - g0) * ink;
      dst[o + 2] = b0 + (b1 - b0) * ink;
      dst[o + 3] = 255;
    }
  }
}
const dst = new Uint8ClampedArray(W * H * 4);
halftoneJS(srcRGBA, dst);
t0 = performance.now();
for (let i = 0; i < RUNS; i++) halftoneJS(srcRGBA, dst);
out.jsMsPerFrame = +((performance.now() - t0) / RUNS).toFixed(1);
const js = createCanvas(W, H);
const jid = js.getContext('2d').createImageData(W, H);
jid.data.set(dst);
js.getContext('2d').putImageData(jid, 0, 0);
writeFileSync('results/frames/s3-js-halftone.png', js.toBuffer('image/png'));

console.log(JSON.stringify(out, null, 2));
writeFileSync('results/s3.json', JSON.stringify(out, null, 2));
