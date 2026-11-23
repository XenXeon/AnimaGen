// Export worker: renders requested frames (fractional allowed, optional motion
// blur) into shared slots.
import { parentPort, workerData } from 'node:worker_threads';
import { makeRenderer } from './node.js';
import type { MotionBlurOpts } from './motionblur.js';

const { project, dir, formatId, scale, slots, mb, transparent } = workerData as {
  project: never; dir: string; formatId?: string; scale: number; slots: SharedArrayBuffer[]; mb: MotionBlurOpts | null; transparent?: boolean;
};
const views = slots.map((s) => new Uint8Array(s));

try {
  const r = await makeRenderer(project, dir, { formatId, scale, transparent });
  parentPort!.on('message', ({ i, frame, slot }: { i: number; frame: number; slot: number }) => {
    try {
      const { data, samples } = r.renderBuffer(frame, mb);
      views[slot].set(data);
      // The canvas hands back premultiplied pixels; alpha video wants them straight.
      if (transparent) { const v = views[slot]; for (let p = 0; p < v.length; p += 4) { const a = v[p + 3]; if (a && a < 255) { const k = 255 / a; v[p] = Math.min(255, Math.round(v[p] * k)); v[p + 1] = Math.min(255, Math.round(v[p + 1] * k)); v[p + 2] = Math.min(255, Math.round(v[p + 2] * k)); } } }
      parentPort!.postMessage({ i, slot, samples });
    } catch (e) {
      parentPort!.postMessage({ error: `frame ${frame}: ${(e as Error).message}` });
    }
  });
  parentPort!.postMessage('ready');
} catch (e) {
  parentPort!.postMessage({ error: (e as Error).message });
}
