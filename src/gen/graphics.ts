// Procedural vector graphics: every illustration is generated from math (circles,
// polar spikes, blobs, curves) in one consistent flat "explainer" style, coloured
// by palette tokens. Each graphic is a group layer drawn in a 200x200 box centred
// on 0,0; recipes scale it. Child ids are prefixed so they're unique per project.
import type { Layer } from '../schema/types.js';

type Props = Record<string, string | number | boolean>;
type Kid = Omit<Layer, 'id'> & { id: string };

const T = (k: string) => `{color.${k}}`;
const SHADE = 'rgba(0,0,0,0.20)';
const HI = 'rgba(255,255,255,0.35)';
const f2 = (v: number) => Math.round(v * 100) / 100;

const E = (id: string, x: number, y: number, w: number, h: number, fill: string, extra: Props = {}): Kid => ({ id, type: 'ellipse', props: { x, y, w, h, fill, ...extra } });
const R = (id: string, x: number, y: number, w: number, h: number, r: number, fill: string, extra: Props = {}): Kid => ({ id, type: 'rect', props: { x, y, w, h, radius: r, fill, ...extra } });
const P = (id: string, d: string, fill: string, extra: Props = {}): Kid => ({ id, type: 'path', props: { d, fill, ...extra } });
const S = (id: string, d: string, stroke: string, w: number, extra: Props = {}): Kid => ({ id, type: 'path', props: { d, fill: 'none', stroke, strokeWidth: w, ...extra } });
const G = (id: string, children: Kid[], props: Props = {}, clip = false): Kid => ({ id, type: 'group', props, children: children as Layer[], ...(clip ? { clip: true } : {}) });

/** A flat-shaded ball: base colour with a darker crescent (clipped) and a highlight. */
function ball(id: string, x: number, y: number, d: number, fill: string, o: { shade?: boolean; hi?: boolean } = {}): Kid[] {
  const out: Kid[] = [];
  if (o.shade !== false) out.push(G(`${id}_sh`, [E(`${id}_m`, x, y, d, d, fill), E(`${id}_b`, x, y, d, d, fill), E(`${id}_c`, x + d * 0.22, y + d * 0.22, d * 1.05, d * 1.05, SHADE)], {}, true));
  else out.push(E(id, x, y, d, d, fill));
  if (o.hi !== false) out.push(E(`${id}_h`, x - d * 0.22, y - d * 0.24, d * 0.22, d * 0.14, HI, { rotation: -30 }));
  return out;
}

/** Smooth closed blob through n points at radius r(θ) = r·(1 + wobble). */
function blob(cx: number, cy: number, r: number, n: number, seed: number, amp = 0.12, sx = 1, sy = 1): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = 1 + amp * Math.sin(a * 3 + seed) * Math.cos(a * 2 + seed * 1.7);
    pts.push([cx + Math.cos(a) * r * w * sx, cy + Math.sin(a) * r * w * sy]);
  }
  const mid = (p: [number, number], q: [number, number]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], m = mid(p, q);
    if (i === 0) { const m0 = mid(pts[n - 1], p); d += `M${f2(m0[0])},${f2(m0[1])}`; }
    d += ` Q${f2(p[0])},${f2(p[1])} ${f2(m[0])},${f2(m[1])}`;
  }
  return d + ' Z';
}
const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
function star(cx: number, cy: number, n: number, r1: number, r2: number, rot = -Math.PI / 2): string {
  let d = '';
  for (let i = 0; i < n * 2; i++) { const [x, y] = polar(cx, cy, i % 2 ? r2 : r1, rot + (i * Math.PI) / n); d += `${i ? 'L' : 'M'}${f2(x)},${f2(y)}`; }
  return d + 'Z';
}
function wave(x0: number, x1: number, y: number, amp: number, waves: number, phase = 0): string {
  let d = '';
  const n = 24;
  for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, yy = y + Math.sin(t * waves * Math.PI * 2 + phase) * amp; d += `${i ? 'L' : 'M'}${f2(x)},${f2(yy)}`; }
  return d;
}

// ---- library ------------------------------------------------------------------------------
type Maker = (id: string, color?: string) => Kid[];

