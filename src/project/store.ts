// Project storage: load/save with revision numbers, a history log, snapshots
// for undo, content hashes for approvals, and lock enforcement.
//
// Layout of a project directory:
//   project.json                 the source of truth
//   .animagen/history.jsonl      one entry per write (who, rev, summary)
//   .animagen/snapshots/<rev>.json  full copies for undo
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, statSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Project, StageName } from '../schema/types.js';
import { applyPatch, diffPaths, getAt, pathOverlaps, type PatchOp } from './idpath.js';

export interface Loaded { dir: string; file: string; project: Project; text: string }

export function findProjectFile(target = '.'): string {
  const p = resolve(target);
  if (existsSync(p) && statSync(p).isFile()) return p;
  const f = join(p, 'project.json');
  if (existsSync(f)) return f;
  throw new Error(`no project.json in ${p}`);
}

export function load(target = '.'): Loaded {
  const file = findProjectFile(target);
  const text = readFileSync(file, 'utf8');
  let project: Project;
  try { project = JSON.parse(text); } catch (e) { throw new Error(`project.json is not valid JSON: ${(e as Error).message}`); }
  const loaded = { dir: dirname(file), file, project, text };
  detectExternalEdit(loaded);
  return loaded;
}

/** Canonical JSON: sorted keys, so hashes don't depend on key order. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonical((v as Record<string, unknown>)[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

export function contentHash(v: unknown): string {
  return 'sha256:' + createHash('sha256').update(canonical(v)).digest('hex').slice(0, 32);
}

function metaDir(dir: string) {
  const d = join(dir, '.animagen');
  mkdirSync(join(d, 'snapshots'), { recursive: true });
  return d;
}

export interface HistoryEntry {
  rev: number;
  at: string;
  who: string;
  kind: 'save' | 'patch' | 'approve' | 'comment' | 'stage' | 'external' | 'begin' | 'end' | 'undo' | 'init';
  summary?: string[];
  note?: string;
  hash?: string;
}

export function readHistory(dir: string): HistoryEntry[] {
  const f = join(dir, '.animagen', 'history.jsonl');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export function appendHistory(dir: string, e: HistoryEntry) {
  appendFileSync(join(metaDir(dir), 'history.jsonl'), JSON.stringify(e) + '\n');
}

function fileHash(text: string) { return createHash('sha256').update(text).digest('hex').slice(0, 16); }

/**
 * If project.json changed since the last recorded write (someone edited the file
 * directly), log an "external" history entry with a structural diff.
 */
function detectExternalEdit(l: Loaded) {
  const hist = readHistory(l.dir);
  const last = [...hist].reverse().find((e) => e.hash);
  if (!last || last.hash === fileHash(l.text)) return;
  const snap = join(l.dir, '.animagen', 'snapshots', `${last.rev}.json`);
  let summary: string[] = ['(no snapshot to diff against)'];
  if (existsSync(snap)) {
    try { summary = diffPaths(JSON.parse(readFileSync(snap, 'utf8')), l.project).slice(0, 60); } catch { /* ignore */ }
  }
  const rev = l.project.meta?.rev ?? last.rev;
  appendHistory(l.dir, { rev, at: new Date().toISOString(), who: 'external', kind: 'external', summary, hash: fileHash(l.text) });
  writeFileSync(join(metaDir(l.dir), 'snapshots', `${rev}.json`), l.text);
}

/** Writes the project (rev + 1), logs history, stores a snapshot. Atomic rename. */
export function save(l: Loaded, next: Project, who: string, kind: HistoryEntry['kind'], note?: string): Loaded {
  const before = l.project;
  next.meta = { ...next.meta, rev: (before.meta?.rev ?? 0) + 1, updatedBy: who, updatedAt: new Date().toISOString() };
  const text = JSON.stringify(next, null, 2) + '\n';
  const tmp = l.file + '.tmp';
  writeFileSync(tmp, text);
  renameSync(tmp, l.file);
  const summary = diffPaths(before, next).filter((s) => !s.includes('/meta/')).slice(0, 60);
  appendHistory(l.dir, { rev: next.meta.rev, at: next.meta.updatedAt!, who, kind, summary, note, hash: fileHash(text) });
  writeFileSync(join(metaDir(l.dir), 'snapshots', `${next.meta.rev}.json`), text);
  return { ...l, project: next, text };
}

