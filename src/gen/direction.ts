// Art direction ("looks"): what makes one video look nothing like the next.
//
// A look is a whole visual system, not a palette: a font pairing (display + body + an italic
// accent for the payoff word), colours, a backdrop system drawn in code (paper, an eclipse of
// light, a drifting gradient mesh, a Swiss grid, film, blueprint, chalk, a sunburst, a stage
// spotlight, a horizon, a dot field), a film finish (grain, vignette) and a signature ornament.
// The writer picks one per video (`plan.look`); otherwise the topic suggests a few and the
// picker avoids the looks of the last videos made on this computer. Fonts are OFL files in
// assets/fonts, copied into each project.

// Browser-safe (Studio imports it); fonts on disk and the look history live in lookfiles.ts.
import type { Layer, Project } from '../schema/types.js';
import type { Builder } from './recipes.js';
import { PALETTES } from './palettes.js';

export type Backdrop = 'orbs' | 'paper' | 'eclipse' | 'mesh' | 'grid' | 'film' | 'blueprint' | 'chalk' | 'sunburst' | 'spotlight' | 'horizon' | 'dots';

export interface Look {
  id: string;
  name: string;
  /** When a writer should choose it. */
  use: string;
  dark: boolean;
  colors: Record<string, string>;
  bg: [string, string];
  type: { display: string; body: string; accent: string; mono: string; headWeight: number; upper?: boolean; tracking?: number; accentItalic?: boolean; headColor?: string };
  backdrop: Backdrop;
  finish: { grain: number; vignette: number; animated?: boolean };
  /** A giant outline scene numeral that bleeds off the frame (editorial, Swiss). */
  numerals?: boolean;
  /** Font files (relative to assets/fonts) the look needs. */
  fonts: string[];
}

const F = {
  inter: ['inter/inter-400-normal.ttf', 'inter/inter-600-normal.ttf', 'inter/inter-800-normal.ttf'],
  fraunces: ['fraunces/fraunces-600-normal.ttf', 'fraunces/fraunces-800-normal.ttf', 'fraunces/fraunces-400-italic.ttf'],
  instrument: ['instrument-serif/instrument-serif-400-normal.ttf', 'instrument-serif/instrument-serif-400-italic.ttf'],
  anton: ['anton/anton-400-normal.ttf'],
  playfair: ['playfair-display/playfair-display-700-normal.ttf', 'playfair-display/playfair-display-900-normal.ttf', 'playfair-display/playfair-display-400-italic.ttf'],
  plex: ['ibm-plex-mono/ibm-plex-mono-400-normal.ttf', 'ibm-plex-mono/ibm-plex-mono-600-normal.ttf'],
  space: ['space-grotesk/space-grotesk-500-normal.ttf', 'space-grotesk/space-grotesk-700-normal.ttf'],
  bricolage: ['bricolage-grotesque/bricolage-grotesque-600-normal.ttf', 'bricolage-grotesque/bricolage-grotesque-800-normal.ttf'],
  caveat: ['caveat/caveat-600-normal.ttf', 'caveat/caveat-700-normal.ttf'],
  marker: ['permanent-marker/permanent-marker-400-normal.ttf'],
  cormorant: ['cormorant-garamond/cormorant-garamond-600-normal.ttf', 'cormorant-garamond/cormorant-garamond-500-italic.ttf'],
  bebas: ['bebas-neue/bebas-neue-400-normal.ttf'],
  jet: ['jetbrains-mono/jetbrains-mono-500-normal.ttf', 'jetbrains-mono/jetbrains-mono-700-normal.ttf'],
  dmserif: ['dm-serif-display/dm-serif-display-400-normal.ttf', 'dm-serif-display/dm-serif-display-400-italic.ttf'],
  archivo: ['archivo-black/archivo-black-400-normal.ttf'],
};

/** Colours every graphic expects, filled in from a few look colours. */
function palette(c: { bg: string; bg2: string; fg: string; muted: string; line: string; card: string; accent: string; accent2: string; accent3: string; accent4?: string; accent5?: string; ink?: string }): Record<string, string> {
  return {
    ...c, accent4: c.accent4 ?? c.accent, accent5: c.accent5 ?? c.accent3,
    skin: '#f0b48e', cell: '#fde0e6', nucleus: '#9b4fb5', pathogen: c.accent, ink: c.ink ?? (c.bg),
  };
}

