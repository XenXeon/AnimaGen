// Writes one PNG per scene per library so we can eyeball that they draw the same thing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { drawScene } from './scenes.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { Canvas } from 'skia-canvas';

mkdirSync('results/frames', { recursive: true });
for (const scene of ['flat', 'heavy', 'kinetic']) {
  const a = createCanvas(960, 540);
  drawScene(a.getContext('2d'), scene, 1.0, 960, 540);
  writeFileSync(`results/frames/${scene}-napi.png`, a.toBuffer('image/png'));

  const b = new Canvas(960, 540);
  b.gpu = false;
  drawScene(b.getContext('2d'), scene, 1.0, 960, 540);
  writeFileSync(`results/frames/${scene}-skia.png`, b.toBufferSync('png'));
}
console.log('ok');
