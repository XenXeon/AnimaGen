// SVG -> AnimaGen vector layers. Used for open-source icons fetched online and
// for drawings the AI brains produce, so every graphic stays real vector paths
// (smooth zooms, morphable, identical in preview and export).
import type { Layer } from '../schema/types.js';

type M = [number, number, number, number, number, number]; // a b c d e f
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function parseTransform(t: string | undefined): M {
  let m: M = I;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = (args.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    let n: M = I;
    switch (fn) {
      case 'matrix': n = [a[0], a[1], a[2], a[3], a[4], a[5]]; break;
      case 'translate': n = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]; break;
      case 'scale': n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]; break;
      case 'rotate': {
        const r = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        n = [c, s, -s, c, 0, 0];
        if (a.length >= 3) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
        break;
      }
      case 'skewX': n = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0]; break;
      case 'skewY': n = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0]; break;
    }
    m = mul(m, n);
  }
  return m;
}

// ---- path data: full parser (arcs included) to absolute M/L/C/Z -------------------
type Seg = { t: 'M' | 'L' | 'C' | 'Z'; p: number[] };

function tokenize(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  const re = /([a-zA-Z])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) out.push(m[1] ?? Number(m[2]));
  return out;
}

function arcToCubics(x1: number, y1: number, rx: number, ry: number, phi: number, fa: number, fs: number, x2: number, y2: number): number[][] {
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]];
  const rad = (phi * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const sign = fa === fs ? -1 : 1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, num / (rx * rx * y1p * y1p + ry * ry * x1p * x1p)));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  let t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n, k = (4 / 3) * Math.tan(step / 4);
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a1 = t1, a2 = t1 + step;
    const p = (a: number) => [cx + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin, cy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos];
    const d = (a: number) => [-rx * Math.sin(a) * cos - ry * Math.cos(a) * sin, -rx * Math.sin(a) * sin + ry * Math.cos(a) * cos];
    const [p1x, p1y] = p(a1), [p2x, p2y] = p(a2), [d1x, d1y] = d(a1), [d2x, d2y] = d(a2);
    out.push([p1x + k * d1x, p1y + k * d1y, p2x - k * d2x, p2y - k * d2y, p2x, p2y]);
    t1 = a2;
  }
  return out;
}

export function parsePathFull(d: string): Seg[] {
  const tk = tokenize(d);
  const out: Seg[] = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = '';
  const n = () => { const v = tk[i++]; return typeof v === 'number' ? v : NaN; };
  // Arc flags may be packed ("a1 1 0 01-1"): split a number token into single digits when needed.
  const flag = () => {
    const v = tk[i];
    if (typeof v === 'number' && (v === 0 || v === 1)) { i++; return v; }
    if (typeof v === 'number') { const s = String(v); tk.splice(i, 1, Number(s[0]), Number(s.slice(1))); return flag(); }
    return 0;
  };
  const q = (cx: number, cy: number, ex: number, ey: number) => out.push({ t: 'C', p: [x + (2 / 3) * (cx - x), y + (2 / 3) * (cy - y), ex + (2 / 3) * (cx - ex), ey + (2 / 3) * (cy - ey), ex, ey] });
  while (i < tk.length) {
    if (typeof tk[i] === 'string') cmd = tk[i++] as string;
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (C) {
      case 'M': x = ox + n(); y = oy + n(); sx = x; sy = y; out.push({ t: 'M', p: [x, y] }); cmd = rel ? 'l' : 'L'; break;
      case 'L': x = ox + n(); y = oy + n(); out.push({ t: 'L', p: [x, y] }); break;
      case 'H': x = ox + n(); out.push({ t: 'L', p: [x, y] }); break;
      case 'V': y = oy + n(); out.push({ t: 'L', p: [x, y] }); break;
      case 'C': { const a = ox + n(), b = oy + n(), c = ox + n(), e = oy + n(); x = ox + n(); y = oy + n(); out.push({ t: 'C', p: [a, b, c, e, x, y] }); lcx = c; lcy = e; break; }
      case 'S': { const a = prev === 'C' || prev === 'S' ? 2 * x - lcx : x, b = prev === 'C' || prev === 'S' ? 2 * y - lcy : y; const c = ox + n(), e = oy + n(); x = ox + n(); y = oy + n(); out.push({ t: 'C', p: [a, b, c, e, x, y] }); lcx = c; lcy = e; break; }
      case 'Q': { const a = ox + n(), b = oy + n(), ex = ox + n(), ey = oy + n(); q(a, b, ex, ey); x = ex; y = ey; lqx = a; lqy = b; break; }
      case 'T': { const a = prev === 'Q' || prev === 'T' ? 2 * x - lqx : x, b = prev === 'Q' || prev === 'T' ? 2 * y - lqy : y; const ex = ox + n(), ey = oy + n(); q(a, b, ex, ey); x = ex; y = ey; lqx = a; lqy = b; break; }
      case 'A': {
        const rx = n(), ry = n(), phi = n(), fa = flag(), fs = flag(), ex = ox + n(), ey = oy + n();
        for (const c of arcToCubics(x, y, rx, ry, phi, fa, fs, ex, ey)) out.push({ t: 'C', p: c });
        x = ex; y = ey; break;
      }
      case 'Z': out.push({ t: 'Z', p: [] }); x = sx; y = sy; break;
      default: i++;
    }
    if (out.length && out[out.length - 1].p.some((v) => Number.isNaN(v))) { out.pop(); break; }
    prev = C;
  }
  return out;
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);
function segsToD(segs: Seg[], m: M): string {
  return segs.map((s) => {
    if (s.t === 'Z') return 'Z';
    const pts: string[] = [];
    for (let k = 0; k < s.p.length; k += 2) { const [a, b] = ap(m, s.p[k], s.p[k + 1]); pts.push(`${fmt(a)},${fmt(b)}`); }
    return s.t + pts.join(' ');
  }).join(' ');
}
function bounds(segs: Seg[], m: M, b: number[]) {
  for (const s of segs) for (let k = 0; k < s.p.length; k += 2) {
    const [x, y] = ap(m, s.p[k], s.p[k + 1]);
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
  }
}

