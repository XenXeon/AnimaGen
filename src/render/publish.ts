// Publish kit: one folder per platform with everything an upload needs.
//   video (the right shape, levelled to the platform's loudness), captions (.srt),
//   a thumbnail, and an upload sheet: title, description with chapters, credits and
//   channel links, tags and hashtags.
// Platforms that need another shape (Shorts, TikTok and Reels are vertical) use a
// reflowed copy of the project, made once and reused.
import { existsSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import type { Layer, Project } from '../schema/types.js';
import { load } from '../project/store.js';
import { exportVideo } from './export.js';
import { captionCues, toSrt } from './subtitles.js';
import { makeRenderer } from './node.js';
import { PLATFORMS as LOUD } from './check.js';
import type { VideoPlan } from '../gen/plan.js';
import type { ChannelProfile } from '../gen/outro.js';

export const KIT_PLATFORMS: Record<string, { name: string; aspect: '16x9' | '9x16' | '1x1'; thumb: [number, number]; maxSeconds?: number; hashtags?: string[] }> = {
  youtube: { name: 'YouTube', aspect: '16x9', thumb: [1280, 720] },
  shorts: { name: 'YouTube Shorts', aspect: '9x16', thumb: [1080, 1920], maxSeconds: 180, hashtags: ['#shorts'] },
  tiktok: { name: 'TikTok', aspect: '9x16', thumb: [1080, 1920], maxSeconds: 600 },
  reels: { name: 'Instagram Reels', aspect: '9x16', thumb: [1080, 1920], maxSeconds: 180 },
  square: { name: 'Square (Instagram, LinkedIn, X)', aspect: '1x1', thumb: [1080, 1080] },
};

const ASPECT_OF = (p: Project) => { const f = p.formats[0]; return f.h > f.w * 1.1 ? '9x16' : f.w > f.h * 1.1 ? '16x9' : '1x1'; };
const fmtTime = (s: number) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };

/** Title, description (chapters, credits, links), tags and hashtags, from the project and its plan. */
export function uploadSheet(p: Project, platform: string): { title: string; description: string; tags: string[]; hashtags: string[]; chapters: string[] } {
  const g = (p.extensions as { generator?: { plan?: VideoPlan; credits?: { item: string; source: string; license: string; url?: string }[]; idea?: string } } | undefined)?.generator;
  const plan = g?.plan;
  const fps = p.timebase.fps;
  const kit = KIT_PLATFORMS[platform];
  const title = (plan?.title ?? p.meta.title).replace(/\s*\((landscape|vertical|square)[^)]*\)\s*$/i, '');
  // Chapters (YouTube: the first at 0:00, at least three, each 10 s or longer).
  const chapters: string[] = [];
  let t = 0, last = -99;
  p.scenes.forEach((s, i) => {
    const name = (plan?.scenes[i]?.caption ?? s.name ?? `Part ${i + 1}`).trim();
    if (i === 0 || t - last >= 10) { chapters.push(`${fmtTime(i === 0 ? 0 : t)} ${i === 0 ? 'Intro' : name}`); last = i === 0 ? 0 : t; }
    t += s.durationFrames / fps;
  });
  const useChapters = platform === 'youtube' && chapters.length >= 3;
  // Tags: the things the video shows and the words of its headlines.
  const words = new Map<string, number>();
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'how', 'why', 'what', 'into', 'more', 'than', 'they', 'when', 'its', 'our', 'out', 'can', 'all']);
  for (const s of plan?.scenes ?? []) for (const w of [...(s.items ?? []).map((x) => x.label ?? x.visual), s.caption ?? ''].join(' ').toLowerCase().split(/[^a-z0-9]+/)) if (w.length > 2 && !stop.has(w)) words.set(w, (words.get(w) ?? 0) + 1);
  const tags = [...new Set([title.toLowerCase(), ...[...words.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w)])].slice(0, 15);
  const hashtags = [...(kit?.hashtags ?? []), ...tags.slice(1, 5).map((w) => `#${w.replace(/\s+/g, '')}`)].slice(0, 5);
  const outro = plan?.scenes.find((s) => s.outro)?.outro as ChannelProfile | undefined;
  const credits = (g?.credits ?? []).map((c) => `${c.item}: ${c.source} (${c.license})${c.url ? ` ${c.url}` : ''}`);
  const music = (p.audio?.tracks ?? []).filter((c) => c.source?.license && c.source.library !== 'animagen').map((c) => `${c.name ?? c.id}: ${c.source?.credit ?? c.source?.id ?? ''} (${c.source?.license})`);
  const webCredits: string[] = [];
  const walkWeb = (ls: Layer[] = []) => { for (const ly of ls) { if (ly.web?.source?.credit && !webCredits.includes(ly.web.source.credit)) webCredits.push(ly.web.source.credit); walkWeb(ly.children); } };
  for (const sc of p.scenes) walkWeb(sc.layers);
  const chars = Object.values(p.characters ?? {}).filter((c) => c.source?.license).map((c) => `${c.name ?? 'Presenter'}: ${c.source!.from} (${c.source!.license})`);
  const lines = [
    plan?.summary ?? title,
    '',
    ...(useChapters ? ['Chapters', ...chapters, ''] : []),
    ...(outro?.links?.length ? [`${outro.name}`, ...outro.links.map((l) => `${({ youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', x: 'X', facebook: 'Facebook', linkedin: 'LinkedIn', twitch: 'Twitch', threads: 'Threads', website: 'Web', email: 'Email' } as Record<string, string>)[l.platform] ?? l.platform}: ${l.handle}`), ''] : []),
    ...(credits.length || music.length || chars.length || webCredits.length ? ['Credits', ...credits, ...music, ...chars, ...webCredits, ''] : []),
    'Made with AnimaGen.',
    ...(hashtags.length ? ['', hashtags.join(' ')] : []),
  ];
  return { title: platform === 'shorts' ? `${title} #shorts`.slice(0, 100) : title.slice(0, 100), description: lines.join('\n').slice(0, 4900), tags, hashtags, chapters: useChapters ? chapters : [] };
}

