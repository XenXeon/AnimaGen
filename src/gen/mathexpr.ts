// Safe expression evaluator for graph plots: y = f(x). No eval; a tiny
// recursive-descent parser over + - * / ^, parentheses, x, numbers, constants
// and common functions. Invalid input gives a function returning NaN.

type Fn = (x: number) => number;
const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, log: Math.log10, ln: Math.log, sqrt: Math.sqrt, abs: Math.abs,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, floor: Math.floor, ceil: Math.ceil, round: Math.round,
};

export function evalExpr(src: string): Fn {
  const s = src.replace(/\*\*/g, '^').replace(/×|·/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '').replace(/^y=/i, '').toLowerCase();
  let i = 0;
  const peek = () => s[i];
  // Grammar: expr = term (('+'|'-') term)* ; term = unary (('*'|'/'|implicit) unary)* ; unary = '-' unary | power ; power = atom ('^' unary)?
  const expr = (): Fn => {
    let f = term();
    while (peek() === '+' || peek() === '-') { const op = s[i++]; const g = term(), a = f; f = op === '+' ? (x) => a(x) + g(x) : (x) => a(x) - g(x); }
    return f;
  };
  const term = (): Fn => {
    let f = unary();
    for (;;) {
      if (peek() === '*' || peek() === '/') { const op = s[i++]; const g = unary(), a = f; f = op === '*' ? (x) => a(x) * g(x) : (x) => a(x) / g(x); continue; }
      // Implicit multiplication: 2x, 3(x+1), x(…), 2pi
      if (peek() && /[a-z(0-9.]/.test(peek()) && i > 0 && /[0-9.a-z)]/.test(s[i - 1])) { const g = unary(), a = f; f = (x) => a(x) * g(x); continue; }
      return f;
    }
  };
  const unary = (): Fn => { if (peek() === '-') { i++; const g = unary(); return (x) => -g(x); } if (peek() === '+') { i++; return unary(); } return power(); };
  const power = (): Fn => { const a = atom(); if (peek() === '^') { i++; const b = unary(); return (x) => Math.pow(a(x), b(x)); } return a; };
  const atom = (): Fn => {
    const c = peek();
    if (c === '(') { i++; const f = expr(); if (peek() === ')') i++; return f; }
    const num = /^\d*\.?\d+(e[-+]?\d+)?/.exec(s.slice(i));
    if (num) { i += num[0].length; const v = Number(num[0]); return () => v; }
    const id = /^[a-z]+/.exec(s.slice(i));
    if (id) {
      const w = id[0];
      // Longest known name at this position (e.g. "sqrtx" -> sqrt x).
      const fn = Object.keys(FUNCS).sort((p, q) => q.length - p.length).find((k) => w.startsWith(k));
      if (fn) { i += fn.length; const g = peek() === '(' ? atom() : power(); return (x) => FUNCS[fn](g(x)); }
      if (w.startsWith('pi')) { i += 2; return () => Math.PI; }
      if (w.startsWith('x')) { i += 1; return (x) => x; }
      if (w.startsWith('e')) { i += 1; return () => Math.E; }
      if (w.startsWith('t') || w.startsWith('n')) { i += 1; return (x) => x; } // t or n as the variable
    }
    throw new Error(`unexpected "${s.slice(i, i + 6)}"`);
  };
  try {
    const f = expr();
    if (i < s.length) throw new Error('trailing input');
    return (x) => { try { return f(x); } catch { return NaN; } };
  } catch { return () => NaN; }
}
