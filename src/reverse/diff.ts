// Rebuild vs reference, shot by shot: the same moment rendered from the project and
// pulled from the reference, compared in Lab (mean colour difference), plus a
// side-by-side sheet to look at. Diff, fix once, diff again, then stop.
import { createCanvas } from '@napi-rs/canvas';
import type { Loaded } from '../project/store.js';
import { makeRenderer } from '../render/node.js';
import { frameAt } from './video.js';
import { rgbToLab, dE } from './color.js';

export interface DiffRow { scene: string; t: number; score: number; meanDE: number }

export async function diffReference(l: Loaded, reference: string, o: { width?: number } = {}): Promise<{ rows: DiffRow[]; average: number; sheet: Buffer }> {
  const width = o.width ?? 320;
  const r = await makeRenderer(l.project, l.dir, { width });
  const W = r.outW, H = r.outH, fps = r.prep.fps;
  const rows: DiffRow[] = [];
  const pairs: { ref: Uint8Array; out: Uint8Array; label: string }[] = [];
  for (const ps of r.prep.scenes) {
    const f = ps.start + Math.round(ps.scene.durationFrames * 0.6);
    const t = f / fps;
    const ref = await frameAt(reference, t, W, H).catch(() => null);
    if (!ref) continue;
    const out = r.renderBuffer(f).data;
    let s = 0, n = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = y * W + x;
      s += dE(rgbToLab(ref[i * 3], ref[i * 3 + 1], ref[i * 3 + 2]), rgbToLab(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]));
      n++;
    }
    const meanDE = s / n;
    rows.push({ scene: ps.scene.id, t: +t.toFixed(2), meanDE: +meanDE.toFixed(1), score: Math.max(0, Math.round(100 - meanDE * 2.5)) });
    pairs.push({ ref, out: Uint8Array.from(out), label: `${ps.scene.id} · ${t.toFixed(1)} s · ${Math.max(0, Math.round(100 - meanDE * 2.5))}%` });
  }
  // Sheet: reference | rebuild, one row per shot.
  const pad = 8, head = 22, rowH = H + head + pad;
  const c = createCanvas(W * 2 + pad * 3, pad + Math.max(1, pairs.length) * rowH + 28);
  const g = c.getContext('2d');
  g.fillStyle = '#16161c'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffffff'; g.font = '600 15px sans-serif';
  g.fillText('Reference', pad, 20); g.fillText('Rebuild', W + pad * 2, 20);
  pairs.forEach((pr, k) => {
    const y = 28 + pad + k * rowH;
    const put = (rgb: Uint8Array, x: number, rgba: boolean) => {
      const img = g.createImageData(W, H);
      for (let i = 0; i < W * H; i++) { const s0 = rgba ? i * 4 : i * 3; img.data[i * 4] = rgb[s0]; img.data[i * 4 + 1] = rgb[s0 + 1]; img.data[i * 4 + 2] = rgb[s0 + 2]; img.data[i * 4 + 3] = 255; }
      g.putImageData(img, x, y + head);
    };
    put(pr.ref, pad, false);
    put(pr.out, W + pad * 2, true);
    g.fillStyle = '#d8d8e0'; g.font = '13px sans-serif'; g.fillText(pr.label, pad, y + 15);
  });
  const average = rows.length ? Math.round(rows.reduce((a, b) => a + b.score, 0) / rows.length) : 0;
  return { rows, average, sheet: c.toBuffer('image/png') };
}