// ---- minimal XML ----------------------------------------------------------------------
interface El { tag: string; attrs: Record<string, string>; kids: El[] }
function parseXml(src: string): El {
  const root: El = { tag: 'root', attrs: {}, kids: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1]) { while (stack.length > 1 && stack.pop()!.tag !== m[1]); continue; }
    if (!m[2]) continue;
    const attrs: Record<string, string> = {};
    for (const [, k, v1, v2] of (m[3] ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[k] = v1 ?? v2;
    if (attrs.style) for (const kv of attrs.style.split(';')) { const [k, v] = kv.split(':').map((s) => s?.trim()); if (k && v) attrs[k] = v; }
    const el: El = { tag: m[2].replace(/^svg:/, ''), attrs, kids: [] };
    stack[stack.length - 1].kids.push(el);
    if (!m[4]) stack.push(el);
  }
  return root;
}

function shapeToSegs(el: El): Seg[] | null {
  const a = el.attrs, f = (k: string, d = 0) => (a[k] !== undefined ? parseFloat(a[k]) : d);
  switch (el.tag) {
    case 'path': return a.d ? parsePathFull(a.d) : null;
    case 'circle': case 'ellipse': {
      const cx = f('cx'), cy = f('cy'), rx = el.tag === 'circle' ? f('r') : f('rx'), ry = el.tag === 'circle' ? f('r') : f('ry');
      if (!rx || !ry) return null;
      return parsePathFull(`M${cx - rx},${cy} A${rx},${ry} 0 1 0 ${cx + rx},${cy} A${rx},${ry} 0 1 0 ${cx - rx},${cy} Z`);
    }
    case 'rect': {
      const x = f('x'), y = f('y'), w = f('width'), h = f('height');
      if (!w || !h) return null;
      let rx = Math.min(f('rx', f('ry')), w / 2), ry = Math.min(f('ry', rx), h / 2);
      if (!rx) return parsePathFull(`M${x},${y}H${x + w}V${y + h}H${x}Z`);
      rx = rx || ry; ry = ry || rx;
      return parsePathFull(`M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`);
    }
    case 'polygon': case 'polyline': {
      const nums = (a.points ?? '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
      if (nums.length < 4) return null;
      let d = `M${nums[0]},${nums[1]}`;
      for (let k = 2; k + 1 < nums.length; k += 2) d += `L${nums[k]},${nums[k + 1]}`;
      return parsePathFull(el.tag === 'polygon' ? d + 'Z' : d);
    }
    case 'line': return parsePathFull(`M${f('x1')},${f('y1')}L${f('x2')},${f('y2')}`);
  }
  return null;
}

export interface SvgOptions {
  /** Fit into a size x size box centred on 0,0. */
  size?: number;
  /** Replaces currentColor and monochrome (black) fills, e.g. "{color.accent}". */
  color?: string;
  /** Layer id prefix (ids must be unique across a project). */
  idPrefix: string;
  /** Cap on output paths (complex art gets merged by fill). */
  maxPaths?: number;
}

/** Converts an SVG document to one group layer of vector paths, fitted to opts.size and centred. */
export function svgToLayer(svg: string, o: SvgOptions): Layer | null {
  const doc = parseXml(svg);
  const svgEl = findTag(doc, 'svg');
  if (!svgEl) return null;
  // Gradients: use a representative stop colour (flat style).
  const grads = new Map<string, string>();
  walk(svgEl, (el) => {
    if ((el.tag === 'linearGradient' || el.tag === 'radialGradient') && el.attrs.id) {
      const stops = el.kids.filter((k) => k.tag === 'stop');
      const s = stops[Math.floor(stops.length / 2)] ?? stops[0];
      if (s) grads.set(el.attrs.id, s.attrs['stop-color'] ?? '#888888');
    }
  });
  const items: { d: string; segs: Seg[]; m: M; fill: string | null; stroke: string | null; sw: number; op: number; rule?: string }[] = [];
  const resolveColor = (c: string | undefined, inherited: string | null): string | null => {
    if (c === undefined) return inherited;
    if (c === 'none' || c === 'transparent') return null;
    const g = /url\(#([^)]+)\)/.exec(c);
    if (g) return grads.get(g[1]) ?? inherited ?? '#888888';
    if (c === 'currentColor') return o.color ?? '#ffffff';
    return c;
  };
  const visit = (el: El, m: M, fill: string | null, stroke: string | null, sw: number, op: number) => {
    if (['defs', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'style', 'title', 'desc', 'metadata', 'symbol', 'pattern', 'filter'].includes(el.tag)) return;
    if (el.attrs.display === 'none' || el.attrs.visibility === 'hidden') return;
    const mm = mul(m, parseTransform(el.attrs.transform));
    const f = resolveColor(el.attrs.fill, fill);
    const s = resolveColor(el.attrs.stroke, stroke);
    const w = el.attrs['stroke-width'] !== undefined ? parseFloat(el.attrs['stroke-width']) : sw;
    const opa = op * (el.attrs.opacity !== undefined ? parseFloat(el.attrs.opacity) : 1);
    if (el.tag === 'g' || el.tag === 'svg' || el.tag === 'a') { for (const k of el.kids) visit(k, mm, f, s, w, opa); return; }
    const segs = shapeToSegs(el);
    if (!segs?.length) return;
    const fo = el.attrs['fill-opacity'] !== undefined ? parseFloat(el.attrs['fill-opacity']) : 1;
    items.push({ d: '', segs, m: mm, fill: f, stroke: s, sw: w, op: opa * fo, rule: el.attrs['fill-rule'] ?? el.attrs['clip-rule'] });
  };
  const rootM = (() => {
    const vb = svgEl.attrs.viewBox?.split(/[\s,]+/).map(Number);
    return vb && vb.length === 4 ? ([1, 0, 0, 1, -vb[0], -vb[1]] as M) : I;
  })();
  // SVG default fill is black; icon sets that rely on it are monochrome -> recolour.
  for (const k of svgEl.kids) visit(k, rootM, svgEl.attrs.fill === 'none' ? null : resolveColor(svgEl.attrs.fill, '#000000'), resolveColor(svgEl.attrs.stroke, null), svgEl.attrs['stroke-width'] ? parseFloat(svgEl.attrs['stroke-width']) : 1, 1);
  const drawn = items.filter((it) => it.fill || (it.stroke && it.sw > 0));
  if (!drawn.length) return null;
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const it of drawn) bounds(it.segs, it.m, b);
  const bw = b[2] - b[0], bh = b[3] - b[1];
  if (!(bw > 0 && bh > 0)) return null;
  const size = o.size ?? 200;
  const k = size / Math.max(bw, bh);
  const norm: M = [k, 0, 0, k, -(b[0] + bw / 2) * k, -(b[1] + bh / 2) * k];
  const mono = new Set(drawn.map((it) => (it.fill ?? it.stroke ?? '').toLowerCase())).size <= 1;
  const recolor = (c: string | null) => {
    if (!c) return c;
    if (o.color && (mono || /^(#000|#000000|black)$/i.test(c))) return o.color;
    return c;
  };
  let children: Layer[] = drawn.map((it, i) => {
    const m = mul(norm, it.m);
    const det = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const props: Record<string, string | number> = { d: segsToD(it.segs, m) };
    const fill = recolor(it.fill);
    props.fill = fill ?? 'none';
    if (it.stroke && it.sw > 0) { props.stroke = recolor(it.stroke)!; props.strokeWidth = +(it.sw * det).toFixed(2); }
    if (it.op < 1) props.opacity = +it.op.toFixed(3);
    if (it.rule === 'evenodd') props.fillRule = 'evenodd';
    return { id: `${o.idPrefix}_p${i}`, type: 'path', props } as Layer;
  });
  // Very detailed art: merge same-styled paths to keep scenes light.
  const max = o.maxPaths ?? 60;
  if (children.length > max) {
    const byStyle = new Map<string, Layer>();
    for (const c of children) {
      const key = `${c.props.fill}|${c.props.stroke ?? ''}|${c.props.strokeWidth ?? ''}|${c.props.opacity ?? 1}|${c.props.fillRule ?? ''}`;
      const ex = byStyle.get(key);
      if (ex) ex.props.d = `${ex.props.d} ${c.props.d}`; else byStyle.set(key, { ...c, props: { ...c.props } });
    }
    children = [...byStyle.values()].map((c, i) => ({ ...c, id: `${o.idPrefix}_p${i}` }));
  }
  return { id: o.idPrefix, type: 'group', props: {}, children };
}

function findTag(el: El, tag: string): El | null {
  if (el.tag === tag) return el;
  for (const k of el.kids) { const f = findTag(k, tag); if (f) return f; }
  return null;
}
function walk(el: El, fn: (e: El) => void) { fn(el); el.kids.forEach((k) => walk(k, fn)); }
