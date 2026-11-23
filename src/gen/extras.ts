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