export const LOOKS: Record<string, Look> = {
  editorial: {
    id: 'editorial', name: 'Editorial paper', use: 'essays, ideas, how-tos, business, culture: warm paper, serif headlines, a terracotta accent',
    dark: false, bg: ['#f6efe4', '#ece2d2'], backdrop: 'paper', numerals: true, finish: { grain: 0.06, vignette: 0.18 },
    colors: palette({ bg: '#f3ebdf', bg2: '#e9dfcf', fg: '#1f1a16', muted: '#7a6f63', line: '#d8ccb8', card: '#fffaf2', accent: '#d65f35', accent2: '#c2410c', accent3: '#2f6f6a', accent4: '#8a5a9b', ink: '#1f1a16' }),
    type: { display: 'Fraunces', body: 'Inter', accent: 'Instrument Serif', mono: 'IBM Plex Mono', headWeight: 800, accentItalic: true },
    fonts: [...F.fraunces, ...F.inter, ...F.instrument, ...F.plex],
  },
  noir: {
    id: 'noir', name: 'Eclipse noir', use: 'dramatic reveals, trailers, bold claims, AI and tech announcements: black, a burning ring of light, condensed caps with an italic serif',
    dark: true, bg: ['#0b0908', '#000000'], backdrop: 'eclipse', finish: { grain: 0.05, vignette: 0.55 },
    colors: palette({ bg: '#050404', bg2: '#140d09', fg: '#f6efe6', muted: '#9c8f84', line: '#2b211b', card: '#120c09', accent: '#ff7a1a', accent2: '#ffb347', accent3: '#ff4d2e', accent4: '#ffd9a0', ink: '#000000' }),
    type: { display: 'Anton', body: 'Inter', accent: 'Instrument Serif', mono: 'JetBrains Mono', headWeight: 400, upper: true, tracking: 0.01, accentItalic: true, headColor: 'linear(90, #ffffff, #e9dccb 55%, #a8988a)' },
    fonts: [...F.anton, ...F.inter, ...F.instrument, ...F.jet],
  },
  archive: {
    id: 'archive', name: 'Archive documentary', use: 'history, biographies, true stories, war, old places, documentaries: film grain, sepia dark, serif titles, typewriter dates',
    dark: true, bg: ['#1d1812', '#0e0b08'], backdrop: 'film', finish: { grain: 0.1, vignette: 0.65, animated: true },
    colors: palette({ bg: '#16120d', bg2: '#251d14', fg: '#efe5cf', muted: '#a8977a', line: '#3a2e20', card: '#221a12', accent: '#c9a227', accent2: '#d9b45a', accent3: '#b5452f', accent4: '#8fa3a8', ink: '#0e0b08' }),
    type: { display: 'Playfair Display', body: 'Inter', accent: 'Playfair Display', mono: 'IBM Plex Mono', headWeight: 900, accentItalic: true },
    fonts: [...F.playfair, ...F.inter, ...F.plex],
  },
  swiss: {
    id: 'swiss', name: 'Swiss grid', use: 'data, economics, design, clear step-by-step explainers: white, a strict grid, heavy grotesk, one red',
    dark: false, bg: ['#f4f4f0', '#ebebe6'], backdrop: 'grid', numerals: true, finish: { grain: 0.03, vignette: 0 },
    colors: palette({ bg: '#f2f2ee', bg2: '#e6e6e0', fg: '#111111', muted: '#6b6b6b', line: '#d0d0ca', card: '#ffffff', accent: '#e63022', accent2: '#e63022', accent3: '#1f4fd1', accent4: '#111111', ink: '#111111' }),
    type: { display: 'Inter', body: 'Inter', accent: 'DM Serif Display', mono: 'JetBrains Mono', headWeight: 800, tracking: -0.02, accentItalic: true },
    fonts: [...F.inter, ...F.dmserif, ...F.jet],
  },
  aurora: {
    id: 'aurora', name: 'Aurora mesh', use: 'software, startups, product launches, future tech, space: deep night with slow colour mesh, geometric grotesk',
    dark: true, bg: ['#0c0d1c', '#05060d'], backdrop: 'mesh', finish: { grain: 0.04, vignette: 0.35 },
    colors: palette({ bg: '#080914', bg2: '#11132a', fg: '#f3f2ff', muted: '#9a9cc0', line: '#25284a', card: '#12142a', accent: '#8b5cf6', accent2: '#22d3ee', accent3: '#f472b6', accent4: '#a3e635', ink: '#05060d' }),
    type: { display: 'Space Grotesk', body: 'Inter', accent: 'Instrument Serif', mono: 'JetBrains Mono', headWeight: 700, tracking: -0.01, accentItalic: true },
    fonts: [...F.space, ...F.inter, ...F.instrument, ...F.jet],
  },
  blueprint: {
    id: 'blueprint', name: 'Blueprint', use: 'engineering, machines, how things are built, physics: drafting blue, grid, technical type',
    dark: true, bg: ['#114577', '#0b3460'], backdrop: 'blueprint', finish: { grain: 0.04, vignette: 0.3 },
    colors: palette({ bg: '#0e3d6c', bg2: '#13508a', fg: '#eef6ff', muted: '#a9c6e6', line: '#3b70a6', card: '#0f4a80', accent: '#ffd166', accent2: '#ffd166', accent3: '#7ee8fa', accent4: '#ff8fa3', ink: '#082a4d' }),
    type: { display: 'Space Grotesk', body: 'Space Grotesk', accent: 'JetBrains Mono', mono: 'JetBrains Mono', headWeight: 700, upper: true, tracking: 0.04 },
    fonts: [...F.space, ...F.jet],
  },
  impact: {
    id: 'impact', name: 'Impact promo', use: 'promos, ads, sales, sports, hype, countdowns: black and electric yellow, huge condensed caps, rays',
    dark: true, bg: ['#141414', '#060606'], backdrop: 'sunburst', finish: { grain: 0.04, vignette: 0.4 },
    colors: palette({ bg: '#0b0b0b', bg2: '#1a1a1a', fg: '#ffffff', muted: '#a3a3a3', line: '#2c2c2c', card: '#161616', accent: '#ffe100', accent2: '#ffe100', accent3: '#ff2d55', accent4: '#00e5ff', ink: '#000000' }),
    type: { display: 'Anton', body: 'Inter', accent: 'Archivo Black', mono: 'JetBrains Mono', headWeight: 400, upper: true, tracking: 0.01 },
    fonts: [...F.anton, ...F.inter, ...F.archivo, ...F.jet],
  },
  storybook: {
    id: 'storybook', name: 'Storybook horizon', use: 'stories, kids, nature, travel, stick-figure tales, gentle explainers: a flat sky over rolling hills, rounded type',
    dark: false, bg: ['#ffd9b8', '#fff3e3'], backdrop: 'horizon', finish: { grain: 0.04, vignette: 0.12 },
    colors: palette({ bg: '#fff1e0', bg2: '#ffd8b5', fg: '#2b2340', muted: '#7a6a8a', line: '#e9c9a8', card: '#fffaf3', accent: '#ff6b5b', accent2: '#ffb000', accent3: '#2bb3a3', accent4: '#7b61ff', accent5: '#64c466', ink: '#2b2340' }),
    type: { display: 'Bricolage Grotesque', body: 'Bricolage Grotesque', accent: 'Instrument Serif', mono: 'JetBrains Mono', headWeight: 800, accentItalic: true },
    fonts: [...F.bricolage, ...F.instrument, ...F.jet],
  },
  chalk: {
    id: 'chalk', name: 'Chalkboard', use: 'teaching, maths, school subjects, lectures, study tips: a green board, chalk handwriting',
    dark: true, bg: ['#2b3b33', '#1d2a24'], backdrop: 'chalk', finish: { grain: 0.08, vignette: 0.45 },
    colors: palette({ bg: '#23332b', bg2: '#2e4238', fg: '#f3f1e7', muted: '#b9c4b6', line: '#4a5f53', card: '#2a3c33', accent: '#ffd76a', accent2: '#ffd76a', accent3: '#8fd3ff', accent4: '#ff9db0', accent5: '#b8f28c', ink: '#1d2a24' }),
    type: { display: 'Caveat', body: 'Caveat', accent: 'Permanent Marker', mono: 'JetBrains Mono', headWeight: 700 },
    fonts: [...F.caveat, ...F.marker, ...F.jet],
  },
  luxe: {
    id: 'luxe', name: 'Luxe stage', use: 'luxury, fashion, perfume, awards, premium brands, art: black stage, a soft spotlight, gold, classical serif',
    dark: true, bg: ['#121010', '#030303'], backdrop: 'spotlight', finish: { grain: 0.04, vignette: 0.6 },
    colors: palette({ bg: '#070606', bg2: '#16120e', fg: '#f6eddb', muted: '#a8998a', line: '#2e261d', card: '#120f0c', accent: '#d4af37', accent2: '#e8c766', accent3: '#c47f5a', accent4: '#e9dfcf', ink: '#030303' }),
    type: { display: 'Cormorant Garamond', body: 'Inter', accent: 'Cormorant Garamond', mono: 'IBM Plex Mono', headWeight: 600, tracking: 0.02, accentItalic: true, headColor: 'linear(90, #fff6df, #e8c766 60%, #b8902f)' },
    fonts: [...F.cormorant, ...F.inter, ...F.plex],
  },
  pastel: {
    id: 'pastel', name: 'Soft pastel', use: 'health, wellness, psychology, food, lifestyle, gentle science: light cream with soft colour clouds, elegant serif',
    dark: false, bg: ['#fdf8f3', '#f6eee6'], backdrop: 'mesh', finish: { grain: 0.04, vignette: 0.1 },
    colors: palette({ bg: '#fbf6f0', bg2: '#f3e9df', fg: '#2a2433', muted: '#7b7287', line: '#e6dacd', card: '#ffffff', accent: '#f08a7e', accent2: '#e7a83e', accent3: '#5fb7a6', accent4: '#a78bfa', accent5: '#8cc084', ink: '#2a2433' }),
    type: { display: 'DM Serif Display', body: 'Inter', accent: 'DM Serif Display', mono: 'JetBrains Mono', headWeight: 400, accentItalic: true },
    fonts: [...F.dmserif, ...F.inter, ...F.jet],
  },
  terminal: {
    id: 'terminal', name: 'Terminal', use: 'programming, hacking, AI internals, developer tools, security: near-black, a dot field, monospace and phosphor green',
    dark: true, bg: ['#0b120e', '#050806'], backdrop: 'dots', finish: { grain: 0.05, vignette: 0.45 },
    colors: palette({ bg: '#070b09', bg2: '#0e1712', fg: '#dcffe7', muted: '#7fa58d', line: '#1c2e23', card: '#0c1510', accent: '#39ff88', accent2: '#39ff88', accent3: '#4cc9ff', accent4: '#ff5c8a', ink: '#050806' }),
    type: { display: 'JetBrains Mono', body: 'Inter', accent: 'JetBrains Mono', mono: 'JetBrains Mono', headWeight: 700, tracking: -0.01 },
    fonts: [...F.jet, ...F.inter],
  },
};

