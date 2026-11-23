// Decoding a reference video into small RGB frames for analysis (ffmpeg, area scaling).
import { spawn } from 'node:child_process';
import { findFfmpeg, probe, type Probe } from '../render/ffmpeg.js';

export interface Frames { w: number; h: number; fps: number; frames: Uint8Array[]; probe: Probe; seconds: number }

export function decodeFrames(file: string, o: { width?: number; fps?: number; maxSeconds?: number } = {}): Promise<Frames> {
  const { ffmpeg } = findFfmpeg();
  const pr = probe(file);
  if (!pr.width || !pr.height) throw Object.assign(new Error('no video stream in that file'), { code: 'E_NO_VIDEO' });
  const seconds = Math.min(pr.duration || 0, o.maxSeconds ?? 600);
  // Analysis rate: dense enough for 1-3 frame timing on short clips, lighter on long ones.
  const fps = o.fps ?? (seconds > 180 ? 8 : seconds > 60 ? 10 : 15);
  const w = o.width ?? 320;
  const h = Math.max(2, Math.round((w * pr.height) / pr.width / 2) * 2);
  return new Promise((res, rej) => {
    const args = ['-v', 'error', '-i', file, '-t', String(seconds), '-an', '-vf', `fps=${fps},scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const size = w * h * 3;
    const frames: Uint8Array[] = [];
    let buf: Buffer = Buffer.alloc(0), err = '';
    p.stdout.on('data', (d: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= size) { frames.push(new Uint8Array(buf.subarray(0, size))); buf = buf.subarray(size); }
    });
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 || frames.length ? res({ w, h, fps, frames, probe: pr, seconds: frames.length / fps }) : rej(new Error(`could not decode the video: ${err.trim().split('\n').pop()}`))));
  });
}

/** One frame at time t, as RGB at the given width (for the side-by-side diff). */
export function frameAt(file: string, t: number, width: number, height: number): Promise<Uint8Array> {
  const { ffmpeg } = findFfmpeg();
  return new Promise((res, rej) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-ss', t.toFixed(3), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:${height}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => chunks.push(d));
    p.on('close', () => { const b = Buffer.concat(chunks); b.length >= width * height * 3 ? res(new Uint8Array(b.subarray(0, width * height * 3))) : rej(new Error(`no frame at ${t}s`)); });
  });
}
