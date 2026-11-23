// Checks an exported video file (not the project): loudness and true peak against a
// platform's target, sound that drops out, frozen or black stretches, and flashing
// that could trigger photosensitive seizures. Everything is measured by ffmpeg's own
// analysers in two quick passes over a downscaled copy, so it runs on any CPU.
import { spawn } from 'node:child_process';
import { findFfmpeg, probe, type Probe } from './ffmpeg.js';

export interface VideoFinding { code: string; severity: 'error' | 'warn' | 'info'; at?: [number, number]; message: string; fix?: string }
export interface Loudness { integrated: number; truePeak: number; range: number }
export interface VideoCheck { file: string; platform: string; probe: Probe; loudness?: Loudness; flashes: number; findings: VideoFinding[] }

/** Loudness targets (integrated LUFS, true-peak ceiling dBTP) people publish to. */
export const PLATFORMS: Record<string, { name: string; lufs: number; tp: number; aspect?: string; maxSeconds?: number }> = {
  youtube: { name: 'YouTube', lufs: -14, tp: -1 },
  shorts: { name: 'YouTube Shorts', lufs: -14, tp: -1, aspect: '9:16', maxSeconds: 180 },
  tiktok: { name: 'TikTok', lufs: -14, tp: -1, aspect: '9:16', maxSeconds: 600 },
  reels: { name: 'Instagram Reels', lufs: -14, tp: -1, aspect: '9:16', maxSeconds: 180 },
  podcast: { name: 'Podcast / Spotify', lufs: -16, tp: -1 },
  broadcast: { name: 'Broadcast (EBU R128)', lufs: -23, tp: -1 },
};

function run(args: string[]): Promise<{ out: string; err: string; code: number }> {
  const { ffmpeg } = findFfmpeg();
  return new Promise((res) => {
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => res({ out, err, code: code ?? 1 }));
  });
}

const num = (re: RegExp, s: string) => { const m = re.exec(s); return m ? Number(m[1]) : NaN; };
const spans = (s: string, a: RegExp, b: RegExp): [number, number][] => {
  const starts = [...s.matchAll(a)].map((m) => Number(m[1]));
  const ends = [...s.matchAll(b)].map((m) => Number(m[1]));
  return starts.map((t, i) => [t, ends[i] ?? Infinity]);
};

/** Luminance (0-1, linear) of each frame, from ffmpeg's per-frame Y average. */
function lumaSeries(out: string): { t: number; L: number }[] {
  const res: { t: number; L: number }[] = [];
  let t = 0;
  for (const line of out.split(/\r?\n/)) {
    const pt = /pts_time:([\d.]+)/.exec(line);
    if (pt) { t = Number(pt[1]); continue; }
    const y = /YAVG=([\d.]+)/.exec(line);
    if (y) { const v = Math.max(0, Math.min(1, (Number(y[1]) - 16) / 219)); res.push({ t, L: Math.pow(v, 2.2) }); }
  }
  return res;
}

/**
 * Counts flashes the way the photosensitivity guidelines describe them: a pair of
 * opposing luminance swings of at least 10% where the darker state is below 0.8.
 * Returns the worst number of flashes in any one-second window, and where.
 */
export function flashRate(series: { t: number; L: number }[]): { worst: number; at: number } {
  const swings: { t: number; dir: number }[] = [];
  let anchor = series[0]?.L ?? 0, dir = 0;
  for (const { t, L } of series) {
    const d = L - anchor;
    const nd = Math.sign(d);
    if (Math.abs(d) >= 0.1 && Math.min(L, anchor) < 0.8) {
      if (nd !== dir) swings.push({ t, dir: nd });
      dir = nd; anchor = L;
    } else if ((dir > 0 && L > anchor) || (dir < 0 && L < anchor)) anchor = L; // follow the extreme
  }
  let worst = 0, at = 0;
  for (let i = 0; i < swings.length; i++) {
    let j = i;
    while (j < swings.length && swings[j].t - swings[i].t <= 1) j++;
    const flashes = Math.floor((j - i) / 2);
    if (flashes > worst) { worst = flashes; at = swings[i].t; }
  }
  return { worst, at };
}

