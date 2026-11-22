// Shape and text morphing. Outlines (SVG path data or font glyph outlines) are
// flattened into closed rings, resampled to equal point counts by arc length,
// winding-normalised and rotation-aligned to minimise travel, then matched
// ring-to-ring (largest with largest, nearest centroid); unmatched rings grow
// from / shrink to a point. Per frame a morph is just a lerp of cached points.

export interface Cmd { type: 'M' | 'L' | 'C' | 'Q' | 'Z'; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }
type Pt = [number, number];
type Ring = Pt[];

/** Parses SVG path data into absolute M/L/C/Q/Z commands (H, V, S, T, A handled; A approximated by a line). */
export function parsePath(d: string): Cmd[] {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const out: Cmd[] = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = '';
  const num = () => parseFloat(toks[i++]);
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (C) {
      case 'M': x = ox + num(); y = oy + num(); sx = x; sy = y; out.push({ type: 'M', x, y }); cmd = rel ? 'l' : 'L'; break;
      case 'L': x = ox + num(); y = oy + num(); out.push({ type: 'L', x, y }); break;
      case 'H': x = ox + num(); out.push({ type: 'L', x, y }); break;
      case 'V': y = oy + num(); out.push({ type: 'L', x, y }); break;
      case 'C': { const x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num(); x = ox + num(); y = oy + num(); out.push({ type: 'C', x1, y1, x2, y2, x, y }); lcx = x2; lcy = y2; break; }
      case 'S': { const x1 = prev === 'C' || prev === 'S' ? 2 * x - lcx : x, y1 = prev === 'C' || prev === 'S' ? 2 * y - lcy : y; const x2 = ox + num(), y2 = oy + num(); x = ox + num(); y = oy + num(); out.push({ type: 'C', x1, y1, x2, y2, x, y }); lcx = x2; lcy = y2; break; }
      case 'Q': { const x1 = ox + num(), y1 = oy + num(); x = ox + num(); y = oy + num(); out.push({ type: 'Q', x1, y1, x, y }); lqx = x1; lqy = y1; break; }
      case 'T': { const x1 = prev === 'Q' || prev === 'T' ? 2 * x - lqx : x, y1 = prev === 'Q' || prev === 'T' ? 2 * y - lqy : y; x = ox + num(); y = oy + num(); out.push({ type: 'Q', x1, y1, x, y }); lqx = x1; lqy = y1; break; }
      case 'A': { i += 5; x = ox + num(); y = oy + num(); out.push({ type: 'L', x, y }); break; }
      case 'Z': out.push({ type: 'Z' }); x = sx; y = sy; break;
      default: i++;
    }
    prev = C;
  }
  return out;
}

/** One open polyline through a path's commands (subpaths joined), for motion along a path. */
export function polyline(cmds: Cmd[], step = 4): Pt[] {
  const out: Pt[] = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  for (const c of cmds) {
    if (c.type === 'M') { x = sx = c.x!; y = sy = c.y!; out.push([x, y]); continue; }
    if (c.type === 'Z') { out.push([sx, sy]); x = sx; y = sy; continue; }
    if (c.type === 'L') { x = c.x!; y = c.y!; out.push([x, y]); continue; }
    const n = Math.max(4, Math.ceil((Math.hypot(c.x! - x, c.y! - y) + Math.hypot(c.x1! - x, c.y1! - y)) / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      out.push(c.type === 'C'
        ? [u * u * u * x + 3 * u * u * t * c.x1! + 3 * u * t * t * c.x2! + t * t * t * c.x!, u * u * u * y + 3 * u * u * t * c.y1! + 3 * u * t * t * c.y2! + t * t * t * c.y!]
        : [u * u * x + 2 * u * t * c.x1! + t * t * c.x!, u * u * y + 2 * u * t * c.y1! + t * t * c.y!]);
    }
    x = c.x!; y = c.y!;
  }
  return out;
}

/** Point (and heading in degrees) at fraction u of a polyline's length. */
export function pointAt(pts: Pt[], u: number): [number, number, number] {
  if (pts.length < 2) return [pts[0]?.[0] ?? 0, pts[0]?.[1] ?? 0, 0];
  let total = 0;
  const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
  let target = ((u % 1) + 1) % 1 * total;
  if (u >= 1 && u % 1 === 0) target = total;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? Math.min(1, target / seg[i]) : 0;
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      return [ax + (bx - ax) * k, ay + (by - ay) * k, (Math.atan2(by - ay, bx - ax) * 180) / Math.PI];
    }
    target -= seg[i];
  }
  return [pts[pts.length - 1][0], pts[pts.length - 1][1], 0];
}