const virus: Maker = (id, c = T('pathogen')) => {
  const k: Kid[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    const [x, y] = polar(0, 0, 70, a), [kx, ky] = polar(0, 0, 86, a);
    k.push(R(`${id}_st${i}`, x, y, 8, 30, 3, T('accent2'), { rotation: (a * 180) / Math.PI + 90 }));
    k.push(E(`${id}_kn${i}`, kx, ky, 19, 19, T('accent2')));
  }
  k.push(...ball(`${id}_body`, 0, 0, 132, c));
  for (const [i, [x, y, d]] of ([[-22, 18, 20], [24, -14, 14], [10, 34, 12], [-30, -24, 10]] as const).entries()) k.push(E(`${id}_d${i}`, x, y, d, d, SHADE));
  return k;
};
const bacteria: Maker = (id, c = T('accent5')) => [
  S(`${id}_f1`, wave(62, 100, 8, 6, 1.5), c, 4, { lineCap: 'round' }),
  S(`${id}_f2`, wave(62, 98, -10, 6, 1.5, 1), c, 4, { lineCap: 'round' }),
  S(`${id}_f3`, wave(-100, -62, 4, 6, 1.5, 2), c, 4, { lineCap: 'round' }),
  G(`${id}_sh`, [R(`${id}_m`, 0, 0, 140, 70, 35, c), R(`${id}_b`, 0, 0, 140, 70, 35, c), R(`${id}_c`, 10, 22, 150, 50, 25, SHADE)], {}, true),
  E(`${id}_d1`, -30, -6, 14, 10, 'rgba(255,255,255,0.3)'), E(`${id}_d2`, 4, 8, 10, 8, 'rgba(255,255,255,0.3)'), E(`${id}_d3`, 34, -8, 12, 9, 'rgba(255,255,255,0.3)'),
  E(`${id}_h`, -40, -20, 40, 10, HI),
];
const cell: Maker = (id, c = T('cell')) => [
  P(`${id}_body`, blob(0, 0, 86, 14, 1.3, 0.08), c),
  P(`${id}_sh`, blob(14, 14, 64, 12, 2.1, 0.1), 'rgba(0,0,0,0.06)'),
  ...ball(`${id}_nuc`, -6, -4, 62, T('nucleus')),
  E(`${id}_o1`, 44, 30, 16, 10, 'rgba(0,0,0,0.12)', { rotation: 30 }), E(`${id}_o2`, -46, 34, 12, 8, 'rgba(0,0,0,0.12)', { rotation: -20 }), E(`${id}_o3`, 40, -40, 10, 7, 'rgba(0,0,0,0.12)'),
];
/** Immune cell; variant adds receptors (B cell: Y receptors, T cell: spikes). */
function immune(variant: 'white' | 'b' | 't' | 'memory' | 'macro'): Maker {
  return (id, c) => {
    const body = c ?? (variant === 'b' ? T('accent3') : variant === 't' ? T('accent4') : variant === 'memory' ? T('accent2') : T('cell'));
    const k: Kid[] = [];
    if (variant === 'b' || variant === 't' || variant === 'memory') {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const [x, y] = polar(0, 0, 76, a), deg = (a * 180) / Math.PI + 90;
        if (variant === 't') k.push(P(`${id}_r${i}`, star(x, y, 3, 12, 5, a), body));
        else k.push(G(`${id}_r${i}`, [R(`${id}_r${i}a`, 0, 6, 5, 14, 2, T('accent2')), R(`${id}_r${i}b`, -5, -5, 5, 12, 2, T('accent2'), { rotation: -35 }), R(`${id}_r${i}c`, 5, -5, 5, 12, 2, T('accent2'), { rotation: 35 })], { x, y, rotation: deg }));
      }
    }
    if (variant === 'macro') k.push(P(`${id}_body`, blob(0, 0, 90, 9, 0.7, 0.22), body));
    else k.push(...ball(`${id}_body`, 0, 0, 150, body));
    // Lobed nucleus
    k.push(E(`${id}_n1`, -18, -6, 52, 52, T('nucleus')), E(`${id}_n2`, 16, -14, 44, 44, T('nucleus')), E(`${id}_n3`, 6, 20, 46, 46, T('nucleus')));
    k.push(E(`${id}_nh`, -10, -18, 20, 12, HI, { rotation: -25 }));
    if (variant === 'memory') k.push(P(`${id}_star`, star(46, -46, 5, 18, 8), T('accent2')));
    return k;
  };
}
const antibody: Maker = (id, c = T('accent2')) => [
  R(`${id}_stem`, 0, 38, 30, 84, 15, c),
  R(`${id}_l`, -34, -30, 28, 92, 14, c, { rotation: -40 }),
  R(`${id}_r`, 34, -30, 28, 92, 14, c, { rotation: 40 }),
  R(`${id}_lt`, -58, -58, 22, 34, 11, T('fg'), { rotation: -40, opacity: 0.85 }),
  R(`${id}_rt`, 58, -58, 22, 34, 11, T('fg'), { rotation: 40, opacity: 0.85 }),
  R(`${id}_sh`, 6, 44, 10, 70, 5, SHADE),
];
const antigen: Maker = (id, c = T('accent2')) => [
  R(`${id}_st`, 0, 30, 20, 70, 8, c),
  P(`${id}_cap`, 'M-50,0 C-50,-60 50,-60 50,0 C30,10 -30,10 -50,0 Z', c),
  P(`${id}_capsh`, 'M-10,-36 C20,-40 46,-24 48,-2 C30,8 0,8 -10,6 Z', SHADE),
  E(`${id}_h`, -24, -28, 22, 10, HI, { rotation: -20 }),
];
const syringe: Maker = (id) => [
  R(`${id}_needle`, 92, 0, 50, 5, 2, T('muted')),
  R(`${id}_tip`, 62, 0, 14, 22, 3, T('muted')),
  R(`${id}_barrel`, 0, 0, 112, 46, 8, 'rgba(255,255,255,0.85)'),
  R(`${id}_liquid`, 14, 0, 80, 34, 5, T('accent3')),
  R(`${id}_plunger`, -64, 0, 22, 40, 4, T('accent')),
  R(`${id}_rod`, -84, 0, 30, 12, 3, T('accent')),
  R(`${id}_grip`, -102, 0, 10, 56, 4, T('accent')),
  E(`${id}_h`, 0, -12, 70, 6, HI),
];
const shield: Maker = (id, c = T('accent3')) => [
  P(`${id}_s`, 'M0,-90 C30,-70 60,-66 82,-66 C84,10 60,62 0,92 C-60,62 -84,10 -82,-66 C-60,-66 -30,-70 0,-90 Z', c),
  P(`${id}_sh`, 'M0,-90 C30,-70 60,-66 82,-66 C84,10 60,62 0,92 Z', SHADE),
  S(`${id}_ck`, 'M-34,0 L-8,26 L38,-24', T('fg'), 14, { lineCap: 'round', lineJoin: 'round' }),
];
function person(id: string, shirt: string, x = 0, y = 0, s = 1): Kid {
  return G(id, [
    R(`${id}_b`, 0, 46, 92, 96, 40, shirt),
    R(`${id}_bs`, 22, 52, 44, 84, 22, SHADE),
    ...ball(`${id}_head`, 0, -38, 64, T('skin')),
  ], { x, y, scale: s });
}
const personM: Maker = (id, c = T('accent3')) => [person(`${id}_p`, c, 0, -10)];
const crowd: Maker = (id) => [person(`${id}_a`, T('accent4'), -56, 6, 0.8), person(`${id}_c`, T('accent2'), 56, 6, 0.8), person(`${id}_b`, T('accent3'), 0, -6, 0.95)];
const heart: Maker = (id, c = T('accent')) => [
  P(`${id}_h`, 'M0,80 C-60,40 -92,6 -92,-28 C-92,-62 -62,-82 -36,-82 C-18,-82 -6,-72 0,-60 C6,-72 18,-82 36,-82 C62,-82 92,-62 92,-28 C92,6 60,40 0,80 Z', c),
  P(`${id}_sh`, 'M0,80 C60,40 92,6 92,-28 C92,-50 80,-66 62,-76 C70,-20 50,30 0,80 Z', SHADE),
  E(`${id}_hi`, -52, -46, 30, 16, HI, { rotation: -35 }),
];
const brain: Maker = (id, c = '#ff9db8') => [
  P(`${id}_b`, blob(0, 0, 84, 16, 3.3, 0.06, 1.12, 0.86), c),
  S(`${id}_m`, 'M0,-66 C-10,-30 10,-10 0,20 C-8,40 6,56 0,70', 'rgba(0,0,0,0.25)', 6, { lineCap: 'round' }),
  S(`${id}_g1`, 'M-70,-10 C-50,-30 -40,0 -20,-16', 'rgba(0,0,0,0.2)', 5, { lineCap: 'round' }),
  S(`${id}_g2`, 'M-64,30 C-44,12 -36,40 -16,26', 'rgba(0,0,0,0.2)', 5, { lineCap: 'round' }),
  S(`${id}_g3`, 'M20,-30 C40,-48 54,-20 72,-30', 'rgba(0,0,0,0.2)', 5, { lineCap: 'round' }),
  S(`${id}_g4`, 'M18,20 C38,4 52,34 70,18', 'rgba(0,0,0,0.2)', 5, { lineCap: 'round' }),
  E(`${id}_h`, -44, -44, 30, 14, HI, { rotation: -20 }),
];
const dna: Maker = (id) => {
  const k: Kid[] = [];
  const a = (ph: number) => { let d = ''; for (let i = 0; i <= 40; i++) { const t = i / 40, y = -90 + 180 * t, x = Math.sin(t * Math.PI * 3 + ph) * 46; d += `${i ? 'L' : 'M'}${f2(x)},${f2(y)}`; } return d; };
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9, y = -90 + 180 * t, x = Math.sin(t * Math.PI * 3) * 46;
    k.push(R(`${id}_r${i}`, 0, y, Math.max(6, Math.abs(x * 2)), 7, 3, i % 2 ? T('accent2') : T('accent5')));
  }
  k.push(S(`${id}_a`, a(0), T('accent3'), 9, { lineCap: 'round' }), S(`${id}_b`, a(Math.PI), T('accent4'), 9, { lineCap: 'round' }));
  return k;
};
const molecule: Maker = (id) => [
  S(`${id}_l1`, 'M-50,30 L0,-10 L56,24', T('muted'), 10, { lineCap: 'round' }), S(`${id}_l2`, 'M0,-10 L-6,-66', T('muted'), 10, { lineCap: 'round' }),
  ...ball(`${id}_a`, 0, -10, 64, T('accent')), ...ball(`${id}_b`, -54, 34, 46, T('accent3')), ...ball(`${id}_c`, 58, 28, 50, T('accent3')), ...ball(`${id}_d`, -6, -70, 40, T('fg')),
];
const atom: Maker = (id) => [
  E(`${id}_o1`, 0, 0, 190, 64, 'none', { stroke: T('accent3'), strokeWidth: 6 }),
  E(`${id}_o2`, 0, 0, 190, 64, 'none', { stroke: T('accent3'), strokeWidth: 6, rotation: 60 }),
  E(`${id}_o3`, 0, 0, 190, 64, 'none', { stroke: T('accent3'), strokeWidth: 6, rotation: -60 }),
  ...ball(`${id}_n`, 0, 0, 46, T('accent')),
  E(`${id}_e1`, 95, 0, 16, 16, T('accent2')), E(`${id}_e2`, -48, -82, 16, 16, T('accent2')), E(`${id}_e3`, -48, 82, 16, 16, T('accent2')),
];
const earth: Maker = (id) => [
  G(`${id}_g`, [
    E(`${id}_m`, 0, 0, 180, 180, '#3a8dde'), E(`${id}_o`, 0, 0, 180, 180, '#3a8dde'),
    P(`${id}_l1`, blob(-30, -30, 44, 9, 1, 0.3, 1.2, 0.9), T('accent5')), P(`${id}_l2`, blob(40, 34, 38, 9, 2.6, 0.3, 0.8, 1.2), T('accent5')), P(`${id}_l3`, blob(-50, 52, 18, 7, 4, 0.3), T('accent5')),
    E(`${id}_sh`, 40, 40, 190, 190, SHADE),
  ], {}, true),
  E(`${id}_h`, -44, -50, 40, 22, HI, { rotation: -35 }),
];
const sun: Maker = (id, c = T('accent2')) => [P(`${id}_r`, star(0, 0, 12, 96, 70), c, { opacity: 0.8 }), ...ball(`${id}_b`, 0, 0, 120, c)];
const starM: Maker = (id, c = T('accent2')) => [P(`${id}_s`, star(0, 6, 5, 96, 42), c), P(`${id}_sh`, 'M0,-90 L0,6 L91,-24 Z', 'rgba(255,255,255,0.18)')];
const bulb: Maker = (id) => [
  P(`${id}_rays`, star(0, -20, 10, 100, 86), 'rgba(255,244,190,0.32)'),
  ...ball(`${id}_g`, 0, -22, 120, T('accent2')),
  R(`${id}_n`, 0, 42, 50, 22, 4, T('accent2')),
  R(`${id}_b1`, 0, 58, 56, 10, 5, T('muted')), R(`${id}_b2`, 0, 72, 50, 10, 5, T('muted')), R(`${id}_b3`, 0, 84, 30, 10, 5, T('muted')),
  S(`${id}_f`, 'M-14,40 L-14,8 C-14,-10 14,-10 14,8 L14,40', 'rgba(0,0,0,0.3)', 5),
];
const clock: Maker = (id) => [
  ...ball(`${id}_f`, 0, 0, 180, T('fg')),
  E(`${id}_rim`, 0, 0, 180, 180, 'none', { stroke: T('accent'), strokeWidth: 12 }),
  ...Array.from({ length: 12 }, (_, i) => { const [x, y] = polar(0, 0, 70, (i / 12) * Math.PI * 2); return R(`${id}_t${i}`, x, y, i % 3 ? 4 : 7, i % 3 ? 10 : 16, 2, T('ink'), { rotation: i * 30 + 90 }); }),
  R(`${id}_hh`, 0, -22, 10, 50, 5, T('ink')), R(`${id}_mh`, 22, 12, 8, 64, 4, T('ink'), { rotation: 120 }), E(`${id}_c`, 0, 0, 14, 14, T('accent')),
];
const chart: Maker = (id) => [
  R(`${id}_ax`, 0, 82, 190, 8, 4, T('muted')),
  R(`${id}_b1`, -66, 52, 36, 52, 6, T('accent3')), R(`${id}_b2`, -22, 30, 36, 96, 6, T('accent4')), R(`${id}_b3`, 22, 6, 36, 144, 6, T('accent2')), R(`${id}_b4`, 66, -18, 36, 192, 6, T('accent')),
  S(`${id}_tr`, 'M-80,10 L-30,-20 L10,-6 L80,-80', T('fg'), 8, { lineCap: 'round', lineJoin: 'round' }), P(`${id}_ar`, 'M64,-86 L90,-90 L84,-64 Z', T('fg')),
];
const coin: Maker = (id) => [...ball(`${id}_c`, 0, 0, 170, T('accent2')), E(`${id}_r`, 0, 0, 128, 128, 'none', { stroke: 'rgba(0,0,0,0.2)', strokeWidth: 8 }), { id: `${id}_t`, type: 'text', props: { text: '$', size: 96, weight: 800, color: 'rgba(0,0,0,0.35)' } } as Kid];
const house: Maker = (id) => [
  R(`${id}_w`, 0, 30, 140, 110, 6, T('fg')), R(`${id}_ws`, 40, 30, 60, 110, 0, SHADE),
  P(`${id}_r`, 'M-92,-14 L0,-92 L92,-14 Z', T('accent')),
  R(`${id}_d`, 0, 58, 36, 56, 4, T('accent4')), R(`${id}_win`, -40, 14, 30, 30, 4, T('accent3')),
];
const factory: Maker = (id) => [
  E(`${id}_s1`, 62, -88, 30, 22, 'rgba(255,255,255,0.4)'), E(`${id}_s2`, 78, -104, 22, 16, 'rgba(255,255,255,0.3)'),
  R(`${id}_ch`, 56, -38, 26, 90, 4, T('muted')),
  P(`${id}_b`, 'M-92,90 L-92,0 L-46,-30 L-46,0 L0,-30 L0,0 L46,-30 L46,0 L92,0 L92,90 Z', T('accent4')),
  R(`${id}_w1`, -56, 42, 26, 26, 3, T('accent2')), R(`${id}_w2`, -8, 42, 26, 26, 3, T('accent2')), R(`${id}_w3`, 40, 42, 26, 26, 3, T('accent2')),
];
const tree: Maker = (id) => [
  R(`${id}_t`, 0, 56, 26, 80, 6, '#8a5a3b'),
  ...ball(`${id}_c1`, -36, -6, 92, T('accent5')), ...ball(`${id}_c2`, 36, -10, 96, T('accent5')), ...ball(`${id}_c3`, 0, -48, 104, T('accent5')),
];
const drop: Maker = (id, c = '#4fb3ff') => [P(`${id}_d`, 'M0,-92 C30,-44 70,-6 70,30 C70,70 38,92 0,92 C-38,92 -70,70 -70,30 C-70,-6 -30,-44 0,-92 Z', c), P(`${id}_sh`, 'M30,-34 C52,-4 70,14 70,30 C70,70 38,92 0,92 C40,70 52,20 30,-34 Z', SHADE), E(`${id}_h`, -30, 20, 18, 34, HI, { rotation: 20 })];
const fire: Maker = (id) => [
  P(`${id}_o`, 'M0,92 C-56,92 -78,52 -70,14 C-62,-24 -30,-30 -26,-80 C10,-56 18,-20 14,0 C30,-10 36,-34 34,-50 C66,-16 80,30 66,58 C56,80 32,92 0,92 Z', T('accent')),
  P(`${id}_i`, 'M0,92 C-30,92 -44,66 -38,44 C-32,20 -10,14 -6,-14 C16,4 26,30 22,44 C34,40 38,28 38,20 C52,44 46,70 34,82 C24,90 12,92 0,92 Z', T('accent2')),
];
const flask: Maker = (id) => [
  P(`${id}_g`, 'M-22,-90 L22,-90 L22,-20 L76,70 C84,84 74,92 60,92 L-60,92 C-74,92 -84,84 -76,70 L-22,-20 Z', 'rgba(255,255,255,0.82)'),
  P(`${id}_l`, 'M-48,22 L48,22 L76,70 C84,84 74,92 60,92 L-60,92 C-74,92 -84,84 -76,70 Z', T('accent3')),
  E(`${id}_b1`, -12, 52, 14, 14, 'rgba(255,255,255,0.6)'), E(`${id}_b2`, 18, 40, 10, 10, 'rgba(255,255,255,0.6)'), E(`${id}_b3`, 4, 70, 8, 8, 'rgba(255,255,255,0.6)'),
  R(`${id}_rim`, 0, -90, 60, 12, 6, T('muted')),
];
const pill: Maker = (id) => [G(`${id}_p`, [R(`${id}_m`, 0, 0, 180, 70, 35, '#fff'), R(`${id}_a`, -45, 0, 90, 70, 0, T('accent')), R(`${id}_b`, 45, 0, 90, 70, 0, T('fg')), R(`${id}_sh`, 0, 22, 180, 30, 0, SHADE)], { rotation: -30 }, true)];
const magnifier: Maker = (id) => [R(`${id}_h`, 50, 50, 26, 90, 12, T('accent4'), { rotation: -45 }), E(`${id}_g`, -22, -22, 120, 120, 'rgba(120,220,255,0.35)'), E(`${id}_r`, -22, -22, 120, 120, 'none', { stroke: T('fg'), strokeWidth: 16 }), E(`${id}_hi`, -46, -46, 28, 16, HI, { rotation: -40 })];
const check: Maker = (id) => [...ball(`${id}_c`, 0, 0, 180, T('accent5')), S(`${id}_k`, 'M-44,2 L-12,34 L48,-30', '#ffffff', 20, { lineCap: 'round', lineJoin: 'round' })];
const cross: Maker = (id) => [...ball(`${id}_c`, 0, 0, 180, T('accent')), S(`${id}_x`, 'M-36,-36 L36,36 M36,-36 L-36,36', '#ffffff', 20, { lineCap: 'round' })];
const warning: Maker = (id) => [P(`${id}_t`, 'M0,-88 C8,-88 12,-84 16,-76 L94,70 C100,82 92,92 80,92 L-80,92 C-92,92 -100,82 -94,70 L-16,-76 C-12,-84 -8,-88 0,-88 Z', T('accent2')), R(`${id}_l`, 0, 4, 18, 70, 9, T('ink')), E(`${id}_d`, 0, 64, 20, 20, T('ink'))];
const question: Maker = (id) => [...ball(`${id}_c`, 0, 0, 180, T('accent4')), { id: `${id}_q`, type: 'text', props: { text: '?', size: 130, weight: 800, color: '#ffffff' } } as Kid];
const book: Maker = (id) => [
  P(`${id}_l`, 'M0,-60 C-30,-78 -70,-80 -96,-70 L-96,70 C-70,60 -30,62 0,80 Z', T('fg')), P(`${id}_r`, 'M0,-60 C30,-78 70,-80 96,-70 L96,70 C70,60 30,62 0,80 Z', T('fg')),
  P(`${id}_rs`, 'M0,-60 C30,-78 70,-80 96,-70 L96,70 C70,60 30,62 0,80 Z', 'rgba(0,0,0,0.08)'),
  S(`${id}_t1`, 'M-80,-40 C-56,-48 -32,-46 -14,-38', T('muted'), 5), S(`${id}_t2`, 'M-80,-14 C-56,-22 -32,-20 -14,-12', T('muted'), 5), S(`${id}_t3`, 'M14,-38 C32,-46 56,-48 80,-40', T('muted'), 5), S(`${id}_t4`, 'M14,-12 C32,-20 56,-22 80,-14', T('muted'), 5),
  R(`${id}_sp`, 0, 10, 6, 140, 3, T('accent')),
];
const gear: Maker = (id, c = T('accent3')) => {
  let d = '';
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = Math.PI / n * 0.55;
    for (const [r, aa] of [[70, a - w * 1.2], [92, a - w * 0.7], [92, a + w * 0.7], [70, a + w * 1.2]] as const) { const [x, y] = polar(0, 0, r, aa); d += `${d ? 'L' : 'M'}${f2(x)},${f2(y)}`; }
  }
  return [P(`${id}_g`, d + 'Z', c), E(`${id}_h`, 0, 0, 56, 56, T('bg')), E(`${id}_r`, 0, 0, 120, 120, 'none', { stroke: SHADE, strokeWidth: 8 })];
};
const computer: Maker = (id) => [R(`${id}_st`, 0, 70, 30, 40, 4, T('muted')), R(`${id}_ba`, 0, 90, 90, 12, 6, T('muted')), R(`${id}_f`, 0, -10, 190, 130, 12, T('ink'), { stroke: T('muted'), strokeWidth: 6 }), R(`${id}_s`, 0, -10, 170, 110, 6, T('accent4')), R(`${id}_l1`, -30, -34, 80, 10, 5, 'rgba(255,255,255,0.6)'), R(`${id}_l2`, -10, -12, 120, 10, 5, 'rgba(255,255,255,0.4)'), R(`${id}_l3`, -40, 10, 60, 10, 5, 'rgba(255,255,255,0.4)')];
const phone: Maker = (id) => [R(`${id}_b`, 0, 0, 100, 180, 18, T('ink'), { stroke: T('muted'), strokeWidth: 6 }), R(`${id}_s`, 0, -4, 84, 148, 8, T('accent3')), R(`${id}_n`, 0, -80, 30, 6, 3, T('muted'))];
const cloud: Maker = (id, c = T('fg')) => [E(`${id}_a`, -40, 12, 90, 70, c), E(`${id}_b`, 12, -12, 110, 100, c), E(`${id}_c`, 56, 18, 80, 64, c), R(`${id}_d`, 6, 34, 170, 36, 18, c), R(`${id}_sh`, 6, 44, 160, 14, 7, 'rgba(0,0,0,0.08)')];
const mountain: Maker = (id) => [P(`${id}_m1`, 'M-100,80 L-30,-60 L40,80 Z', T('accent4')), P(`${id}_m2`, 'M-20,80 L44,-30 L100,80 Z', T('accent3')), P(`${id}_s`, 'M-30,-60 L-12,-24 L-30,-30 L-46,-26 Z', '#ffffff')];
const rocket: Maker = (id) => [
  P(`${id}_fl`, 'M-16,60 C-14,90 0,100 0,110 C0,100 14,90 16,60 Z', T('accent2')),
  P(`${id}_f1`, 'M-26,20 L-56,64 L-24,56 Z', T('accent')), P(`${id}_f2`, 'M26,20 L56,64 L24,56 Z', T('accent')),
  P(`${id}_b`, 'M0,-96 C36,-60 40,0 26,60 L-26,60 C-40,0 -36,-60 0,-96 Z', T('fg')),
  P(`${id}_bs`, 'M0,-96 C36,-60 40,0 26,60 L6,60 C14,0 14,-60 0,-96 Z', SHADE),
  E(`${id}_w`, 0, -24, 30, 30, T('accent3'), { stroke: T('muted'), strokeWidth: 5 }),
];
const battery: Maker = (id) => [R(`${id}_b`, -6, 0, 170, 90, 14, 'none', { stroke: T('fg'), strokeWidth: 10 }), R(`${id}_t`, 88, 0, 14, 36, 4, T('fg')), R(`${id}_l`, -36, 0, 96, 64, 6, T('accent5'))];
const lungs: Maker = (id) => [
  R(`${id}_tr`, 0, -50, 16, 70, 8, '#f5a3b4'),
  P(`${id}_l`, 'M-12,-30 C-40,-40 -86,-10 -88,40 C-90,80 -60,90 -30,80 C-14,74 -12,40 -12,10 Z', '#ff8aa2'),
  P(`${id}_r`, 'M12,-30 C40,-40 86,-10 88,40 C90,80 60,90 30,80 C14,74 12,40 12,10 Z', '#ff8aa2'),
  P(`${id}_rs`, 'M12,-30 C40,-40 86,-10 88,40 C90,80 60,90 30,80 C50,60 56,10 12,-30 Z', SHADE),
];
const blood: Maker = (id) => [...ball(`${id}_a`, -30, 10, 110, T('accent')), E(`${id}_ai`, -30, 10, 50, 40, 'rgba(0,0,0,0.18)'), ...ball(`${id}_b`, 46, -26, 90, T('accent')), E(`${id}_bi`, 46, -26, 40, 32, 'rgba(0,0,0,0.18)')];
const target: Maker = (id) => [E(`${id}_1`, 0, 0, 180, 180, T('accent')), E(`${id}_2`, 0, 0, 126, 126, '#ffffff'), E(`${id}_3`, 0, 0, 72, 72, T('accent')), E(`${id}_4`, 0, 0, 22, 22, '#ffffff')];
const bolt: Maker = (id, c = T('accent2')) => [P(`${id}_b`, 'M20,-96 L-56,10 L-6,10 L-24,96 L56,-14 L6,-14 Z', c)];
const lock: Maker = (id) => [S(`${id}_sh`, 'M-40,0 L-40,-40 C-40,-90 40,-90 40,-40 L40,0', T('muted'), 18), R(`${id}_b`, 0, 40, 130, 100, 14, T('accent2')), E(`${id}_k`, 0, 30, 22, 22, T('ink')), R(`${id}_k2`, 0, 50, 10, 30, 4, T('ink'))];
const eye: Maker = (id) => [P(`${id}_e`, 'M-96,0 C-50,-70 50,-70 96,0 C50,70 -50,70 -96,0 Z', '#ffffff'), ...ball(`${id}_i`, 0, 0, 80, T('accent3')), E(`${id}_p`, 0, 0, 36, 36, T('ink')), E(`${id}_h`, 12, -12, 14, 14, '#ffffff')];
const mail: Maker = (id) => [R(`${id}_b`, 0, 0, 190, 130, 12, T('fg')), S(`${id}_f`, 'M-88,-56 L0,10 L88,-56', T('accent'), 10, { lineJoin: 'round' })];
const car: Maker = (id) => [P(`${id}_t`, 'M-50,-10 L-30,-50 L36,-50 L60,-10 Z', T('accent3')), R(`${id}_b`, 0, 10, 190, 50, 18, T('accent')), E(`${id}_w1`, -54, 38, 44, 44, T('ink')), E(`${id}_w2`, 54, 38, 44, 44, T('ink')), E(`${id}_h1`, -54, 38, 16, 16, T('muted')), E(`${id}_h2`, 54, 38, 16, 16, T('muted'))];
const tooth: Maker = (id) => [P(`${id}_t`, 'M-70,-60 C-70,-96 -20,-90 0,-74 C20,-90 70,-96 70,-60 C70,-20 56,20 50,70 C46,96 22,96 16,70 C12,46 -12,46 -16,70 C-22,96 -46,96 -50,70 C-56,20 -70,-20 -70,-60 Z', '#ffffff'), P(`${id}_s`, 'M40,-84 C66,-84 72,-64 70,-52 C68,-10 56,20 50,70 C46,96 30,92 26,80 C40,30 48,-30 40,-84 Z', 'rgba(0,0,0,0.1)')];

