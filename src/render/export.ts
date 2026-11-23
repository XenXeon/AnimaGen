// Video export: worker threads render frames into a fixed ring of
// SharedArrayBuffer slots; the main thread writes them to ffmpeg in order.
// (Design measured in Phase 0: flat memory at 4K, ~1-2x realtime at 1080p.)
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { cpus, freemem } from 'node:os';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Project } from '../schema/types.js';
import { prepare } from '../core/evaluate.js';
import { findFfmpeg, hasAmf, probe, type Probe } from './ffmpeg.js';
import { mixGraph } from './mixgraph.js';
import { mbFromTokens, type MotionBlurOpts } from './motionblur.js';

export interface ExportOptions {
  project: Project;
  dir: string;
  out: string;
  quality: 'draft' | 'final';
  formatId?: string;
  /** Output width in px (height follows the format's aspect). */
  width?: number;
  range?: [number, number];
  workers?: number;
  /** Optional mapping output frame -> source frame (used by the animatic). */
  frameMap?: number[];
  audio?: boolean;
  encoder?: 'auto' | 'amf' | 'x264';
  /** Output frame rate. Higher than the project's gives real in-between frames (the engine evaluates fractional time). */
  fps?: number;
  /** Adaptive motion blur. true = finish.motionBlur tokens; false/undefined = off. */
  motionBlur?: boolean | Partial<MotionBlurOpts>;
  onProgress?: (done: number, total: number) => void;
  /** Normalise the mix to this integrated loudness (LUFS, e.g. -14), measured first so it is a clean linear gain. */
  loudness?: number;
  /** Transparent overlay video: no background or ambient layers. prores = ProRes 4444 .mov (editors), webm = VP9 with alpha (web), png = lossless PNG-in-MOV. */
  alpha?: 'prores' | 'webm' | 'png';
}

export interface ExportResult {
  file: string; frames: number; fps: number; seconds: number; renderFps: number; encoder: string; width: number; height: number;
  motionBlur: boolean; blurStats?: { blurredFrames: number; totalSubframes: number; maxSamples: number }; probe: Probe;
}

const here = dirname(fileURLToPath(import.meta.url));

