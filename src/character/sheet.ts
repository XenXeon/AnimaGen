// A character sheet: one character in a grid of expressions and gestures, rendered by the
// real engine (what the creator, the CLI and an agent look at to judge a design).
import { writeFileSync } from 'node:fs';
import type { CharacterSpec, Layer, MotionInstance, Project } from '../schema/types.js';
import { newProject } from '../project/template.js';
import { makeRenderer } from '../render/node.js';
import { CHAR_DIR } from './library.js';

const CELLS: { expression: string; gesture?: string; params?: Record<string, unknown> }[] = [
  { expression: 'neutral' }, { expression: 'happy', gesture: 'wave' }, { expression: 'joyful' }, { expression: 'laugh', gesture: 'celebrate' },
  { expression: 'excited' }, { expression: 'love' }, { expression: 'surprised', gesture: 'surprise' }, { expression: 'shocked' },
  { expression: 'thinking', gesture: 'think' }, { expression: 'curious', gesture: 'point', params: { side: 'right' } }, { expression: 'confused', gesture: 'shrug' }, { expression: 'skeptical' },
  { expression: 'worried' }, { expression: 'sad' }, { expression: 'angry' }, { expression: 'sleepy' },
];

/** Library specs refer to files as "lib:<id>/<file>": in a sheet those become assets under CHAR_DIR. */
function withLibAssets(spec: CharacterSpec, p: Project) {
  const s: CharacterSpec = JSON.parse(JSON.stringify(spec));
  p.assets ??= {};
  const map = (v: string | undefined, k: string) => { if (!v?.startsWith('lib:')) return v; const id = `lib_${k}`.replace(/[^A-Za-z0-9_.-]/g, '_'); p.assets![id] = { path: v.slice(4), kind: 'image' }; return id; };
  if (s.image) s.image = map(s.image, 'image');
  if (s.faces) for (const k of Object.keys(s.faces)) s.faces[k] = map(s.faces[k], k)!;
  return s;
}

export async function characterSheet(spec: CharacterSpec, out: string, o: { cols?: number; cell?: number; background?: string } = {}) {
  const cols = o.cols ?? 4, cell = o.cell ?? 420;
  const rows = Math.ceil(CELLS.length / cols);
  const p = newProject({ id: 'sheet', title: 'Character sheet', aspect: '16x9', fps: 30, mode: 'autopilot' });
  p.formats = [{ ...p.formats[0], id: 'sheet', w: cols * cell, h: rows * cell }];
  p.characters = { c: withLibAssets(spec, p) };
  const layers: Layer[] = [], motions: MotionInstance[] = [];
  CELLS.forEach((c, i) => {
    const x = (i % cols) * cell + cell / 2, y = Math.floor(i / cols) * cell;
    layers.push({ id: `c${i}`, type: 'character', props: { character: 'c', h: cell * 0.7, x, y: y + cell * 0.86, expression: c.expression, talk: 0 } });
    layers.push({ id: `t${i}`, type: 'text', props: { text: c.gesture ? `${c.expression} · ${c.gesture}` : c.expression, size: Math.round(cell * 0.055), weight: 650, color: '#e9e7f5', x, y: y + cell * 0.95, align: 'center' } });
    if (c.gesture) motions.push({ id: `g${i}`, preset: `char.${c.gesture}`, target: `c${i}`, at: 0, ...(c.params ? { params: c.params } : {}) });
  });
  p.scenes = [{ id: 's1', durationFrames: 60, background: o.background ?? '#232540', layers, motions }];
  const r = await makeRenderer(p, CHAR_DIR, { scale: 1 });
  r.render(14);
  writeFileSync(out, r.canvas.toBuffer('image/png') as Buffer);
  return out;
}