/** Creates a brand new project file (used by init). */
export function create(dir: string, project: Project) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'project.json');
  const text = JSON.stringify(project, null, 2) + '\n';
  writeFileSync(file, text);
  appendHistory(dir, { rev: project.meta.rev, at: new Date().toISOString(), who: project.meta.updatedBy ?? 'init', kind: 'init', hash: fileHash(text) });
  writeFileSync(join(metaDir(dir), 'snapshots', `${project.meta.rev}.json`), text);
}

export function snapshot(dir: string, rev: number): Project | null {
  const f = join(dir, '.animagen', 'snapshots', `${rev}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

// ---- locks -------------------------------------------------------------------

export interface LockHit { path: string; stage: StageName; glob: string }

/** Paths in `ops` that touch content locked by an approved stage. */
export function lockedHits(p: Project, ops: PatchOp[]): LockHit[] {
  const hits: LockHit[] = [];
  for (const [stage, st] of Object.entries(p.pipeline?.stages ?? {})) {
    if (st?.status !== 'approved') continue;
    for (const glob of st.locks ?? []) {
      for (const op of ops) {
        for (const path of [op.path, op.from].filter(Boolean) as string[]) {
          if (path.startsWith('/approvals') || path.startsWith('/meta')) continue;
          if (pathOverlaps(glob, path)) hits.push({ path, stage: stage as StageName, glob });
        }
      }
    }
  }
  return hits;
}

/** Paths Claude (non-human) may never write directly. */
export function forbiddenForAgent(ops: PatchOp[]): string[] {
  return ops.filter((o) => /^\/approvals(\/|$)/.test(o.path) || /^\/pipeline\/stages\/[^/]+\/(status|approvals)$/.test(o.path)).map((o) => o.path);
}

export function patchProject(l: Loaded, ops: PatchOp[], opts: { who: string; expectRev?: number; changeRequest?: string; dryRun?: boolean }) {
  if (opts.expectRev !== undefined && opts.expectRev !== l.project.meta.rev) {
    throw Object.assign(new Error(`stale rev: expected ${opts.expectRev}, file is at ${l.project.meta.rev}. Run "history since" and re-read before patching.`), { code: 'E_STALE_REV' });
  }
  if (!opts.who.startsWith('human:')) {
    const bad = forbiddenForAgent(ops);
    if (bad.length) throw Object.assign(new Error(`only a human can write approvals or stage status: ${bad.join(', ')}`), { code: 'E_HUMAN_ONLY' });
  }
  const hits = lockedHits(l.project, ops);
  if (hits.length && !opts.changeRequest) {
    throw Object.assign(new Error(`locked by approved stage(s): ${hits.map((h) => `${h.path} [${h.stage}: ${h.glob}]`).join('; ')}. Pass --change-request "why" to proceed.`), { code: 'E_LOCKED', hits });
  }
  const next = applyPatch(l.project, ops);
  if (opts.dryRun) return { loaded: l, next, hits };
  const note = hits.length ? `change request: ${opts.changeRequest}` : undefined;
  return { loaded: save(l, next, opts.who, 'patch', note), next, hits };
}

/** Content an approval target refers to. "@" targets are composites across scenes. */
export function targetContent(p: Project, target: string): unknown {
  switch (target) {
    case '@look': return { lookframes: p.lookframes ?? [], tokens: p.tokens ?? {} };
    case '@storyboard': return p.scenes.map((s) => ({ id: s.id, storyboard: s.storyboard ?? null }));
    case '@animatic': return p.scenes.map((s) => ({ id: s.id, durationFrames: s.durationFrames, storyboard: s.storyboard ?? null }));
    case '@build': return p.scenes;
    case '@export': { const { approvals: _a, meta: _m, pipeline: _p, ...rest } = p; return rest; }
    default: return getAt(p, target);
  }
}

/** Hash of the content an approval target points at. */
export function targetHash(p: Project, target: string): string {
  return contentHash(targetContent(p, target));
}