/** The original palettes stay available as looks (system font, floating orbs). */
for (const p of Object.values(PALETTES)) {
  if (LOOKS[p.id]) continue;
  LOOKS[p.id] = {
    id: p.id, name: p.name, use: 'the classic AnimaGen explainer look', dark: p.dark, bg: p.bgGradient, colors: p.colors, backdrop: 'orbs',
    finish: { grain: 0, vignette: 0 }, fonts: [],
    type: { display: 'Segoe UI', body: 'Segoe UI', accent: 'Segoe UI', mono: 'Consolas', headWeight: 750 },
  };
}

export const NEW_LOOKS = ['editorial', 'noir', 'archive', 'swiss', 'aurora', 'blueprint', 'impact', 'storybook', 'chalk', 'luxe', 'pastel', 'terminal'];

const TOPICS: [RegExp, string[]][] = [
  [/\b(history|histor|war|ancient|empire|king|queen|biograph|documentar|century|revolution|true story|mystery|crime|archive|old)\b/i, ['archive', 'editorial', 'noir']],
  [/\b(code|coding|program|software|developer|api|hack|cyber|security|linux|terminal|python|javascript|algorithm|database)\b/i, ['terminal', 'aurora', 'blueprint']],
  [/\b(launch|product|promo|sale|ad|brand|offer|hype|sport|game|trailer|announce|startup)\b/i, ['impact', 'noir', 'aurora']],
  [/\b(space|planet|star|galaxy|black hole|universe|quantum|future|ai|robot)\b/i, ['noir', 'aurora', 'blueprint']],
  [/\b(engine|machine|engineer|build|bridge|physics|mechanic|electric|circuit|car|plane)\b/i, ['blueprint', 'swiss', 'aurora']],
  [/\b(health|sleep|food|diet|wellness|mind|psycholog|emotion|body|habit|yoga|skin)\b/i, ['pastel', 'editorial', 'storybook']],
  [/\b(kid|child|story|tale|animal|nature|forest|ocean|travel|adventure|stick)\b/i, ['storybook', 'pastel', 'chalk']],
  [/\b(math|maths|equation|school|exam|study|lesson|teach|learn|grammar|calculus|algebra)\b/i, ['chalk', 'swiss', 'editorial']],
  [/\b(money|finance|econom|market|stock|business|data|statistic|chart|invest)\b/i, ['swiss', 'editorial', 'aurora']],
  [/\b(luxury|fashion|perfume|watch|jewel|art|award|premium|wine)\b/i, ['luxe', 'noir', 'editorial']],
];