export interface GraphicDef { make: Maker; tags: string[] }
export const GRAPHICS: Record<string, GraphicDef> = {
  virus: { make: virus, tags: ['virus', 'viruses', 'pathogen', 'germ', 'germs', 'coronavirus', 'covid', 'flu', 'influenza', 'infection', 'invader', 'disease'] },
  bacteria: { make: bacteria, tags: ['bacteria', 'bacterium', 'microbe', 'microbes', 'microorganism', 'germ', 'probiotic'] },
  cell: { make: cell, tags: ['cell', 'cells', 'body cell', 'tissue', 'human cell', 'organism'] },
  'white blood cell': { make: immune('white'), tags: ['white blood cell', 'white blood cells', 'immune cell', 'immune cells', 'leukocyte', 'immune system', 'defender', 'defenders'] },
  'b cell': { make: immune('b'), tags: ['b cell', 'b cells', 'b-cell', 'b lymphocyte', 'plasma cell', 'lymphocyte'] },
  't cell': { make: immune('t'), tags: ['t cell', 't cells', 't-cell', 'killer t cell', 'helper t cell', 'killer cell'] },
  'memory cell': { make: immune('memory'), tags: ['memory cell', 'memory cells', 'memory b cell', 'memory t cell', 'immune memory'] },
  macrophage: { make: immune('macro'), tags: ['macrophage', 'macrophages', 'phagocyte', 'neutrophil', 'eater cell'] },
  antibody: { make: antibody, tags: ['antibody', 'antibodies', 'immunoglobulin'] },
  antigen: { make: antigen, tags: ['antigen', 'antigens', 'spike protein', 'protein', 'proteins', 'spike', 'marker'] },
  vaccine: { make: syringe, tags: ['vaccine', 'vaccines', 'vaccination', 'injection', 'shot', 'syringe', 'jab', 'dose', 'needle', 'booster'] },
  shield: { make: shield, tags: ['shield', 'immunity', 'protection', 'protect', 'protected', 'defense', 'defence', 'safe', 'safety', 'security'] },
  person: { make: personM, tags: ['person', 'human', 'patient', 'man', 'woman', 'you', 'individual', 'body', 'child', 'user', 'customer'] },
  people: { make: crowd, tags: ['people', 'crowd', 'population', 'community', 'herd', 'everyone', 'society', 'humans', 'team', 'family', 'group'] },
  heart: { make: heart, tags: ['heart', 'love', 'health', 'healthy', 'care', 'cardio'] },
  brain: { make: brain, tags: ['brain', 'mind', 'memory', 'think', 'thinking', 'learn', 'intelligence', 'neuron', 'remember'] },
  dna: { make: dna, tags: ['dna', 'gene', 'genes', 'genetic', 'genome', 'rna', 'mrna', 'instructions', 'code', 'blueprint'] },
  molecule: { make: molecule, tags: ['molecule', 'molecules', 'chemical', 'compound', 'chemistry', 'ingredient'] },
  atom: { make: atom, tags: ['atom', 'atoms', 'physics', 'nuclear', 'particle', 'electron', 'science'] },
  earth: { make: earth, tags: ['earth', 'world', 'planet', 'global', 'globe', 'climate', 'country', 'countries'] },
  sun: { make: sun, tags: ['sun', 'sunlight', 'energy', 'solar', 'heat', 'light', 'day'] },
  star: { make: starM, tags: ['star', 'stars', 'best', 'success', 'win', 'excellent', 'favorite'] },
  idea: { make: bulb, tags: ['idea', 'ideas', 'lightbulb', 'insight', 'discovery', 'solution', 'invention', 'innovation'] },
  clock: { make: clock, tags: ['clock', 'time', 'hours', 'minutes', 'days', 'weeks', 'years', 'later', 'speed', 'fast', 'wait'] },
  chart: { make: chart, tags: ['chart', 'graph', 'growth', 'data', 'statistics', 'increase', 'trend', 'numbers', 'results'] },
  money: { make: coin, tags: ['money', 'coin', 'cost', 'price', 'economy', 'cash', 'dollar', 'pay', 'profit', 'budget'] },
  house: { make: house, tags: ['house', 'home', 'building', 'shelter'] },
  factory: { make: factory, tags: ['factory', 'industry', 'production', 'manufacturing', 'plant', 'make', 'produce', 'produces'] },
  tree: { make: tree, tags: ['tree', 'trees', 'plant', 'plants', 'nature', 'forest', 'environment', 'green'] },
  water: { make: drop, tags: ['water', 'drop', 'rain', 'liquid', 'ocean', 'drink'] },
  fire: { make: fire, tags: ['fire', 'flame', 'burn', 'heat', 'fever', 'inflammation', 'hot'] },
  science: { make: flask, tags: ['flask', 'lab', 'laboratory', 'science', 'research', 'experiment', 'scientist', 'scientists', 'test', 'trial', 'trials'] },
  medicine: { make: pill, tags: ['medicine', 'pill', 'drug', 'drugs', 'treatment', 'cure', 'antibiotic', 'antibiotics'] },
  search: { make: magnifier, tags: ['search', 'magnifier', 'find', 'discover', 'study', 'look', 'inspect', 'detect', 'recognize', 'identify', 'investigate'] },
  yes: { make: check, tags: ['check', 'yes', 'correct', 'done', 'approved', 'works', 'success', 'ready'] },
  no: { make: cross, tags: ['no', 'wrong', 'fail', 'failure', 'stop', 'error', 'false', 'myth'] },
  warning: { make: warning, tags: ['warning', 'danger', 'risk', 'threat', 'caution', 'side effect', 'side effects', 'alert', 'problem'] },
  question: { make: question, tags: ['question', 'why', 'how', 'what', 'mystery', 'unknown', 'curious'] },
  book: { make: book, tags: ['book', 'history', 'knowledge', 'education', 'school', 'story', 'read', 'learn'] },
  gear: { make: gear, tags: ['gear', 'machine', 'system', 'process', 'mechanism', 'technology', 'engine', 'works', 'work', 'settings'] },
  computer: { make: computer, tags: ['computer', 'technology', 'software', 'digital', 'internet', 'online', 'ai', 'screen', 'app'] },
  phone: { make: phone, tags: ['phone', 'smartphone', 'mobile', 'call', 'app'] },
  cloud: { make: cloud, tags: ['cloud', 'clouds', 'weather', 'sky', 'storage', 'air'] },
  mountain: { make: mountain, tags: ['mountain', 'mountains', 'challenge', 'goal', 'journey', 'landscape'] },
  rocket: { make: rocket, tags: ['rocket', 'launch', 'space', 'startup', 'boost', 'fast'] },
  battery: { make: battery, tags: ['battery', 'power', 'charge', 'energy'] },
  lungs: { make: lungs, tags: ['lungs', 'lung', 'breathe', 'breathing', 'respiratory', 'air'] },
  blood: { make: blood, tags: ['blood', 'red blood cell', 'red blood cells', 'bloodstream', 'blood cell'] },
  target: { make: target, tags: ['target', 'goal', 'aim', 'focus', 'precise', 'specific'] },
  energy: { make: bolt, tags: ['lightning', 'bolt', 'electricity', 'power', 'energy', 'boost', 'quick', 'strong'] },
  lock: { make: lock, tags: ['lock', 'secure', 'privacy', 'password', 'locked', 'key'] },
  eye: { make: eye, tags: ['eye', 'eyes', 'see', 'vision', 'watch', 'sight', 'notice'] },
  message: { make: mail, tags: ['message', 'mail', 'email', 'letter', 'signal', 'send', 'communication'] },
  car: { make: car, tags: ['car', 'vehicle', 'drive', 'transport', 'traffic'] },
  tooth: { make: tooth, tags: ['tooth', 'teeth', 'dental', 'dentist'] },
};