export async function exportVideo(o: ExportOptions): Promise<ExportResult> {
  const { ffmpeg } = findFfmpeg();
  const prep = prepare(o.project, { formatId: o.formatId });
  if (prep.errors.length) throw new Error('project has errors:\n  ' + prep.errors.join('\n  '));
  const projectFps = prep.fps;
  const fps = o.frameMap ? projectFps : (o.fps ?? projectFps);
  const step = projectFps / fps; // project frames per output frame
  const W = prep.format.w;
  const width = o.width ?? (o.quality === 'draft' ? Math.round(W * (2 / 3)) : W);
  const scale = width / W;
  const outW = Math.round((W * scale) / 2) * 2, outH = Math.round((prep.format.h * scale) / 2) * 2;
  const [r0, r1] = o.range ?? [0, prep.total];
  const frames = o.frameMap ?? Array.from({ length: Math.max(0, Math.round((r1 - r0) / step)) }, (_, i) => r0 + i * step);
  const total = frames.length;
  const mb = o.motionBlur ? { ...mbFromTokens(prep), ...(typeof o.motionBlur === 'object' ? o.motionBlur : {}), frameStep: step } : null;
  if (!total) throw new Error('nothing to render (empty range)');

  const useAmf = !o.alpha && (o.encoder === 'amf' || (o.encoder !== 'x264' && o.quality === 'final' && hasAmf()));
  const enc = useAmf
    ? ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', o.quality === 'final' ? '18' : '26', '-qp_p', o.quality === 'final' ? '20' : '28']
    : ['-c:v', 'libx264', '-preset', o.quality === 'final' ? 'veryfast' : 'superfast', '-crf', o.quality === 'final' ? '18' : '21'];

  // Sound: every audible clip, trimmed, faded, ducked and placed for this range.
  const audioIn: string[] = [];
  const audioArgs: string[] = [];
  const mg = o.audio === false || o.frameMap ? null : mixGraph(o.project, o.dir, 1, [r0 / projectFps, r1 / projectFps]);
  if (mg) {
    audioIn.push(...mg.inputs);
    let graph = mg.graph;
    let outLabel = mg.out;
    if (o.loudness !== undefined) {
      const m0 = mixGraph(o.project, o.dir, 0, [r0 / projectFps, r1 / projectFps])!;
      const norm = await measureLoudness(ffmpeg, m0.inputs, m0.graph, o.loudness, total / fps);
      if (norm) { graph += `;[aout]${norm},aresample=48000[anorm]`; outLabel = '[anorm]'; }
    }
    audioArgs.push('-filter_complex', graph, '-map', '0:v', '-map', outLabel, ...(o.alpha === 'webm' ? ['-c:a', 'libopus', '-b:a', '160k'] : ['-c:a', 'aac', '-b:a', '192k']), '-t', (total / fps).toFixed(3));
  }

  mkdirSync(dirname(resolve(o.out)), { recursive: true });
  const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${outW}x${outH}`, '-r', String(fps), '-i', 'pipe:0',
    ...audioIn, ...audioArgs, ...(o.alpha ? ALPHA_ENC[o.alpha] : [...enc, '-pix_fmt', 'yuv420p', '-movflags', '+faststart']), resolve(o.out)];
  const ff = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => (ffErr += d));
  ff.stdin.on('error', () => { /* surfaced via exit code */ });
  const ffDone = new Promise<number>((res) => ff.on('close', (code) => res(code ?? 1)));

  const nWorkers = Math.max(1, Math.min(o.workers ?? workersFor(outW, outH, !!mb), total));
  const NSLOTS = nWorkers * 2;
  const slots = Array.from({ length: NSLOTS }, () => new SharedArrayBuffer(outW * outH * 4));
  const slotBufs = slots.map((s) => Buffer.from(s));
  const free = [...slots.keys()];
  const workerFile = join(here, 'render-worker.mjs');
  const ws: Worker[] = [];
  for (let k = 0; k < nWorkers; k++) {
    ws.push(new Worker(workerFile, { workerData: { project: o.project, dir: o.dir, formatId: o.formatId, scale, slots, mb, transparent: !!o.alpha } }));
  }
  const t0 = performance.now();
  const sampleCounts: number[] = new Array(total).fill(1);
  // ANIMAGEN_MEMLOG=1 prints memory every 2 s (diagnosing leaks; workers share this process's RSS).
  const memLog = process.env.ANIMAGEN_MEMLOG ? setInterval(() => {
    const m = process.memoryUsage();
    process.stderr.write(`[mem] rss ${(m.rss / 2 ** 20).toFixed(0)} MB heap ${(m.heapUsed / 2 ** 20).toFixed(0)} ext ${(m.external / 2 ** 20).toFixed(0)} ab ${(m.arrayBuffers / 2 ** 20).toFixed(0)}\n`);
  }, 2000) : null;
  try {
    await Promise.all(ws.map((w) => new Promise<void>((res, rej) => {
      w.once('message', (m) => (m === 'ready' ? res() : rej(new Error(String(m?.error ?? m)))));
      w.once('error', rej);
    })));
    await new Promise<void>((resolveAll, reject) => {
      let next = 0, written = 0, flushing = false;
      const pending = new Map<number, number>();
      const idle = [...ws];
      const write = (buf: Buffer) => new Promise<void>((res) => ff.stdin.write(buf, () => res()));
      const dispatch = () => {
        while (idle.length && free.length && next < total) {
          const i = next++;
          idle.pop()!.postMessage({ i, frame: frames[i], slot: free.pop() });
        }
      };
      const flush = async () => {
        if (flushing) return;
        flushing = true;
        while (pending.has(written)) {
          const slot = pending.get(written)!;
          pending.delete(written);
          await write(slotBufs[slot]);
          free.push(slot);
          written++;
          o.onProgress?.(written, total);
          dispatch();
        }
        flushing = false;
        if (written === total) resolveAll();
      };
      for (const w of ws) {
        w.on('message', (m: { i: number; slot: number; samples?: number; error?: string }) => {
          if (m.error) return reject(new Error(m.error));
          sampleCounts[m.i] = m.samples ?? 1;
          pending.set(m.i, m.slot);
          idle.push(w);
          dispatch();
          void flush();
        });
        w.on('error', reject);
      }
      dispatch();
    });
  } finally {
    if (memLog) clearInterval(memLog);
    ff.stdin.end();
    await Promise.all(ws.map((w) => w.terminate()));
  }
  const code = await ffDone;
  if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${ffErr.trim().split('\n').slice(-3).join(' | ')}`);
  const seconds = (performance.now() - t0) / 1000;
  const pr = probe(resolve(o.out));
  if (pr.width !== outW || pr.height !== outH) throw new Error(`output check failed: expected ${outW}x${outH}, got ${pr.width}x${pr.height}`);
  statSync(resolve(o.out));
  return { file: resolve(o.out), frames: total, fps, seconds: +seconds.toFixed(2), renderFps: +(total / seconds).toFixed(1), encoder: useAmf ? 'h264_amf' : 'libx264', width: outW, height: outH, motionBlur: !!mb,
    blurStats: mb ? { blurredFrames: sampleCounts.filter((s) => s > 1).length, totalSubframes: sampleCounts.reduce((a, b) => a + b, 0), maxSamples: Math.max(...sampleCounts) } : undefined,
    probe: pr };
}

