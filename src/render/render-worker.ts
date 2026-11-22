// Export worker: renders requested frames (fractional allowed, optional motion
// blur) into shared slots.
import { parentPort, workerData } from 'node:worker_threads';
import { makeRenderer } from './node.js';
import type { MotionBlurOpts } from './motionblur.js';

const { project, dir, formatId, scale, slots, mb } = workerData as {
  project: never; dir: string; formatId?: string; scale: number; slots: SharedArrayBuffer[]; mb: MotionBlurOpts | null;
};
const views = slots.map((s) => new Uint8Array(s));

try {
  const r = await makeRenderer(project, dir, { formatId, scale });
  parentPort!.on('message', ({ i, frame, slot }: { i: number; frame: number; slot: number }) => {
    try {
      const { data, samples } = r.renderBuffer(frame, mb);
      views[slot].set(data);
      parentPort!.postMessage({ i, slot, samples });
    } catch (e) {
      parentPort!.postMessage({ error: `frame ${frame}: ${(e as Error).message}` });
    }
  });
  parentPort!.postMessage('ready');
} catch (e) {
  parentPort!.postMessage({ error: (e as Error).message });
}