/** Flattens commands into closed polylines (rings). */
export function flatten(cmds: Cmd[], tol = 0.5): Ring[] {
  const rings: Ring[] = [];
  let cur: Ring = [];
  let x = 0, y = 0;
  const close = () => { if (cur.length >= 3) rings.push(cur); cur = []; };
  for (const c of cmds) {
    if (c.type === 'M') { close(); x = c.x!; y = c.y!; cur.push([x, y]); }
    else if (c.type === 'L') { x = c.x!; y = c.y!; cur.push([x, y]); }
    else if (c.type === 'C' || c.type === 'Q') {
      const len = Math.hypot(c.x! - x, c.y! - y) + Math.hypot((c.x1 ?? x) - x, (c.y1 ?? y) - y) + Math.hypot(c.x! - (c.x2 ?? c.x1!), c.y! - (c.y2 ?? c.y1!));
      const n = Math.max(2, Math.min(64, Math.ceil(Math.sqrt(len / tol))));
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t;
        if (c.type === 'C') cur.push([u * u * u * x + 3 * u * u * t * c.x1! + 3 * u * t * t * c.x2! + t * t * t * c.x!, u * u * u * y + 3 * u * u * t * c.y1! + 3 * u * t * t * c.y2! + t * t * t * c.y!]);
        else cur.push([u * u * x + 2 * u * t * c.x1! + t * t * c.x!, u * u * y + 2 * u * t * c.y1! + t * t * c.y!]);
      }
      x = c.x!; y = c.y!;
    } else if (c.type === 'Z') close();
  }
  close();
  return rings;
}

const area = (r: Ring) => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
const centroid = (r: Ring): Pt => { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; };
const perimeter = (r: Ring) => { let s = 0; for (let i = 0; i < r.length; i++) s += Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]); return s; };

function resample(r: Ring, n: number): Ring {
  const per = perimeter(r);
  if (per === 0) return Array.from({ length: n }, () => [...r[0]] as Pt);
  const out: Ring = [];
  const step = per / n;
  let seg = 0, segPos = 0, target = 0;
  const segLen = (k: number) => Math.hypot(r[(k + 1) % r.length][0] - r[k][0], r[(k + 1) % r.length][1] - r[k][1]);
  let len = segLen(0);
  for (let k = 0; k < n; k++) {
    target = k * step;
    while (segPos + len < target && seg < r.length - 1) { segPos += len; seg++; len = segLen(seg); }
    const t = len > 0 ? (target - segPos) / len : 0;
    const a = r[seg], b = r[(seg + 1) % r.length];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Rotates b so its points line up with a (minimum summed squared distance). */
function align(a: Ring, b: Ring): Ring {
  const n = a.length;
  let best = 0, bestD = Infinity;
  const stride = n > 160 ? 2 : 1;
  for (let off = 0; off < n; off += stride) {
    let d = 0;
    for (let i = 0; i < n && d < bestD; i += stride) { const p = a[i], q = b[(i + off) % n]; d += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; }
    if (d < bestD) { bestD = d; best = off; }
  }
  return Array.from({ length: n }, (_, i) => b[(i + best) % n]);
}

export interface MorphPlan { pairs: [Ring, Ring][] }

/** Precomputes a morph between two sets of rings. */
export function planMorph(A: Ring[], B: Ring[]): MorphPlan {
  const sortBySize = (rs: Ring[]) => [...rs].sort((x, y) => Math.abs(area(y)) - Math.abs(area(x)));
  const a = sortBySize(A), b = sortBySize(B);
  const usedB = new Set<number>();
  const pairs: [Ring, Ring][] = [];
  const pairUp = (ra: Ring, rb: Ring) => {
    const n = Math.max(24, Math.min(360, Math.ceil(Math.max(perimeter(ra), perimeter(rb)) / 3)));
    let pa = resample(ra, n), pb = resample(rb, n);
    if (Math.sign(area(pa)) !== Math.sign(area(pb))) pb = pb.reverse();
    pairs.push([pa, align(pa, pb)]);
  };
  for (const ra of a) {
    const ca = centroid(ra);
    let bi = -1, bd = Infinity;
    b.forEach((rb, i) => { if (usedB.has(i)) return; const cb = centroid(rb); const d = Math.hypot(ca[0] - cb[0], ca[1] - cb[1]); if (d < bd) { bd = d; bi = i; } });
    if (bi >= 0) { usedB.add(bi); pairUp(ra, b[bi]); }
    else pairUp(ra, [centroid(ra), centroid(ra), centroid(ra)]); // shrinks to a point
  }
  b.forEach((rb, i) => { if (!usedB.has(i)) { const c = centroid(rb); pairUp([c, c, c], rb); } }); // grows from a point
  return { pairs };
}

/** Builds SVG path data for the morph at t (0 = A, 1 = B). Fill it with the even-odd rule. */
export function morphPathData(plan: MorphPlan, t: number): string {
  let d = '';
  for (const [pa, pb] of plan.pairs) {
    for (let i = 0; i < pa.length; i++) {
      const x = pa[i][0] + (pb[i][0] - pa[i][0]) * t, y = pa[i][1] + (pb[i][1] - pa[i][1]) * t;
      d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
    }
    d += 'Z';
  }
  return d;
}

const planCache = new Map<string, MorphPlan>();
export function cachedPlan(key: string, make: () => MorphPlan): MorphPlan {
  let p = planCache.get(key);
  if (!p) {
    if (planCache.size > 200) planCache.clear();
    p = make();
    planCache.set(key, p);
  }
  return p;
}
