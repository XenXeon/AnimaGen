// Generator extras shared by the CLI and Studio: the presenter (mascot) and the channel
// end screen. Both are set up before the scenes are built, so the voice reads the outro
// line and every scene leaves room for the presenter.
import type { CharacterSpec } from '../schema/types.js';
import type { VideoPlan } from './plan.js';
import { patchProject, type Loaded } from '../project/store.js';
import { getCharacter, installOps, mascotForTopic } from '../character/library.js';
import { outroLine, type ChannelProfile } from './outro.js';
import { getChannel, installChannel } from './channels.js';
import { HOST } from './presenter.js';
import type { PatchOp } from '../project/idpath.js';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve as resolvePath } from 'node:path';

/** Resolves a presenter choice: "auto" (picked for the topic), a library id, a spec, or none. */
export function presenterSpec(choice: string | CharacterSpec | false | undefined, topic: string): CharacterSpec | undefined {
  if (!choice || choice === 'none' || choice === 'off') return undefined;
  if (typeof choice === 'object') return choice;
  if (choice === 'auto') return mascotForTopic(topic);
  const s = getCharacter(choice);
  if (!s) throw new Error(`no character "${choice}" in the library (animagen character list)`);
  return s;
}

/** Appends the end-screen scene for a channel (the voice says its line). */
export function withOutro(plan: VideoPlan, profile: ChannelProfile | undefined, portrait: boolean): VideoPlan {
  if (!profile || plan.scenes.some((s) => s.outro)) return plan;
  return { ...plan, scenes: [...plan.scenes, { narration: outroLine(profile, portrait), caption: profile.name, layout: 'ending', items: [], outro: profile }] };
}

export function channelProfile(choice: string | ChannelProfile | undefined): ChannelProfile | undefined {
  if (!choice || choice === 'none') return undefined;
  if (typeof choice === 'object') return choice;
  const p = getChannel(choice);
  if (!p) throw new Error(`no channel profile "${choice}" (animagen channel list)`);
  return p;
}

/** Installs the presenter as project.characters.host and the channel logo; returns the profile with its asset id. */
export function installExtras(l: Loaded, o: { presenter?: CharacterSpec; channel?: ChannelProfile }, who: string): { loaded: Loaded; channel?: ChannelProfile } {
  const ops: PatchOp[] = [];
  let channel = o.channel;
  if (o.presenter) ops.push(...installOps(l.project, l.dir, HOST, o.presenter));
  if (channel) {
    const ins = installChannel({ ...l.project, assets: ops.some((x) => x.path === '/assets') ? {} : l.project.assets }, l.dir, channel);
    ops.push(...ins.ops.filter((x) => !(x.path === '/assets' && ops.some((y) => y.path === '/assets'))));
    channel = ins.profile;
  }
  if (!ops.length) return { loaded: l, channel };
  return { loaded: patchProject(l, ops, { who, changeRequest: 'presenter and end screen' }).loaded, channel };
}

/**
 * Screenshots named in a plan ("screen" diagrams) become project assets: copied into
 * assets/screens, given an asset id, and measured (PNG/JPEG size) so they keep their shape.
 * Relative paths are resolved against `baseDir` (the plan file's folder).
 */
export function installPlanImages(l: Loaded, plan: VideoPlan, baseDir: string, who: string): { loaded: Loaded; plan: VideoPlan } {
  const ops: PatchOp[] = [];
  const next: VideoPlan = JSON.parse(JSON.stringify(plan));
  const seen = new Map<string, string>();
  for (const sc of next.scenes) {
    const d = sc.diagram as (typeof sc.diagram & { image?: string; size?: number[] }) | undefined;
    if (!d || (d.type as string) !== 'screen' || !d.image || l.project.assets?.[d.image]) continue;
    const src = isAbsolute(d.image) ? d.image : resolvePath(baseDir, d.image);
    if (!existsSync(src)) throw new Error(`screenshot not found: ${d.image}`);
    let aid = seen.get(src);
    if (!aid) {
      aid = `scr_${basename(src).replace(/\.[a-z0-9]+$/i, '').replace(/[^A-Za-z0-9_.-]/g, '_')}`;
      mkdirSync(join(l.dir, 'assets', 'screens'), { recursive: true });
      const rel = `assets/screens/${basename(src)}`;
      copyFileSync(src, join(l.dir, rel));
      if (!l.project.assets && !ops.some((o) => o.path === '/assets')) ops.push({ op: 'add', path: '/assets', value: {} });
      ops.push({ op: 'add', path: `/assets/${aid}`, value: { path: rel, kind: 'image' } });
      seen.set(src, aid);
    }
    d.size ??= imageSize(src);
    d.image = aid;
  }
  return { loaded: ops.length ? patchProject(l, ops, { who, changeRequest: 'screenshots for the plan' }).loaded : l, plan: next };
}

/** Pixel size of a PNG or JPEG (from its header). */
function imageSize(file: string): number[] | undefined {
  const b = readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xff) break;
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return undefined;
}