export async function checkVideo(file: string, o: { platform?: string; target?: number } = {}): Promise<VideoCheck> {
  const pf = PLATFORMS[o.platform ?? 'youtube'] ?? PLATFORMS.youtube;
  const target = o.target ?? pf.lufs;
  const info = probe(file);
  const findings: VideoFinding[] = [];
  const dur = info.duration;

  const video = run(['-hide_banner', '-nostats', '-i', file, '-map', '0:v:0', '-vf',
    'scale=96:-2,freezedetect=n=0.002:d=2,blackdetect=d=0.3:pix_th=0.06,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-']);
  const audio = info.audio ? run(['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true,silencedetect=n=-45dB:d=1.5', '-f', 'null', '-']) : null;
  const [v, au] = await Promise.all([video, audio]);

  // Sound
  let loud: Loudness | undefined;
  if (!au) findings.push({ code: 'no-sound', severity: 'info', message: 'The video has no sound track.' });
  else {
    const sum = au.err.slice(au.err.lastIndexOf('Summary:'));
    loud = { integrated: num(/I:\s+(-?[\d.]+) LUFS/, sum), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/, sum), range: num(/LRA:\s+(-?[\d.]+) LU/, sum) };
    if (isFinite(loud.integrated) && Math.abs(loud.integrated - target) > 2) {
      findings.push({ code: 'loudness', severity: 'warn', message: `Loudness is ${loud.integrated.toFixed(1)} LUFS; ${pf.name} plays at ${target} LUFS, so it will sound ${loud.integrated < target ? 'quieter than' : 'louder than (and be turned down below)'} other videos.`, fix: `Export again with loudness normalisation (render --loudness ${target}).` });
    }
    if (isFinite(loud.truePeak) && loud.truePeak > pf.tp) {
      findings.push({ code: 'true-peak', severity: 'error', message: `True peak reaches ${loud.truePeak.toFixed(1)} dBTP (limit ${pf.tp}); it will distort on phones and after re-encoding.`, fix: 'Export with loudness normalisation, or lower the loudest track.' });
    }
    for (const [a, b] of spans(au.err, /silence_start: (-?[\d.]+)/g, /silence_end: ([\d.]+)/g)) {
      const e = Math.min(b, dur);
      if (a > 1 && e < dur - 1.5 && e - a >= 2.5) findings.push({ code: 'sound-drop', severity: 'warn', at: [+a.toFixed(2), +e.toFixed(2)], message: `The sound drops out for ${(e - a).toFixed(1)} s.`, fix: 'Tighten the pause, or add music or ambience under it.' });
    }
  }

  // Picture
  for (const [a, b] of spans(v.err, /freeze_start: ([\d.]+)/g, /freeze_end: ([\d.]+)/g)) {
    const e = Math.min(b, dur);
    // A held end card is fine; a frozen middle usually isn't.
    if (e - a >= 3 && a < dur - 4) findings.push({ code: 'frozen', severity: 'warn', at: [+a.toFixed(2), +e.toFixed(2)], message: `Nothing moves for ${(e - a).toFixed(1)} s.`, fix: 'Add a slow push, a float or a new beat to the scene.' });
  }
  for (const m of v.err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) {
    const a = Number(m[1]), e = Number(m[2]);
    if (a > 0.3 && e - a >= 0.4) findings.push({ code: 'black', severity: 'warn', at: [a, e], message: `The picture goes black for ${(e - a).toFixed(1)} s.`, fix: 'Shorten the dip or transition.' });
  }
  const series = lumaSeries(v.out);
  const fl = flashRate(series);
  if (fl.worst > 3) findings.push({ code: 'flashing', severity: 'error', at: [+fl.at.toFixed(2), +(fl.at + 1).toFixed(2)], message: `${fl.worst} flashes within one second: a seizure risk for people with photosensitive epilepsy (the limit is 3).`, fix: 'Slow the flashes, lower their contrast, or make them smaller.' });

  // Platform shape and length
  if (pf.aspect === '9:16' && info.width && info.height && Math.abs(info.width / info.height - 9 / 16) > 0.02) findings.push({ code: 'shape', severity: 'warn', message: `${pf.name} expects vertical 9:16; this video is ${info.width}×${info.height}.`, fix: 'Reflow the video to 9:16 (Studio: Export → Other shapes).' });
  if (pf.maxSeconds && dur > pf.maxSeconds) findings.push({ code: 'length', severity: 'info', message: `${pf.name} takes up to ${pf.maxSeconds / 60} min; this is ${(dur / 60).toFixed(1)} min.` });
  if (!findings.some((f) => f.severity !== 'info')) findings.push({ code: 'ok', severity: 'info', message: `Ready for ${pf.name}: loudness, peaks, motion and flashing all pass.` });

  return { file, platform: o.platform ?? 'youtube', probe: info, loudness: loud, flashes: fl.worst, findings };
}