async function thumbnail(l: ReturnType<typeof load>, out: string, size: [number, number]) {
  const r = await makeRenderer(l.project, l.dir, { width: size[0] });
  const first = r.prep.scenes[0];
  // The title scene once everything is on screen (its storyboard frame).
  const kf = first.scene.storyboard?.keyframes?.[0]?.frame;
  r.render(first.start + (kf ?? Math.round(first.scene.durationFrames * 0.7)));
  writeFileSync(out, r.canvas.toBuffer('image/png') as Buffer);
}

export interface KitResult { platform: string; name: string; folder: string; video?: string; thumbnail: string; sheet: string; skipped?: string; source: string }

/** Builds the kit for each platform into <project>/renders/publish/<platform>/. */
export async function publishKit(dir: string, platforms: string[], o: { quality: 'draft' | 'final'; res?: string; video?: boolean; onProgress?: (msg: string, frac: number) => void }): Promise<KitResult[]> {
  const base = load(dir);
  const out: KitResult[] = [];
  const shapes = new Map<string, string>([[ASPECT_OF(base.project), dir]]);
  for (const [k, pf] of platforms.map((x) => [x, KIT_PLATFORMS[x]] as const)) {
    if (!pf) throw Object.assign(new Error(`unknown platform "${k}" (${Object.keys(KIT_PLATFORMS).join(', ')})`), { code: 'E_PLATFORM' });
    const folder = join(dir, 'renders', 'publish', k);
    mkdirSync(folder, { recursive: true });
    o.onProgress?.(`${pf.name}: preparing the ${pf.aspect.replace('x', ':')} version…`, out.length / platforms.length);
    let src = shapes.get(pf.aspect);
    if (!src) {
      // A sibling project in the other shape (made once, reused by every platform that needs it).
      const sibling = `${dir.replace(/[\\/]+$/, '')}-${pf.aspect}`;
      if (existsSync(join(sibling, 'project.json'))) src = sibling;
      else { const { reflow } = await import('../gen/reflow.js'); src = (await reflow(dir, pf.aspect, sibling)).dir; }
      shapes.set(pf.aspect, src);
    }
    const l = load(src);
    const seconds = l.project.scenes.reduce((n, s) => n + s.durationFrames, 0) / l.project.timebase.fps;
    const sheet = uploadSheet(l.project, k);
    const thumb = join(folder, 'thumbnail.png');
    await thumbnail(l, thumb, pf.thumb);
    const sheetFile = join(folder, 'upload.txt');
    writeFileSync(sheetFile, `TITLE\n${sheet.title}\n\nDESCRIPTION\n${sheet.description}\n\nTAGS\n${sheet.tags.join(', ')}\n`);
    writeFileSync(join(folder, 'upload.json'), JSON.stringify({ platform: k, ...sheet, seconds: +seconds.toFixed(1) }, null, 2));
    if (l.project.cues?.words?.length) writeFileSync(join(folder, 'captions.srt'), toSrt(captionCues(l.project)));
    if (o.video === false) { out.push({ platform: k, name: pf.name, folder, thumbnail: thumb, sheet: sheetFile, source: src }); continue; }
    if (pf.maxSeconds && seconds > pf.maxSeconds) { out.push({ platform: k, name: pf.name, folder, thumbnail: thumb, sheet: sheetFile, source: src, skipped: `${Math.round(seconds)} s is longer than ${pf.name} allows (${pf.maxSeconds} s)` }); continue; }
    const fmt = l.project.formats[0];
    const long = { '720p': 1280, '1080p': 1920, '1440p': 2560, '4k': 3840 }[o.res ?? '1080p'] ?? 1920;
    const width = fmt.w >= fmt.h ? long : Math.round((long * fmt.w) / fmt.h);
    const video = join(folder, `${basename(dir)}-${k}.mp4`);
    await exportVideo({ project: l.project, dir: l.dir, out: video, quality: o.quality, width, motionBlur: o.quality === 'final', loudness: LOUD[k === 'square' ? 'youtube' : k]?.lufs ?? -14,
      onProgress: (d, n) => o.onProgress?.(`${pf.name}: rendering ${d}/${n}`, (out.length + d / n) / platforms.length) });
    out.push({ platform: k, name: pf.name, folder, video, thumbnail: thumb, sheet: sheetFile, source: src });
  }
  return out;
}

export const listKit = (dir: string) => (existsSync(join(dir, 'renders', 'publish')) ? readdirSync(join(dir, 'renders', 'publish')) : []);
