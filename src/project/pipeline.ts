// Pipeline gates: submit, approve (human only), request changes, comments.
import type { Comment, Project, StageName } from '../schema/types.js';
import { save, targetHash, type Loaded } from './store.js';
import { STAGE_TARGET } from './template.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const now = () => new Date().toISOString();

function stageOf(p: Project, stage: string) {
  if (!p.pipeline.order.includes(stage as StageName)) throw Object.assign(new Error(`unknown stage "${stage}" (${p.pipeline.order.join(', ')})`), { code: 'E_STAGE' });
  p.pipeline.stages[stage as StageName] ??= { status: 'not_started', locks: [], approvals: [] };
  return p.pipeline.stages[stage as StageName]!;
}

/** Agent or human marks a stage as in progress / submitted for review. */
export function setStageStatus(l: Loaded, stage: string, status: 'in_progress' | 'in_review', who: string): Loaded {
  const next = clone(l.project);
  const st = stageOf(next, stage);
  if (st.status === 'approved' && status === 'in_progress' && !who.startsWith('human:')) {
    throw Object.assign(new Error(`stage "${stage}" is approved; reopening it needs the user (request changes in the review page)`), { code: 'E_HUMAN_ONLY' });
  }
  st.status = status;
  if (status === 'in_review' && st.rounds) st.rounds.current = (st.rounds.current ?? 0) + 1;
  return save(l, next, who, 'stage', `${stage} -> ${status}`);
}

/** Human approval. Records a content hash so later edits show up as stale approvals. */
export function approve(l: Loaded, o: { stage: string; target?: string; who: string; via: 'review-page' | 'tty'; note?: string }): Loaded {
  if (!o.who.startsWith('human:')) throw Object.assign(new Error('approvals are human-only'), { code: 'E_HUMAN_ONLY' });
  const next = clone(l.project);
  const st = stageOf(next, o.stage);
  const target = o.target ?? STAGE_TARGET[o.stage as StageName];
  const id = `apr_${String((next.approvals?.length ?? 0) + 1).padStart(2, '0')}_${o.stage}`;
  next.approvals = [...(next.approvals ?? []), { id, stage: o.stage as StageName, target, by: o.who, at: now(), contentHash: targetHash(next, target), via: o.via, note: o.note }];
  st.status = 'approved';
  st.approvals = [...(st.approvals ?? []), id];
  if (o.stage === 'storyboard') for (const s of next.scenes) for (const k of s.storyboard?.keyframes ?? []) k.status = 'approved';
  return save(l, next, o.who, 'approve', `${o.stage} approved (${target})`);
}

export function requestChanges(l: Loaded, o: { stage: string; who: string; note: string; sceneId?: string; frame?: number; box?: [number, number, number, number] }): Loaded {
  const next = clone(l.project);
  const st = stageOf(next, o.stage);
  st.status = 'changes_requested';
  const scene = next.scenes.find((s) => s.id === o.sceneId) ?? next.scenes[0];
  addCommentTo(scene, { author: o.who, text: `[${o.stage}] ${o.note}`, frame: o.frame, box: o.box });
  return save(l, next, o.who, 'stage', `${o.stage} -> changes_requested: ${o.note}`);
}

function addCommentTo(scene: Project['scenes'][number], c: Omit<Comment, 'id' | 'status'>): Comment {
  const all = scene.comments ?? (scene.comments = []);
  const id = `c_${scene.id}_${all.length + 1}`;
  const comment: Comment = { id, status: 'open', at: now(), ...c };
  all.push(comment);
  return comment;
}

export function addComment(l: Loaded, sceneId: string, c: Omit<Comment, 'id' | 'status'>): { loaded: Loaded; comment: Comment } {
  const next = clone(l.project);
  const scene = next.scenes.find((s) => s.id === sceneId);
  if (!scene) throw new Error(`no scene ${sceneId}`);
  const comment = addCommentTo(scene, c);
  return { loaded: save(l, next, c.author, 'comment', `comment ${comment.id}: ${c.text.slice(0, 60)}`), comment };
}

export function resolveComment(l: Loaded, id: string, who: string, note?: string): Loaded {
  const next = clone(l.project);
  for (const s of next.scenes) {
    const c = s.comments?.find((x) => x.id === id);
    if (c) {
      c.status = 'resolved';
      c.resolvedBy = who;
      if (note) c.text += `\n↳ ${who}: ${note}`;
      return save(l, next, who, 'comment', `resolved ${id}`);
    }
  }
  throw new Error(`no comment ${id}`);
}

export function listComments(p: Project, onlyOpen = false) {
  return p.scenes.flatMap((s) => (s.comments ?? []).filter((c) => !onlyOpen || c.status === 'open').map((c) => ({ scene: s.id, ...c })));
}