function hash(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

/** The look for a video: an explicit choice, the writer's `plan.look`, or the topic's best match not used lately. */
export function chooseLook(choice: string | undefined, planLook: string | undefined, topic: string, recent: string[] = []): Look {
  if (choice && choice !== 'auto' && LOOKS[choice]) return LOOKS[choice];
  if (planLook && LOOKS[planLook]) return LOOKS[planLook];
  const fits = TOPICS.filter(([re]) => re.test(topic)).flatMap(([, ids]) => ids);
  const pool = [...new Set([...fits, ...NEW_LOOKS])];
  const avoid = new Set(recent.slice(0, 4));
  const fresh = pool.filter((id) => !avoid.has(id));
  const list = fits.filter((id) => !avoid.has(id)).length ? fits.filter((id) => !avoid.has(id)) : fresh.length ? fresh : pool;
  // Best topic fit first, with a little variety between equally good fits.
  const top = list.slice(0, fits.length ? 2 : list.length);
  return LOOKS[top[hash(topic) % top.length]];
}

/** Design tokens for a look: colours, font families and title styling. */
export function lookTokens(l: Look): Record<string, unknown> {
  const color: Record<string, unknown> = { $type: 'color' };
  for (const [k, v] of Object.entries(l.colors)) color[k] = { $value: v };
  return {
    color,
    type: {
      family: {
        display: { $type: 'fontFamily', $value: l.type.display },
        body: { $type: 'fontFamily', $value: l.type.body },
        accent: { $type: 'fontFamily', $value: l.type.accent },
        mono: { $type: 'fontFamily', $value: l.type.mono },
      },
    },
  };
}

/** The look stored on a generated project (falls back to the palette option). */
export function lookOf(p: Project): Look {
  const g = (p.extensions as { generator?: { options?: { look?: string; palette?: string } } } | undefined)?.generator;
  return LOOKS[g?.options?.look ?? ''] ?? LOOKS[g?.options?.palette ?? ''] ?? LOOKS.vivid;
}

// ── Backdrops ────────────────────────────────────────────────────────────────────────────────
// Each draws behind the content, varies per scene (seeded by scene index and title) and keeps one
// slow living thing so no frame is dead. All are ordinary layers: the user can edit or delete them.

function rng(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r1 = (v: number) => Math.round(v * 10) / 10;

export function backdrop(b: Builder, l: Look, seed: number) {
  const { W, H, index } = b.c;
  const rnd = rng(seed * 31 + index * 7919 + 5);
  const D = Math.max(W, H);
  // Backdrop geometry is written around the frame centre.
  const push = (l2: Layer) => { b.layers.push({ anchor: 'center', ...l2, role: 'ambient' }); return l2.id; };
  const drift = (id: string, zoomTo = 1.06, dx = 0, dy = 0, at = 1) => b.motion('ambient.push', id, at, { zoomTo, dx: Math.round(dx), dy: Math.round(dy), ...(b.still < b.c.dur ? { dur: Math.max(10, b.still - at) } : {}) });
  const spin = (id: string, deg: number) => b.track(id, 'rotation', [[0, 0], [Math.max(10, b.still), deg]], '{motion.ease.softInOut}');
  const side = index % 2 ? -1 : 1;

  switch (l.backdrop) {
    case 'paper': {
      // A soft pool of light, two hairline rules and a page fold shadow.
      const glow = push({ id: b.id('pglow'), type: 'ellipse', anchor: 'center', props: { x: Math.round(side * W * 0.18), y: Math.round(-H * 0.2), w: Math.round(D * 1.1), h: Math.round(D * 0.8), fill: 'radial(#ffffff/55, #ffffff/0)' } });
      drift(glow, 1.05, side * -40, 20);
      const m = Math.round(H * 0.075);
      for (const [k, y] of [[0, -H / 2 + m], [1, H / 2 - m]] as [number, number][]) {
        const id = push({ id: b.id(`rule${k}`), type: 'path', props: { d: `M${-W / 2 + m},${r1(y)} L${W / 2 - m},${r1(y)}`, stroke: '{color.line}', strokeWidth: 2, fill: 'none', trim: 0 } });
        b.track(id, 'trim', [[2 + k * 4, 0], [26 + k * 4, 1]], '{motion.ease.softInOut}');
      }
      break;
    }
    case 'eclipse': {
      // A ring of light: a dark disc with a burning rim and a wide halo, slowly breathing.
      const R = D * (0.42 + rnd() * 0.12);
      const spots: [number, number][] = [[0, 0.62], [0.36 * side, 0.28], [-0.34 * side, -0.36], [0, -0.55]];
      const [fx, fy] = spots[index % spots.length];
      const g = b.id('eclipse');
      push({ id: g, type: 'group', anchor: 'center', props: { x: Math.round(fx * W), y: Math.round(fy * H) }, children: [
        { id: `${g}_halo`, type: 'ellipse', props: { w: Math.round(R * 2.6), h: Math.round(R * 2.6), fill: 'radial({color.accent}/0, {color.accent}/0 30%, {color.accent}/30 38%, {color.accent3}/10 55%, {color.accent}/0 100%)' } },
        { id: `${g}_rim`, type: 'ellipse', props: { w: Math.round(R * 1.06), h: Math.round(R * 1.06), fill: 'radial(#000000 0%, #000000 86%, {color.accent2} 93%, {color.accent}/60 96%, {color.accent}/0 100%)' }, effects: { glow: { color: '{color.accent}', blur: 60, opacity: 0.7, passes: 1 } } },
      ] } as Layer);
      drift(g, 1.08, -side * 30, -20);
      const t = Math.max(12, b.still);
      b.track(`${g}_halo`, 'opacity', [[0, 0.75], [Math.round(t / 2), 1], [t, 0.8]], '{motion.ease.softInOut}');
      break;
    }
    case 'mesh': {
      // Three or four large soft colour clouds drifting past each other.
      const cols = ['{color.accent}', '{color.accent2}', '{color.accent3}', '{color.accent4}'];
      const a = l.dark ? 28 : 34;
      for (let k = 0; k < 4; k++) {
        const s = D * (0.55 + rnd() * 0.35);
        const id = push({ id: b.id(`blob${k}`), type: 'ellipse', anchor: 'center', props: { x: Math.round((rnd() - 0.5) * W * 1.1), y: Math.round((rnd() - 0.5) * H * 1.1), w: Math.round(s), h: Math.round(s * (0.7 + rnd() * 0.4)), fill: `radial(${cols[(k + index) % 4]}/${a}, ${cols[(k + index) % 4]}/0)` } });
        drift(id, 1 + rnd() * 0.15, (rnd() - 0.5) * W * 0.25, (rnd() - 0.5) * H * 0.25, 1 + k * 2);
      }
      break;
    }
    case 'grid': {
      // A 12-column grid in hairlines and one solid red block that slides in.
      const cols = 12, gw = W / cols;
      let d = '';
      for (let i = 1; i < cols; i++) d += `M${r1(-W / 2 + i * gw)},${r1(-H / 2)} L${r1(-W / 2 + i * gw)},${r1(H / 2)} `;
      const grid = push({ id: b.id('grid'), type: 'path', props: { d, stroke: '{color.line}', strokeWidth: 1, fill: 'none', opacity: 0.55 } });
      b.track(grid, 'opacity', [[0, 0], [10, 0.55]], '{motion.ease.cruise}');
      const bw = Math.round(gw * (1 + (index % 3))), bh = Math.round(H * 0.012 * (2 + (index % 2)));
      const bar = push({ id: b.id('block'), type: 'rect', anchor: 'center', props: { x: Math.round(side * (W / 2 - bw / 2 - gw)), y: Math.round(H / 2 - H * 0.09), w: bw, h: bh, fill: '{color.accent}' } });
      b.track(bar, 'scaleX', [[4, 0], [16, 1]], '{motion.ease.enter}');
      break;
    }
    case 'film': {
      // A warm projector light that flickers a little, and dust that drifts through it.
      const light = push({ id: b.id('beam'), type: 'ellipse', anchor: 'center', props: { x: Math.round(side * W * 0.12), y: Math.round(-H * 0.12), w: Math.round(D * 1.25), h: Math.round(D * 0.95), fill: 'radial({color.accent2}/22, {color.accent2}/0)' } });
      const t = Math.max(12, b.still), keys: [number, number][] = [];
      for (let f = 0; f <= t; f += 7) keys.push([f, +(0.82 + rnd() * 0.18).toFixed(2)]);
      b.track(light, 'opacity', keys, '{motion.ease.cruise}');
      drift(light, 1.05, side * -30, 0);
      for (let i = 0; i < 7; i++) {
        const s = Math.round(b.U * (0.003 + rnd() * 0.006));
        const id = push({ id: b.id(`dust${i}`), type: 'ellipse', anchor: 'center', props: { x: Math.round((rnd() - 0.5) * W), y: Math.round((rnd() - 0.5) * H), w: s, h: s, fill: '{color.fg}', opacity: +(0.12 + rnd() * 0.2).toFixed(2) } });
        drift(id, 1, (rnd() - 0.5) * 80, -30 - rnd() * 60, i * 3);
      }
      break;
    }
    case 'blueprint': {
      const minor = Math.round(b.U * 0.04), major = minor * 5;
      let d1 = '', d2 = '';
      for (let x = -Math.ceil(W / 2 / minor) * minor; x <= W / 2; x += minor) (x % major === 0 ? (d2 += `M${x},${-H / 2} L${x},${H / 2} `) : (d1 += `M${x},${-H / 2} L${x},${H / 2} `));
      for (let y = -Math.ceil(H / 2 / minor) * minor; y <= H / 2; y += minor) (y % major === 0 ? (d2 += `M${-W / 2},${y} L${W / 2},${y} `) : (d1 += `M${-W / 2},${y} L${W / 2},${y} `));
      const g = b.id('bpg');
      push({ id: g, type: 'group', anchor: 'center', props: { x: 0, y: 0 }, children: [
        { id: `${g}_mi`, type: 'path', props: { d: d1, stroke: '#ffffff', strokeWidth: 1, fill: 'none', opacity: 0.07 } },
        { id: `${g}_ma`, type: 'path', props: { d: d2, stroke: '#ffffff', strokeWidth: 1.5, fill: 'none', opacity: 0.14 } },
      ] } as Layer);
      drift(g, 1.04, side * 20, 10);
      break;
    }
    case 'chalk': {
      // Old smudges of wiped chalk; a fresh smear drifts slowly.
      for (let k = 0; k < 3; k++) {
        const s = D * (0.3 + rnd() * 0.3);
        const id = push({ id: b.id(`smudge${k}`), type: 'ellipse', anchor: 'center', props: { x: Math.round((rnd() - 0.5) * W), y: Math.round((rnd() - 0.5) * H), w: Math.round(s * 1.6), h: Math.round(s * 0.6), rotation: Math.round((rnd() - 0.5) * 30), fill: 'radial(#ffffff/9, #ffffff/0)' } });
        drift(id, 1.03, (rnd() - 0.5) * 40, 0, 1 + k * 3);
      }
      break;
    }
    case 'sunburst': {
      // Rays from a point behind the hero, turning slowly; a hot core.
      const n = 18, R = D * 1.1;
      let d = '';
      for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI * 2, a1 = a0 + Math.PI / n; d += `M0,0 L${r1(Math.cos(a0) * R)},${r1(Math.sin(a0) * R)} L${r1(Math.cos(a1) * R)},${r1(Math.sin(a1) * R)} Z `; }
      const rays = push({ id: b.id('rays'), type: 'path', anchor: 'center', props: { x: 0, y: Math.round(H * 0.05), d, fill: '{color.fg}', opacity: 0.045 } });
      spin(rays, side * 14);
      push({ id: b.id('core'), type: 'ellipse', anchor: 'center', props: { x: 0, y: Math.round(H * 0.05), w: Math.round(D * 0.9), h: Math.round(D * 0.9), fill: 'radial({color.accent}/22, {color.accent}/0)' } });
      break;
    }
    case 'spotlight': {
      // A cone of light from above onto a faint floor glow.
      const cone = push({ id: b.id('cone'), type: 'path', anchor: 'center', props: { x: Math.round(side * W * 0.08), y: 0, d: `M${r1(-W * 0.05)},${r1(-H * 0.6)} L${r1(W * 0.05)},${r1(-H * 0.6)} L${r1(W * 0.34)},${r1(H * 0.6)} L${r1(-W * 0.34)},${r1(H * 0.6)} Z`, fill: 'linear(90, #ffffff/14, #ffffff/0)' } });
      drift(cone, 1.02, -side * 30, 0);
      push({ id: b.id('floor'), type: 'ellipse', anchor: 'center', props: { x: 0, y: Math.round(H * 0.42), w: Math.round(W * 0.9), h: Math.round(H * 0.22), fill: 'radial({color.accent}/18, {color.accent}/0)' } });
      break;
    }
    case 'horizon': {
      // A flat sky: a big low sun, two layers of hills and a few clouds that drift across.
      // A low sun half set behind the hills, out of the content's way.
      const sun = b.id('sun'), sr = Math.round(b.U * 0.13);
      push({ id: sun, type: 'group', props: { x: Math.round(side * W * 0.36), y: Math.round(H * 0.3) }, children: [
        { id: `${sun}_halo`, type: 'ellipse', props: { w: sr * 4, h: sr * 4, fill: 'radial({color.accent2}/35, {color.accent2}/0)' } },
        { id: `${sun}_disc`, type: 'ellipse', props: { w: sr * 2, h: sr * 2, fill: '{color.accent2}', opacity: 0.85 } },
      ] } as Layer);
      drift(sun, 1, 0, -24);
      const hill = (k: number, yb: number, amp: number, col: string, op: number) => {
        const pts: string[] = []; const seg = 6;
        for (let i = 0; i <= seg; i++) { const x = -W / 2 - 40 + (i / seg) * (W + 80); pts.push(`${r1(x)},${r1(H / 2 - yb - Math.sin(i * 1.3 + rnd() * 2) * amp)}`); }
        return push({ id: b.id(`hill${k}`), type: 'path', props: { d: `M${-W / 2 - 40},${H / 2 + 10} L${pts.join(' L')} L${W / 2 + 40},${H / 2 + 10} Z`, fill: col, opacity: op } });
      };
      drift(hill(0, H * 0.2, H * 0.05, '{color.accent3}', 0.28), 1.02, side * 20, 0);
      drift(hill(1, H * 0.1, H * 0.04, '{color.accent3}', 0.45), 1.03, side * 35, 0);
      for (let k = 0; k < 3; k++) {
        const w = Math.round(b.U * (0.16 + rnd() * 0.1));
        const id = push({ id: b.id(`cloud${k}`), type: 'rect', anchor: 'center', props: { x: Math.round((rnd() - 0.5) * W), y: Math.round(-H * (0.22 + rnd() * 0.18)), w, h: Math.round(w * 0.28), radius: Math.round(w * 0.14), fill: '#ffffff', opacity: 0.55 } });
        drift(id, 1, side * (60 + rnd() * 60), 0, k * 2);
      }
      break;
    }
    case 'dots': {
      // A dot field (one path) with a soft accent glow passing under it.
      const step = Math.round(b.U * 0.045), rr = Math.max(1.2, b.U * 0.0022);
      let d = '';
      for (let y = -Math.floor(H / 2 / step) * step; y <= H / 2; y += step) for (let x = -Math.floor(W / 2 / step) * step; x <= W / 2; x += step) d += `M${x + rr},${y} A${rr},${rr} 0 1 0 ${x - rr},${y} A${rr},${rr} 0 1 0 ${x + rr},${y} `;
      push({ id: b.id('dots'), type: 'path', props: { d, fill: '{color.fg}', opacity: 0.09 } });
      const glow = push({ id: b.id('dglow'), type: 'ellipse', anchor: 'center', props: { x: Math.round(-side * W * 0.3), y: Math.round(H * 0.1), w: Math.round(D * 0.7), h: Math.round(D * 0.7), fill: 'radial({color.accent}/16, {color.accent}/0)' } });
      drift(glow, 1.1, side * W * 0.35, -H * 0.1);
      break;
    }
    default: break;
  }

  if (l.numerals && b.c.scene.layout !== 'ending' && !b.c.scene.outro) {
    // The scene number, huge and outlined, bleeding off one edge.
    const n = String(index + 1).padStart(2, '0');
    const sz = Math.round(H * 0.62);
    const id = push({ id: b.id('numeral'), type: 'text', anchor: 'center', props: { x: Math.round(side * (W / 2 - sz * 0.45)), y: Math.round(-H * 0.12), text: n, size: sz, weight: l.type.headWeight, font: '{type.family.display}', color: 'transparent', stroke: '{color.line}', strokeWidth: 3, opacity: 0.9 } });
    drift(id, 1.04, -side * 40, 0, 2);
  }
}

/** Scene background for a look. */
export function lookBackground(l: Look): { gradient: 'radial' | 'linear'; stops: [number, string][]; angle?: number } {
  if (l.backdrop === 'horizon') return { gradient: 'linear', angle: 90, stops: [[0, '{color.bg2}'], [1, '{color.bg}']] };
  return { gradient: 'radial', stops: [[0, '{color.bg2}'], [1, '{color.bg}']] };
}