/**
 * How many render workers fit. Each holds its own engine, decoded images and several
 * frame-sized buffers (canvas, transition layers, readback; motion blur adds an
 * accumulator 4x a frame). One per spare core, but never more than about half of the
 * memory that is free right now. Measured peak per worker (1080x1920, motion blur): about
 * 200 MB plus 36 frames of pixels, from blur samples awaiting garbage collection. At 4K
 * with blur that is ~1.4 GB each, so 7 workers would want ~10 GB.
 */
export function workersFor(w: number, h: number, motionBlur: boolean): number {
  const frame = w * h * 4;
  const perWorker = 200 * 2 ** 20 + frame * (motionBlur ? 36 : 14) + frame * 2; // + its two ring slots
  const byMemory = Math.floor((freemem() * 0.5) / perWorker);
  return Math.max(1, Math.min(cpus().length - 1, byMemory));
}

/** First loudnorm pass on the mix alone (fast: no video). Returns the second-pass filter, or null if silent. */
async function measureLoudness(ffmpeg: string, inputs: string[], graph: string, target: number, seconds: number): Promise<string | null> {
  const tp = -1.5, lra = 11;
  const args = ['-hide_banner', '-nostats', ...inputs, '-filter_complex', `${graph};[aout]loudnorm=I=${target}:TP=${tp}:LRA=${lra}:print_format=json[m]`, '-map', '[m]', '-t', seconds.toFixed(3), '-f', 'null', '-'];
  const err = await new Promise<string>((res) => { const p = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => (e += d)); p.on('close', () => res(e)); });
  const m = /\{[^{}]*"input_i"[^{}]*\}/.exec(err);
  if (!m) return null;
  const j = JSON.parse(m[0]) as Record<string, string>;
  if (!isFinite(Number(j.input_i)) || Number(j.input_i) < -70) return null;
  return `loudnorm=I=${target}:TP=${tp}:LRA=${lra}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
}

/** Encoders that keep the alpha channel. */
const ALPHA_ENC: Record<'prores' | 'webm' | 'png', string[]> = {
  prores: ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0'],
  webm: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-row-mt', '1', '-auto-alt-ref', '0'],
  png: ['-c:v', 'png', '-pix_fmt', 'rgba'],
};
