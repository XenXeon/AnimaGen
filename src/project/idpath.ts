// ID paths: JSON-Pointer-like paths where array elements may be addressed by
// their `id` ("/scenes/s01/layers/logo/props/x") as well as by index.
// Patches use RFC 6902 operations over ID paths, so they survive reordering.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export interface PatchOp {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  from?: string;
  value?: unknown;
}

const unesc = (s: string) => s.replace(/~1/g, '/').replace(/~0/g, '~');
const esc = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');

export function splitPath(path: string): string[] {
  if (path === '' || path === '/') return [];
  if (!path.startsWith('/')) throw new Error(`path must start with "/": ${path}`);
  return path.slice(1).split('/').map(unesc);
}

function indexIn(arr: unknown[], seg: string, forAdd: boolean): number {
  if (seg === '-' && forAdd) return arr.length;
  const byId = arr.findIndex((x) => typeof x === 'object' && x !== null && (x as { id?: unknown }).id === seg);
  if (byId >= 0) return byId;
  if (/^\d+$/.test(seg)) {
    const i = +seg;
    if (i < arr.length || (forAdd && i === arr.length)) return i;
  }
  return -1;
}

/** Converts an ID path into a concrete index path (for hashing, locks, display). */
export function toIndexPath(doc: unknown, path: string, forAdd = false): string[] {
  const segs = splitPath(path);
  const out: string[] = [];
  let node: unknown = doc;
  segs.forEach((seg, i) => {
    const last = i === segs.length - 1;
    if (Array.isArray(node)) {
      const idx = indexIn(node, seg, forAdd && last);
      if (idx < 0) throw new Error(`no element "${seg}" at /${out.join('/')}`);
      out.push(String(idx));
      node = node[idx];
    } else if (typeof node === 'object' && node !== null) {
      out.push(seg);
      node = (node as Record<string, unknown>)[seg];
      if (node === undefined && !last) throw new Error(`no key "${seg}" at /${out.slice(0, -1).join('/')}`);
    } else throw new Error(`cannot descend into ${typeof node} at /${out.join('/')}`);
  });
  return out;
}

/** Converts a concrete path to an ID path by replacing indices with element ids where present. */
export function toIdPath(doc: unknown, segs: string[]): string {
  const out: string[] = [];
  let node: unknown = doc;
  for (const seg of segs) {
    if (Array.isArray(node)) {
      const el = node[+seg] as { id?: unknown } | undefined;
      out.push(el && typeof el === 'object' && typeof el.id === 'string' ? el.id : seg);
      node = el;
    } else {
      out.push(seg);
      node = (node as Record<string, unknown> | undefined)?.[seg];
    }
  }
  return '/' + out.map(esc).join('/');
}

export function getAt(doc: unknown, path: string): unknown {
  let node: unknown = doc;
  for (const seg of toIndexPath(doc, path)) node = (node as Record<string, unknown>)[seg];
  return node;
}

