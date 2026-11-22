// Locating ffmpeg/ffprobe and probing hardware encoders.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

let cached: { ffmpeg: string; ffprobe: string } | null = null;

export function findFfmpeg(): { ffmpeg: string; ffprobe: string } {
  if (cached) return cached;
  const tryBin = (p: string) => spawnSync(p, ['-version'], { stdio: 'ignore' }).status === 0;
  if (process.env.FFMPEG && tryBin(process.env.FFMPEG)) {
    const probe = process.env.FFPROBE ?? process.env.FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
    return (cached = { ffmpeg: process.env.FFMPEG, ffprobe: probe });
  }
  if (tryBin('ffmpeg')) return (cached = { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' });
  // winget installs (Gyan.FFmpeg) that aren't on this shell's PATH yet.
  const base = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(base)) {
    for (const pkg of readdirSync(base).filter((d) => /ffmpeg/i.test(d))) {
      const root = join(base, pkg);
      for (const sub of readdirSync(root)) {
        const bin = join(root, sub, 'bin');
        const exe = join(bin, 'ffmpeg.exe');
        if (existsSync(exe) && tryBin(exe)) return (cached = { ffmpeg: exe, ffprobe: join(bin, 'ffprobe.exe') });
      }
    }
  }
  throw Object.assign(new Error('ffmpeg not found. Install it (winget install Gyan.FFmpeg) or set FFMPEG=path'), { code: 'E_NO_FFMPEG' });
}

/** Whether the AMD hardware H.264 encoder works on this machine (cached per ffmpeg path). */
export function hasAmf(): boolean {
  const { ffmpeg } = findFfmpeg();
  const cacheFile = join(tmpdir(), 'animagen-encoders.json');
  let cache: Record<string, boolean> = {};
  try { cache = JSON.parse(readFileSync(cacheFile, 'utf8')); } catch { /* none yet */ }
  if (ffmpeg in cache) return cache[ffmpeg];
  const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.2', '-c:v', 'h264_amf', '-f', 'null', '-'], { stdio: 'ignore', timeout: 15000 });
  cache[ffmpeg] = r.status === 0;
  try { writeFileSync(cacheFile, JSON.stringify(cache)); } catch { /* ignore */ }
  return cache[ffmpeg];
}

export interface Probe { width: number; height: number; fps: number; frames: number; duration: number; codec: string; audio: boolean }

export function probe(file: string): Probe {
  const { ffprobe } = findFfmpeg();
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffprobe failed: ${r.stderr}`);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
  const [n, d] = String(v?.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: v?.width, height: v?.height, fps: d ? n / d : 0, frames: Number(v?.nb_frames ?? 0),
    duration: Number(j.format?.duration ?? 0), codec: v?.codec_name, audio: j.streams.some((s: { codec_type: string }) => s.codec_type === 'audio'),
  };
}
