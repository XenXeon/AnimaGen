// A small TeX-like math layout: variables in italic, superscripts/subscripts,
// \frac, \sqrt, Greek letters and common operators. Output is positioned text
// runs, rules (fraction bars) and paths (radicals) relative to a baseline-centre
// line at y = 0, ready to become vector layers.

export type TexItem =
  | { kind: 'text'; text: string; x: number; y: number; w: number; size: number; italic?: boolean; color?: string; font?: string }
  | { kind: 'rule'; x: number; y: number; w: number; h: number }
  | { kind: 'path'; d: string; size: number };
export interface TexBox { w: number; up: number; down: number; items: TexItem[] }
type Measure = (text: string, size: number, o?: { weight?: number; italic?: boolean; font?: string }) => number;

const SYM: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω',
  Delta: 'Δ', Gamma: 'Γ', Theta: 'Θ', Lambda: 'Λ', Sigma: 'Σ', Pi: 'Π', Phi: 'Φ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', pm: '±', approx: '≈', neq: '≠', leq: '≤', geq: '≥', le: '≤', ge: '≥', infty: '∞', to: '→', rightarrow: '→', leftarrow: '←',
  sum: '∑', int: '∫', partial: '∂', nabla: '∇', degree: '°', propto: '∝', in: '∈', sqrt: '√', ldots: '…', cdots: '⋯',
};
const OPS = new Set(['+', '-', '=', '<', '>', '·', '×', '÷', '±', '≈', '≠', '≤', '≥', '→', '←', '∝', '∈']);

type Node = { t: 'atom'; s: string; italic: boolean } | { t: 'row'; c: Node[] } | { t: 'sup'; base: Node; sup?: Node; sub?: Node } | { t: 'frac'; n: Node; d: Node } | { t: 'sqrt'; c: Node } | { t: 'op'; s: string };

function parse(src: string): Node {
  let i = 0;
  const group = (): Node => {
    if (src[i] === '{') { i++; const r = row('}'); i++; return r; }
    return single();
  };
  const single = (): Node => {
    const c = src[i];
    if (c === '\\') {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i))!;
      i += m[0].length;
      const name = m[1];
      if (name === 'frac') { const n = group(); const d = group(); return { t: 'frac', n, d }; }
      if (name === 'sqrt') return { t: 'sqrt', c: group() };
      if (name === 'text' || name === 'mathrm' || name === 'mathbf') { const g = group(); return { t: 'atom', s: flat(g), italic: false }; }
      if (name === 'left' || name === 'right' || name === ',' || name === ';' || name === ' ' || name === 'quad') return { t: 'atom', s: name === 'quad' ? '  ' : ' ', italic: false };
      const s = SYM[name] ?? name;
      return OPS.has(s) ? { t: 'op', s } : { t: 'atom', s, italic: /^[a-z]$/i.test(s) === false && /[α-ω]/.test(s) };
    }
    i++;
    if (OPS.has(c) || c === '*') return { t: 'op', s: c === '*' ? '·' : c === '-' ? '−' : c };
    if (/[0-9.]/.test(c)) { let s = c; while (i < src.length && /[0-9.,]/.test(src[i])) s += src[i++]; return { t: 'atom', s, italic: false }; }
    return { t: 'atom', s: c, italic: /[a-zA-Z]/.test(c) };
  };
  const row = (end?: string): Node => {
    const c: Node[] = [];
    while (i < src.length && src[i] !== end) {
      if (src[i] === ' ') { i++; continue; }
      if (src[i] === '^' || src[i] === '_') {
        const k = src[i++]; const arg = group();
        const prev = c.pop() ?? { t: 'atom', s: '', italic: false };
        const base = prev.t === 'sup' ? prev : { t: 'sup' as const, base: prev };
        if (k === '^') base.sup = arg; else base.sub = arg;
        c.push(base);
        continue;
      }
      c.push(single());
    }
    return { t: 'row', c };
  };
  return row();
}
function flat(n: Node): string { return n.t === 'atom' || n.t === 'op' ? n.s : n.t === 'row' ? n.c.map(flat).join('') : ''; }