function parentOf(doc: unknown, path: string, forAdd: boolean): { parent: unknown; key: string } {
  const segs = toIndexPath(doc, path, forAdd);
  if (!segs.length) throw new Error('cannot operate on the document root');
  let node: unknown = doc;
  for (const s of segs.slice(0, -1)) node = (node as Record<string, unknown>)[s];
  return { parent: node, key: segs[segs.length - 1] };
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Applies RFC 6902 ops (with ID paths) to a deep copy of doc and returns it. Throws on failure; never partial. */
export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  const out = clone(doc);
  for (const [i, op] of ops.entries()) {
    try {
      switch (op.op) {
        case 'add': {
          const { parent, key } = parentOf(out, op.path, true);
          if (Array.isArray(parent)) parent.splice(+key, 0, clone(op.value));
          else (parent as Record<string, unknown>)[key] = clone(op.value);
          break;
        }
        case 'remove': {
          const { parent, key } = parentOf(out, op.path, false);
          if (Array.isArray(parent)) parent.splice(+key, 1);
          else {
            if (!(key in (parent as object))) throw new Error('path does not exist');
            delete (parent as Record<string, unknown>)[key];
          }
          break;
        }
        case 'replace': {
          const { parent, key } = parentOf(out, op.path, false);
          if (!Array.isArray(parent) && !(key in (parent as object))) throw new Error('path does not exist (use "add")');
          (parent as Record<string, unknown>)[key] = clone(op.value);
          break;
        }
        case 'move': case 'copy': {
          if (!op.from) throw new Error('"from" required');
          const v = clone(getAt(out, op.from));
          if (op.op === 'move') {
            const { parent, key } = parentOf(out, op.from, false);
            if (Array.isArray(parent)) parent.splice(+key, 1); else delete (parent as Record<string, unknown>)[key];
          }
          const { parent, key } = parentOf(out, op.path, true);
          if (Array.isArray(parent)) parent.splice(+key, 0, v); else (parent as Record<string, unknown>)[key] = v;
          break;
        }
        case 'test': {
          if (!deepEqual(getAt(out, op.path), op.value)) throw new Error('test failed');
          break;
        }
        default: throw new Error(`unknown op "${(op as PatchOp).op}"`);
      }
    } catch (e) {
      throw new Error(`patch op #${i} (${op.op} ${op.path}): ${(e as Error).message}`);
    }
  }
  return out;
}

/** Glob match for ID paths: "*" matches one segment, "**" any number. */
export function pathMatches(glob: string, path: string): boolean {
  const g = splitPath(glob), p = splitPath(path);
  const rec = (i: number, j: number): boolean => {
    if (i === g.length) return true; // a lock on a subtree covers everything beneath it
    if (g[i] === '**') return rec(i + 1, j) || (j < p.length && rec(i, j + 1));
    if (j === p.length) return false;
    return (g[i] === '*' || g[i] === p[j]) && rec(i + 1, j + 1);
  };
  return rec(0, 0);
}

/**
 * True when writing `path` could change anything matched by `glob`: either the
 * path is inside the glob, or the path is an ancestor of something the glob matches.
 */
export function pathOverlaps(glob: string, path: string): boolean {
  if (pathMatches(glob, path)) return true;
  const g = splitPath(glob), p = splitPath(path);
  for (let i = 0; i < Math.min(g.length, p.length); i++) {
    if (g[i] === '**') return true;
    if (g[i] !== '*' && g[i] !== p[i]) return false;
  }
  return p.length < g.length;
}

/** Small structural diff (ID paths) between two documents, for history summaries. */
export function diffPaths(a: unknown, b: unknown, base = '', out: string[] = [], limit = 200): string[] {
  if (out.length >= limit) return out;
  if (deepEqual(a, b)) return out;
  const isObj = (v: unknown) => typeof v === 'object' && v !== null;
  if (Array.isArray(a) && Array.isArray(b)) {
    const ids = (arr: unknown[]) => arr.map((x, i) => (isObj(x) && typeof (x as { id?: unknown }).id === 'string' ? (x as { id: string }).id : String(i)));
    const ia = ids(a), ib = ids(b);
    for (const id of new Set([...ia, ...ib])) {
      const xa = a[ia.indexOf(id)], xb = b[ib.indexOf(id)];
      if (!ia.includes(id)) out.push(`+ ${base}/${esc(id)}`);
      else if (!ib.includes(id)) out.push(`- ${base}/${esc(id)}`);
      else diffPaths(xa, xb, `${base}/${esc(id)}`, out, limit);
    }
    return out;
  }
  if (isObj(a) && isObj(b) && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a as object), kb = Object.keys(b as object);
    for (const k of new Set([...ka, ...kb])) {
      const va = (a as Record<string, unknown>)[k], vb = (b as Record<string, unknown>)[k];
      if (!(k in (a as object))) out.push(`+ ${base}/${esc(k)}`);
      else if (!(k in (b as object))) out.push(`- ${base}/${esc(k)}`);
      else diffPaths(va, vb, `${base}/${esc(k)}`, out, limit);
    }
    return out;
  }
  out.push(`~ ${base || '/'}: ${JSON.stringify(a)?.slice(0, 60)} -> ${JSON.stringify(b)?.slice(0, 60)}`);
  return out;
}
