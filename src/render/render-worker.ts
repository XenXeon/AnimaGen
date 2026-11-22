// Export worker: renders requested frames into shared slots.
import { parentPort, workerData } from 'node:worker_threads';
import { makeRenderer } from './node.js';

const { project, dir, formatId, scale, slots } = workerData as {
  project: never; dir: string; formatId?: string; scale: number; slots: SharedArrayBuffer[];
};
const views = slots.map((s) => new Uint8Array(s));

try {
  const r = await makeRenderer(project, dir, { formatId, scale });
  parentPort!.on('message', ({ i, frame, slot }: { i: number; frame: number; slot: number }) => {
    try {
      r.render(frame);
      views[slot].set(r.canvas.data());
      parentPort!.postMessage({ i, slot });
    } catch (e) {
      parentPort!.postMessage({ error: `frame ${frame}: ${(e as Error).message}` });
    }
  });
  parentPort!.postMessage('ready');
} catch (e) {
  parentPort!.postMessage({ error: (e as Error).message });
}