export function layoutTex(src: string, size: number, measure: Measure): TexBox {
  const lay = (n: Node, sz: number): TexBox => {
    switch (n.t) {
      case 'atom': {
        if (!n.s) return { w: 0, up: sz * 0.5, down: sz * 0.2, items: [] };
        const w = measure(n.s, sz, { italic: n.italic, weight: n.italic ? 500 : 600 });
        return { w, up: sz * 0.55, down: sz * 0.25, items: [{ kind: 'text', text: n.s, x: 0, y: 0, w, size: sz, italic: n.italic }] };
      }
      case 'op': {
        const pad = sz * 0.22, w = measure(n.s, sz, { weight: 500 });
        return { w: w + pad * 2, up: sz * 0.5, down: sz * 0.2, items: [{ kind: 'text', text: n.s, x: pad, y: 0, w, size: sz, color: '{color.muted}' }] };
      }
      case 'row': {
        let x = 0, up = sz * 0.5, down = sz * 0.2;
        const items: TexItem[] = [];
        for (const c of n.c) { const b = lay(c, sz); items.push(...shift(b.items, x, 0)); x += b.w; up = Math.max(up, b.up); down = Math.max(down, b.down); }
        return { w: x, up, down, items };
      }
      case 'sup': {
        const base = lay(n.base, sz);
        const items = [...base.items];
        let w = base.w, up = base.up, down = base.down;
        const ss = sz * 0.62;
        let extra = 0;
        if (n.sup) { const s = lay(n.sup, ss); const dy = -sz * 0.3; items.push(...shift(s.items, base.w + sz * 0.01, dy)); extra = Math.max(extra, s.w); up = Math.max(up, -dy + s.up); }
        if (n.sub) { const s = lay(n.sub, ss); const dy = sz * 0.28; items.push(...shift(s.items, base.w + sz * 0.04, dy)); extra = Math.max(extra, s.w); down = Math.max(down, dy + s.down); }
        w += extra + sz * 0.06;
        return { w, up, down, items };
      }
      case 'frac': {
        const fs = sz * 0.8;
        const a = lay(n.n, fs), b = lay(n.d, fs);
        const w = Math.max(a.w, b.w) + sz * 0.3;
        const gap = sz * 0.14, bar = Math.max(2, sz * 0.05);
        const ay = -gap - a.down - bar, by = gap + b.up + bar;
        const items = [...shift(a.items, (w - a.w) / 2, ay), ...shift(b.items, (w - b.w) / 2, by), { kind: 'rule' as const, x: sz * 0.05, y: -sz * 0.02, w: w - sz * 0.1, h: bar }];
        return { w: w + sz * 0.1, up: -ay + a.up, down: by + b.down, items };
      }
      case 'sqrt': {
        const c = lay(n.c, sz);
        const hookW = sz * 0.55, top = -c.up - sz * 0.12, bottom = c.down;
        const d = `M0,${(top + bottom) * 0.35 + sz * 0.05} L${hookW * 0.3},${(top + bottom) * 0.3} L${hookW * 0.6},${bottom} L${hookW},${top} L${hookW + c.w + sz * 0.1},${top}`;
        return { w: hookW + c.w + sz * 0.18, up: -top + sz * 0.05, down: bottom, items: [{ kind: 'path', d, size: sz }, ...shift(c.items, hookW + sz * 0.05, 0)] };
      }
    }
  };
  return lay(parse(src.replace(/\\\\/g, '\\')), size);
}

function shift(items: TexItem[], dx: number, dy: number): TexItem[] {
  return items.map((it) => it.kind === 'path'
    ? { ...it, d: it.d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, b) => `${(Number(a) + dx).toFixed(1)},${(Number(b) + dy).toFixed(1)}`) }
    : { ...it, x: it.x + dx, y: it.y + dy });
}
