// Lightweight syntax highlighting for code-snippet diagrams (Python, JS/TS,
// C-like, shell, SQL, HTML/CSS basics). Tokens carry palette colours.

export interface CodeToken { text: string; kind: 'keyword' | 'string' | 'comment' | 'number' | 'func' | 'type' | 'op' | 'plain'; color: string }

const KW: Record<string, string[]> = {
  python: ['def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'import', 'from', 'as', 'class', 'try', 'except', 'finally', 'with', 'lambda', 'yield', 'pass', 'break', 'continue', 'None', 'True', 'False', 'is', 'global', 'async', 'await', 'raise'],
  js: ['function', 'return', 'if', 'else', 'for', 'while', 'const', 'let', 'var', 'new', 'class', 'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'null', 'undefined', 'true', 'false', 'of', 'in', 'typeof', 'this', 'switch', 'case', 'break', 'continue', 'interface', 'type', 'extends'],
  c: ['int', 'float', 'double', 'char', 'void', 'return', 'if', 'else', 'for', 'while', 'struct', 'include', 'define', 'const', 'static', 'unsigned', 'long', 'bool', 'true', 'false', 'class', 'public', 'private', 'new', 'using', 'namespace', 'string', 'auto', 'fn', 'let', 'mut', 'pub', 'impl', 'match', 'func', 'package', 'var'],
  sql: ['select', 'from', 'where', 'join', 'on', 'group', 'by', 'order', 'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'table', 'and', 'or', 'not', 'as', 'limit', 'count', 'sum', 'avg', 'inner', 'left', 'right'],
  sh: ['if', 'then', 'else', 'fi', 'for', 'do', 'done', 'echo', 'export', 'cd', 'sudo', 'npm', 'pip', 'git', 'run', 'install'],
};
const C = { keyword: '{color.accent4}', string: '{color.accent5}', comment: '{color.muted}', number: '{color.accent2}', func: '{color.accent3}', type: '{color.accent2}', op: '{color.accent}', plain: '{color.fg}' };

function family(lang: string): keyof typeof KW {
  const l = lang.toLowerCase();
  if (/py/.test(l)) return 'python';
  if (/sql/.test(l)) return 'sql';
  if (/sh|bash|shell|cmd|powershell|terminal/.test(l)) return 'sh';
  if (/^(c|cpp|c\+\+|java|c#|cs|rust|go|kotlin|swift)$/.test(l)) return 'c';
  return 'js';
}

export function tokenizeCode(line: string, lang: string): CodeToken[] {
  const fam = family(lang);
  const kws = new Set(KW[fam].concat(fam === 'sql' ? KW.sql.map((k) => k.toUpperCase()) : []));
  const commentRe = fam === 'python' || fam === 'sh' ? /^#.*/ : fam === 'sql' ? /^--.*/ : /^\/\/.*/;
  const out: CodeToken[] = [];
  let i = 0;
  const push = (text: string, kind: CodeToken['kind']) => out.push({ text, kind, color: C[kind] });
  while (i < line.length) {
    const rest = line.slice(i);
    let m: RegExpExecArray | null;
    if ((m = commentRe.exec(rest))) { push(m[0], 'comment'); break; }
    if ((m = /^\s+/.exec(rest))) { push(m[0], 'plain'); i += m[0].length; continue; }
    if ((m = /^(f?"(?:[^"\\]|\\.)*"?|f?'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)/.exec(rest))) { push(m[0], 'string'); i += m[0].length; continue; }
    if ((m = /^\d[\d_.]*(e[-+]?\d+)?/i.exec(rest))) { push(m[0], 'number'); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_$][\w$]*/.exec(rest))) {
      const w = m[0];
      const next = line.slice(i + w.length).trimStart()[0];
      push(w, kws.has(w) ? 'keyword' : next === '(' ? 'func' : /^[A-Z][a-z]/.test(w) ? 'type' : 'plain');
      i += w.length;
      continue;
    }
    if ((m = /^(==|!=|<=|>=|=>|->|\+=|-=|\*=|\/=|&&|\|\||[-+*/%=<>!&|^~?:])/.exec(rest))) { push(m[0], 'op'); i += m[0].length; continue; }
    push(rest[0], 'plain'); i++;
  }
  return out;
}
