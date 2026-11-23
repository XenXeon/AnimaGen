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
  xi: 'ξ', eta: 'η', zeta: 'ζ', kappa: 'κ', nu: 'ν', chi: 'χ', psi: 'ψ', Psi: 'Ψ', Xi: 'Ξ', varphi: 'φ', varepsilon: 'ε', vartheta: 'θ', ell: 'ℓ',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', leftrightarrow: '↔', mapsto: '↦', gets: '←',
  '|': '‖', mid: '|', forall: '∀', exists: '∃', cap: '∩', cup: '∪', subset: '⊂', subseteq: '⊆', notin: '∉', langle: '⟨', rangle: '⟩',
  prod: '∏', sim: '∼', equiv: '≡', ll: '≪', gg: '≫', circ: '∘', star: '⋆', '{': '{', '}': '}',
};
/** Function names drawn upright, as TeX does. */
const FUNCS = new Set(['min', 'max', 'argmin', 'argmax', 'log', 'ln', 'exp', 'sin', 'cos', 'tan', 'sign', 'lim', 'det', 'dim', 'sup', 'inf', 'arg', 'Pr', 'tanh', 'sigmoid', 'softmax']);
const BB: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', E: '𝔼', P: 'ℙ' };
const ACCENT: Record<string, string> = { vec: '⃗', hat: '̂', bar: '̄', tilde: '̃', dot: '̇' };
const OPS = new Set(['+', '-', '=', '<', '>', '·', '×', '÷', '±', '≈', '≠', '≤', '≥', '→', '←', '∝', '∈', '⇒', '⇐', '⇔', '↔', '↦', '∼', '≡', '⊂', '⊆', '∉']);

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
      // Text keeps its spaces: read it raw up to the matching brace.
      if (name === 'text' || name === 'textrm' || name === 'mbox' || name === 'operatorname') {
        if (src[i] !== '{') return { t: 'atom', s: '', italic: false };
        let depth = 0, j = i;
        for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; }
        const raw = src.slice(i + 1, j);
        i = j + 1;
        return { t: 'atom', s: name === 'operatorname' ? raw : ` ${raw.trim()} `, italic: false };
      }
      if (name === 'mathrm' || name === 'mathbf' || name === 'boldsymbol') { const g = group(); return { t: 'atom', s: flat(g), italic: false }; }
      if (name === 'mathbb') { const g = flat(group()); return { t: 'atom', s: g.split('').map((ch) => BB[ch] ?? ch).join(''), italic: false }; }
      // Accents: the base letter with a combining mark (vec w → w⃗, hat y → ŷ, bar x → x̄).
      if (ACCENT[name]) { const g = flat(group()); return { t: 'atom', s: g + ACCENT[name], italic: /^[a-z]$/i.test(g) }; }
      if (FUNCS.has(name)) return { t: 'atom', s: name, italic: false };
      if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === ',' || name === ';' || name === ':' || name === '!' || name === ' ' || name === 'quad' || name === 'qquad') return { t: 'atom', s: name === 'qquad' ? '    ' : name === 'quad' ? '  ' : name === '!' || name === 'left' || name === 'right' ? '' : ' ', italic: false };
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
  return lay(parse(wordsAsText(src.replace(/\\\\/g, '\\'))), size);
}

/**
 * Plain words inside an equation ("f(x) > 0 \Rightarrow class +1") would lose their spaces and be
 * set in italics like a product of variables. Runs of 3+ letters that aren't commands or known
 * functions become upright text with their spaces.
 */
/**
 * TeX in a plain label ("\alpha_i: weight", "\|w\|", "x_i \cdot x") as readable Unicode text:
 * Greek letters and symbols, single-character sub/superscripts, no backslashes or braces.
 */
export function texToPlain(s: string): string {
  if (!/[\\_^]/.test(s)) return s;
  const SUB: Record<string, string> = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', k: 'ₖ', '+': '₊', '-': '₋' };
  const SUP: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', n: 'ⁿ', i: 'ⁱ', T: 'ᵀ', '+': '⁺', '-': '⁻' };
  return s
    .replace(/\\(text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, '$2')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2')
    .replace(/\\([A-Za-z]+|\|)/g, (all, name: string) => SYM[name] ?? (FUNCS.has(name) ? name : name === 'quad' || name === 'qquad' ? ' ' : ''))
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/_\{?([0-9a-z+-])\}?/gi, (all, c: string) => SUB[c] ?? all.replace(/[_{}]/g, ''))
    .replace(/\^\{?([0-9a-zT+-])\}?/g, (all, c: string) => SUP[c] ?? all.replace(/[\^{}]/g, ''))
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wordsAsText(src: string): string {
  // Leave text that is already wrapped (\text{…}, \mathrm{…}, …) alone.
  const parts = src.split(/(\\(?:text|textrm|mbox|operatorname|mathrm|mathbf|mathbb|boldsymbol)\{[^}]*\})/);
  return parts.map((p, i) => (i % 2 ? p : plainWords(p))).join('');
}
function plainWords(src: string): string {
  return src.replace(/(^|[^\\A-Za-z_^])([A-Za-z]{3,}(?: +[A-Za-z]{2,})*)(?![A-Za-z(])/g, (all, pre: string, words: string) => (FUNCS.has(words) ? all : `${pre}\\text{${words}}`));
}

function shift(items: TexItem[], dx: number, dy: number): TexItem[] {
  return items.map((it) => it.kind === 'path'
    ? { ...it, d: it.d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, b) => `${(Number(a) + dx).toFixed(1)},${(Number(b) + dy).toFixed(1)}`) }
    : { ...it, x: it.x + dx, y: it.y + dy });
}
