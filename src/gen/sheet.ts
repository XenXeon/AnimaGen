// Contact sheet of every library graphic (`animagen graphics sheet`).
import { writeFileSync } from 'node:fs';
import { GRAPHICS, makeGraphic } from './graphics.js';
import { paletteTokens } from './palettes.js';
import { newProject } from '../project/template.js';
import { makeRenderer } from '../render/node.js';
import type { Layer } from '../schema/types.js';

export async function sheet(out: string, palette = 'vivid') {
  const p = newProject({ id: 'sheet', title: 'sheet' });
  p.tokens = paletteTokens(palette);
  const names = Object.keys(GRAPHICS);
  const cols = 9, cw = 1920 / cols;
  const rows = Math.ceil(names.length / cols);
  const layers: Layer[] = [];
  names.forEach((n, i) => {
    const g = makeGraphic(n, `g${i}`)!;
    const x = (i % cols) * cw + cw / 2, y = Math.floor(i / cols) * 175 + 80;
    g.props = { x, y, scale: 0.55 };
    layers.push(g, { id: `t${i}`, type: 'text', props: { x, y: y + 72, text: n, size: 18, weight: 500, color: '{color.muted}' } });
  });
  p.formats = [{ id: 'main', w: 1920, h: rows * 175 + 20 }];
  p.scenes = [{ id: 's01', durationFrames: 10, background: '{color.bg}', layers, motions: [] }];
  const r = await makeRenderer(p, '.', { width: 1920 });
  r.render(1);
  writeFileSync(out, r.canvas.toBuffer('image/png'));
}
