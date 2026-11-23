// Channel profiles (Node side): saved once in ~/.animagen/channels and reused for every
// video's end screen and upload kit. The end-screen recipe itself is in outro.ts.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';
import type { Project } from '../schema/types.js';
import type { PatchOp } from '../project/idpath.js';
import { PLATFORMS, type ChannelProfile } from './outro.js';
export type ChannelProfileT = ChannelProfile;

export const CHANNEL_DIR = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'channels');

const safeId = (s: string) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'channel').slice(0, 40);

export function listChannels(): { id: string; profile: ChannelProfile }[] {
  if (!existsSync(CHANNEL_DIR)) return [];
  return readdirSync(CHANNEL_DIR).filter((d) => existsSync(join(CHANNEL_DIR, d, 'channel.json')))
    .map((d) => { try { return { id: d, profile: JSON.parse(readFileSync(join(CHANNEL_DIR, d, 'channel.json'), 'utf8')) as ChannelProfile }; } catch { return null; } })
    .filter((x): x is { id: string; profile: ChannelProfile } => !!x);
}

export function getChannel(id: string): ChannelProfile | undefined {
  const f = join(CHANNEL_DIR, safeId(id), 'channel.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined;
}

/** Saves a profile; a logo file given as a path is copied in beside it. */
export function saveChannel(p: ChannelProfile, id?: string, logoFile?: string): string {
  const cid = safeId(id ?? p.name);
  const dir = join(CHANNEL_DIR, cid);
  mkdirSync(dir, { recursive: true });
  const out: ChannelProfile = { ...p, name: p.name.trim().slice(0, 60) };
  if (logoFile && existsSync(logoFile)) { const f = join(dir, `logo${extname(logoFile).toLowerCase()}`); copyFileSync(logoFile, f); out.logo = f; }
  out.links = (p.links ?? []).filter((l) => l.handle?.trim() && (PLATFORMS as readonly string[]).includes(l.platform)).map((l) => ({ platform: l.platform, handle: l.handle.trim().slice(0, 80) }));
  writeFileSync(join(dir, 'channel.json'), JSON.stringify(out, null, 2));
  return cid;
}

export function deleteChannel(id: string) { rmSync(join(CHANNEL_DIR, safeId(id)), { recursive: true, force: true }); }

/** Copies the logo into the project and returns the patch plus the profile with its asset id. */
export function installChannel(project: Project, dir: string, p: ChannelProfile): { ops: PatchOp[]; profile: ChannelProfile } {
  const ops: PatchOp[] = [];
  const profile = { ...p };
  if (p.logo && existsSync(p.logo)) {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const rel = `assets/channel-logo${extname(p.logo).toLowerCase()}`;
    copyFileSync(p.logo, join(dir, rel));
    if (!project.assets) ops.push({ op: 'add', path: '/assets', value: {} });
    ops.push({ op: 'add', path: '/assets/channel_logo', value: { path: rel, kind: 'image' } });
    profile.logo = 'channel_logo';
  } else delete profile.logo;
  return { ops, profile };
}

export const isLogoFile = (f: string) => /\.(png|jpe?g|webp|svg)$/i.test(basename(f));
