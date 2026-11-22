// Token resolution. Tokens follow the DTCG 2025.10 shape: groups of objects
// with `$value`. References are written "{group.sub.token}". Project tokens
// override built-in defaults by deep merge.
import DEFAULT_TOKENS from '../tokens/default.tokens.json';

export type TokenTree = Record<string, unknown>;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function deepMerge(a: TokenTree, b: TokenTree): TokenTree {
  const out: TokenTree = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = isObj(v) && isObj(out[k]) && !('$value' in v) ? deepMerge(out[k] as TokenTree, v) : v;
  }
  return out;
}

export class Tokens {
  constructor(readonly tree: TokenTree) {}

  static from(projectTokens?: TokenTree, extraBase?: TokenTree): Tokens {
    let t = DEFAULT_TOKENS as TokenTree;
    if (extraBase) t = deepMerge(t, extraBase);
    if (projectTokens) {
      const { $extends: _ignored, ...rest } = projectTokens as TokenTree & { $extends?: string };
      t = deepMerge(t, rest);
    }
    return new Tokens(t);
  }

  /** Returns the raw `$value` for a dotted path, following nested aliases. */
  get(path: string, depth = 0): unknown {
    if (depth > 16) throw new Error(`token alias loop at {${path}}`);
    let node: unknown = this.tree;
    for (const part of path.split('.')) {
      if (!isObj(node) || !(part in node)) return undefined;
      node = node[part];
    }
    const v = isObj(node) && '$value' in node ? node.$value : node;
    return this.resolve(v, depth + 1);
  }

  /** Resolves "{a.b}" references anywhere inside a value. Non-references pass through. */
  resolve(v: unknown, depth = 0): unknown {
    if (typeof v === 'string') {
      const m = /^\{([^}]+)\}$/.exec(v.trim());
      if (m) {
        const r = this.get(m[1], depth);
        if (r === undefined) throw new Error(`unknown token {${m[1]}}`);
        return r;
      }
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => this.resolve(x, depth));
    if (isObj(v) && !('$value' in v)) {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = this.resolve(x, depth);
      return o;
    }
    return v;
  }

  /** Lists every token as { path, value, type, basis }. */
  list(): { path: string; value: unknown; type?: string; basis?: string; description?: string }[] {
    const out: { path: string; value: unknown; type?: string; basis?: string; description?: string }[] = [];
    const walk = (node: TokenTree, prefix: string, inheritedType?: string) => {
      const type = (node.$type as string) ?? inheritedType;
      for (const [k, v] of Object.entries(node)) {
        if (k.startsWith('$') || !isObj(v)) continue;
        const p = prefix ? `${prefix}.${k}` : k;
        if ('$value' in v) {
          const ext = (v.$extensions as Record<string, Record<string, string>> | undefined)?.['app.animagen'];
          out.push({ path: p, value: v.$value, type: (v.$type as string) ?? type, basis: ext?.basis, description: v.$description as string | undefined });
        } else walk(v, p, type);
      }
    };
    walk(this.tree, '');
    return out;
  }
}

/** Converts a duration token value ({value, unit}) or a number of frames to frames. */
export function toFrames(v: unknown, fps: number): number {
  if (typeof v === 'number') return Math.round(v);
  if (isObj(v) && typeof v.value === 'number') {
    const ms = v.unit === 's' ? v.value * 1000 : v.value;
    return Math.max(0, Math.round((ms / 1000) * fps));
  }
  if (typeof v === 'string' && /^\d+(\.\d+)?(ms|s|f)$/.test(v)) {
    const n = parseFloat(v);
    if (v.endsWith('ms')) return Math.round((n / 1000) * fps);
    if (v.endsWith('s')) return Math.round(n * fps);
    return Math.round(n);
  }
  throw new Error(`not a duration: ${JSON.stringify(v)}`);
}