const singular = (w: string) => w.split(' ').map((x) =>
  x.length > 3 && x.endsWith('ies') ? `${x.slice(0, -3)}y`
    : x.length > 3 && /(ch|sh|x|ss)es$/.test(x) ? x.slice(0, -2)
      : x.length > 3 && x.endsWith('s') && !/(ss|us|is)$/.test(x) ? x.slice(0, -1) : x).join(' ');

/** Best library match for a visual description ("B cells", "a syringe") or null. */
export function matchGraphic(desc: string): string | null {
  const q = desc.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\b(a|an|the|of|some|many|tiny|small|big|large|little|new|old|your|our|human)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!q) return null;
  const qs = singular(q);
  for (const [name, g] of Object.entries(GRAPHICS)) if (g.tags.some((t) => t === q || singular(t) === qs)) return name;
  // Multi-word: a tag that appears as a whole phrase inside the description (longest first).
  const all = Object.entries(GRAPHICS).flatMap(([name, g]) => g.tags.map((t) => ({ name, t }))).sort((a, b) => b.t.length - a.t.length);
  for (const { name, t } of all) if (new RegExp(`\\b${t.replace(/[-]/g, '[- ]?')}s?\\b`).test(q)) return name;
  const words = q.split(' ').map(singular);
  for (const { name, t } of all) if (!t.includes(' ') && words.includes(singular(t))) return name;
  return null;
}

/** A graphic as a group layer (200 px box, centred), ids prefixed with `id`. */
export function makeGraphic(name: string, id: string, color?: string): Layer | null {
  const g = GRAPHICS[name];
  if (!g) return null;
  return { id, type: 'group', props: {}, children: g.make(id, color) as Layer[] };
}

/** Last-resort graphic: a soft coloured disc with the word's initial (always works offline). */
export function fallbackGraphic(label: string, id: string, i: number): Layer {
  const cols = ['accent', 'accent3', 'accent4', 'accent2', 'accent5'];
  const c = T(cols[i % cols.length]);
  return { id, type: 'group', props: {}, children: [
    ...ball(`${id}_c`, 0, 0, 170, c),
    { id: `${id}_t`, type: 'text', props: { text: (label.trim()[0] ?? '?').toUpperCase(), size: 92, weight: 800, color: '#ffffff' } },
  ] as Layer[] };
}

export const arrowPath = (len: number) => `M${-len / 2},-7 L${len / 2 - 26},-7 L${len / 2 - 26},-22 L${len / 2},0 L${len / 2 - 26},22 L${len / 2 - 26},7 L${-len / 2},7 Z`;
export { blob, star, ball, T as tokenColor };
