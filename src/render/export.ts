// Video export: worker threads render frames into a fixed ring of
// SharedArrayBuffer slots; the main thread writes them to ffmpeg in order.
// (Design measured in Phase 0: flat memory at 4K, ~1-2x realtime at 1080p.)
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { cpus } from 'node:os';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Project } from '../schema/types.js';
import { prepare } from '../core/evaluate.js';
import { findFfmpeg, hasAmf, probe, type Probe } from './ffmpeg.js';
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

  const useAmf = o.encoder === 'amf' || (o.encoder !== 'x264' && o.quality === 'final' && hasAmf());
  const enc = useAmf
    ? ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', o.quality === 'final' ? '18' : '26', '-qp_p', o.quality === 'final' ? '20' : '28']
    : ['-c:v', 'libx264', '-preset', o.quality === 'final' ? 'veryfast' : 'superfast', '-crf', o.quality === 'final' ? '18' : '21'];

  // Audio inputs (offset by startFrame, trimmed for ranges).
  const audioIn: string[] = [];
  const filters: string[] = [];
  const tracks = o.audio === false || o.frameMap ? [] : (o.project.audio?.tracks ?? []);
  tracks.forEach((t, i) => {
    audioIn.push('-i', resolve(o.dir, t.path));
    const offset = ((t.startFrame ?? 0) - r0) / projectFps;
    const parts = [`[${i + 1}:a]`];
    const chain: string[] = [];
    if (offset < 0) chain.push(`atrim=start=${(-offset).toFixed(3)}`, 'asetpts=PTS-STARTPTS');
    if (offset > 0) chain.push(`adelay=${Math.round(offset * 1000)}:all=1`);
    if (t.gainDb) chain.push(`volume=${t.gainDb}dB`);
    chain.push('aformat=sample_rates=48000:channel_layouts=stereo');
    filters.push(parts[0] + chain.join(',') + `[a${i}]`);
  });
  const audioArgs: string[] = [];
  if (tracks.length) {
    const mix = tracks.length > 1 ? `${tracks.map((_, i) => `[a${i}]`).join('')}amix=inputs=${tracks.length}:normalize=0[aout]` : '';
    const graph = [...filters, mix].filter(Boolean).join(';');
    audioArgs.push('-filter_complex', tracks.length > 1 ? graph : graph.replace(/\[a0\]$/, '[aout]'), '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-t', (total / fps).toFixed(3));
  }

  mkdirSync(dirname(resolve(o.out)), { recursive: true });
  const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${outW}x${outH}`, '-r', String(fps), '-i', 'pipe:0',
    ...audioIn, ...audioArgs, ...enc, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(o.out)];
  const ff = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => (ffErr += d));
  ff.stdin.on('error', () => { /* surfaced via exit code */ });
  const ffDone = new Promise<number>((res) => ff.on('close', (code) => res(code ?? 1)));

  const nWorkers = Math.max(1, Math.min(o.workers ?? Math.max(1, cpus().length - 1), total));
  const NSLOTS = nWorkers * 2;
  const slots = Array.from({ length: NSLOTS }, () => new SharedArrayBuffer(outW * outH * 4));
  const slotBufs = slots.map((s) => Buffer.from(s));
  const free = [...slots.keys()];
  const workerFile = join(here, 'render-worker.mjs');
  const ws: Worker[] = [];
  for (let k = 0; k < nWorkers; k++) {
    ws.push(new Worker(workerFile, { workerData: { project: o.project, dir: o.dir, formatId: o.formatId, scale, slots, mb } }));
  }
  const t0 = performance.now();
  const sampleCounts: number[] = new Array(total).fill(1);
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
