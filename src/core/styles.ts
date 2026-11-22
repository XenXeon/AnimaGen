// Style kits: restyle a whole video without touching its scenes. Every kit is a
// pure pass over the finished RGBA frame, so the exporter (after motion blur)
// and the browser preview produce the same look. Patterns (dither, halftone,
// grain) are anchored to the frame and seeded, so they never shimmer unless a
// kit asks for animated grain.
import { parseColor } from './color.js';

export type Pixels = Uint8ClampedArray | Uint8Array;
export interface StyleSpec { kit: string; params?: Record<string, unknown> }
export interface StyleParamDef { type: 'number' | 'color' | 'enum' | 'colors' | 'boolean'; default: unknown; min?: number; max?: number; options?: string[]; description?: string }
export interface StyleKit {
  id: string;
  description: string;
  params: Record<string, StyleParamDef>;
  apply(px: Pixels, w: number, h: number, p: Record<string, unknown>, frame: number): void;
}

const rgb = (c: unknown, d: [number, number, number]): [number, number, number] => {
  const v = typeof c === 'string' ? parseColor(c) : null;
  return v ? [v[0], v[1], v[2]] : d;
};
const n = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Deterministic hash noise in [0,1) for (x, y, seed). */
function hash(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

function finish(px: Pixels, w: number, h: number, p: Record<string, unknown>, frame: number) {
  const grain = n(p.grain, 0), vig = n(p.vignette, 0);
  if (!grain && !vig) return;
  const seed = p.grainAnimated ? frame | 0 : 7;
  const cx = w / 2, cy = h / 2, rmax = Math.hypot(cx, cy);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let k = 1;
    if (vig) { const r = Math.hypot(x - cx, y - cy) / rmax; k *= 1 - vig * r * r; }
    const g = grain ? (hash(x, y, seed) - 0.5) * grain * 255 : 0;
    px[i] = px[i] * k + g; px[i + 1] = px[i + 1] * k + g; px[i + 2] = px[i + 2] * k + g;
  }
}

// 5x7 bitmap glyphs for the ASCII ramp (no font dependency, identical everywhere).
const GLYPHS: Record<string, string[]> = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#..##', '...##', '.....'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.####'],
};
const RAMP = [' ', '.', ':', '-', '=', '+', '*', '#', '%', '@'];

export const KITS: Record<string, StyleKit> = {
  flat: {
    id: 'flat', description: 'No restyle (the scene as designed). Finishing grain/vignette still apply.',
    params: { grain: { type: 'number', default: 0, min: 0, max: 0.3 }, vignette: { type: 'number', default: 0, min: 0, max: 0.8 }, grainAnimated: { type: 'boolean', default: true } },
    apply: finish,
  },

  pixel: {
    id: 'pixel', description: '16-bit pixel art: low internal resolution, limited palette, stable ordered dither, crisp upscale.',
    params: {
      width: { type: 'number', default: 384, min: 64, max: 960, description: 'internal pixels across' },
      levels: { type: 'number', default: 6, min: 2, max: 16, description: 'colour levels per channel' },
      dither: { type: 'number', default: 0.9, min: 0, max: 2 },
      grain: { type: 'number', default: 0 }, vignette: { type: 'number', default: 0 },
    },
    apply(px, w, h, p, frame) {
      const lw = Math.max(8, Math.round(n(p.width, 384))), cell = w / lw;
      const lh = Math.max(8, Math.round(h / cell));
      const levels = Math.max(2, Math.round(n(p.levels, 6))), dith = n(p.dither, 0.9);
      const step = 255 / (levels - 1);
      const avg = new Float32Array(lw * lh * 3);
      // Box-filter downsample (area average) so edges keep their anti-aliased colour before quantizing.
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
        const x0 = Math.floor(x * cell), x1 = Math.min(w, Math.floor((x + 1) * cell)), y0 = Math.floor((y * h) / lh), y1 = Math.min(h, Math.floor(((y + 1) * h) / lh));
        let r = 0, g = 0, b = 0, c = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * w + xx) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; c++; }
        const o = (y * lw + x) * 3;
        avg[o] = r / c; avg[o + 1] = g / c; avg[o + 2] = b / c;
      }
      // Dither only where there is detail: pixel artists dither gradients and edges, never flat fills.
      const small = new Float32Array(lw * lh * 3);
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
        const o = (y * lw + x) * 3;
        let contrast = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = Math.min(lw - 1, Math.max(0, x + dx)), ny = Math.min(lh - 1, Math.max(0, y + dy)), q = (ny * lw + nx) * 3;
          contrast = Math.max(contrast, Math.abs(avg[q] - avg[o]), Math.abs(avg[q + 1] - avg[o + 1]), Math.abs(avg[q + 2] - avg[o + 2]));
        }
        const d = BAYER4[(y & 3) * 4 + (x & 3)] * step * dith * clamp01(contrast / (step * 0.5));
        for (let k = 0; k < 3; k++) small[o + k] = Math.round(clamp01((avg[o + k] + d) / 255) * (levels - 1)) * step;
      }
      for (let y = 0; y < h; y++) {
        const sy = Math.min(lh - 1, Math.floor((y * lh) / h));
        for (let x = 0; x < w; x++) {
          const o = (sy * lw + Math.min(lw - 1, Math.floor(x / cell))) * 3, i = (y * w + x) * 4;
          px[i] = small[o]; px[i + 1] = small[o + 1]; px[i + 2] = small[o + 2];
        }
      }
      finish(px, w, h, p, frame);
    },
  },

  riso: {
    id: 'riso', description: 'Risograph print: two spot inks as rotated halftone screens, misregistered, multiplied on paper with grain.',
    params: {
      inkA: { type: 'color', default: '#ff48b0', description: 'absorbs green (fluorescent pink)' },
      inkB: { type: 'color', default: '#0078bf', description: 'absorbs red (blue)' },
      paper: { type: 'color', default: '#f4eee2' },
      cell: { type: 'number', default: 0.006, min: 0.002, max: 0.03, description: 'halftone cell as a fraction of width' },
      misregister: { type: 'number', default: 0.0025, min: 0, max: 0.02, description: 'ink B offset as a fraction of width' },
      invert: { type: 'enum', default: 'auto', options: ['auto', 'on', 'off'], description: 'print bright elements as ink on paper (auto: when the scene background is dark)' },
      grain: { type: 'number', default: 0.06 }, vignette: { type: 'number', default: 0 },
    },
    apply(px, w, h, p, frame) {
      const A = rgb(p.inkA, [255, 72, 176]), B = rgb(p.inkB, [0, 120, 191]), P = rgb(p.paper, [244, 238, 226]);
      const inv = p.invert === 'on' || (p.invert !== 'off' && n(p._bgLum, 1) < 0.35);
      const cell = Math.max(2, n(p.cell, 0.006) * w), off = Math.round(n(p.misregister, 0.0025) * w);
      const src = new Uint8Array(px); // read from a copy (ink B samples offset pixels)
      const angA = (15 * Math.PI) / 180, angB = (75 * Math.PI) / 180;
      const ca = Math.cos(angA), sa = Math.sin(angA), cb = Math.cos(angB), sb = Math.sin(angB);
      const dot = (x: number, y: number, c: number, s: number, cov: number) => {
        // Rotated screen: distance to the nearest dot centre vs the radius that gives `cov` coverage.
        const u = (x * c + y * s) / cell, v = (-x * s + y * c) / cell;
        const du = u - Math.round(u), dv = v - Math.round(v);
        const d = Math.sqrt(du * du + dv * dv);
        const r = Math.sqrt(cov / Math.PI);
        return clamp01((r - d) * cell * 0.9 + 0.5); // ~1px anti-aliased dot edge
      };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const bx = Math.min(w - 1, Math.max(0, x - off)), by = Math.min(h - 1, Math.max(0, y + off));
        const j = (by * w + bx) * 4;
        // Normal: darkness becomes ink (pink takes green-darkness, blue takes red-darkness).
        // Inverted (dark designs): brightness becomes ink; warm -> pink, cool/white -> blue, white overprints both.
        const covA = (inv ? clamp01(src[i] / 255) : clamp01(1 - src[i + 1] / 255)) * 0.95;
        const covB = (inv ? clamp01(Math.max(src[j + 1], src[j + 2]) / 255) : clamp01(1 - src[j] / 255)) * 0.95;
        const a = dot(x, y, ca, sa, covA), b = dot(x, y, cb, sb, covB);
        for (let k = 0; k < 3; k++) {
          const inkA = 1 - a * (1 - A[k] / 255), inkB = 1 - b * (1 - B[k] / 255);
          px[i + k] = P[k] * inkA * inkB;
        }
      }
      finish(px, w, h, { grainAnimated: false, ...p }, frame);
    },
  },

  ascii: {
    id: 'ascii', description: 'ASCII terminal: brightness mapped to a character ramp drawn on a cell grid.',
    params: {
      cols: { type: 'number', default: 160, min: 40, max: 400, description: 'characters across' },
      color: { type: 'enum', default: 'source', options: ['source', 'mono'] },
      fg: { type: 'color', default: '#39ff88' }, bg: { type: 'color', default: '#050806' },
      grain: { type: 'number', default: 0 }, vignette: { type: 'number', default: 0.25 },
    },
    apply(px, w, h, p, frame) {
      const cols = Math.max(10, Math.round(n(p.cols, 160)));
      const cw = w / cols, ch = cw * 1.4; // 5x7 glyph aspect
      const rows = Math.max(1, Math.floor(h / ch));
      const FG = rgb(p.fg, [57, 255, 136]), BG = rgb(p.bg, [5, 8, 6]);
      const mono = p.color === 'mono';
      const src = new Uint8Array(px);
      for (let i = 0; i < px.length; i += 4) { px[i] = BG[0]; px[i + 1] = BG[1]; px[i + 2] = BG[2]; }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x0 = Math.floor(c * cw), x1 = Math.floor((c + 1) * cw), y0 = Math.floor(r * ch), y1 = Math.min(h, Math.floor((r + 1) * ch));
        let R = 0, G = 0, B = 0, k = 0;
        for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * w + x) * 4; R += src[i]; G += src[i + 1]; B += src[i + 2]; k++; }
        if (!k) continue;
        R /= k; G /= k; B /= k;
        const l = lum(R, G, B);
        const glyph = GLYPHS[RAMP[Math.min(RAMP.length - 1, Math.floor(l * RAMP.length))]];
        // Brighten source colour so dark-but-coloured cells still read.
        const m = Math.max(R, G, B, 1);
        const col = mono ? FG : [(R / m) * 255, (G / m) * 255, (B / m) * 255];
        const gx = (x1 - x0) / 6, gy = (y1 - y0) / 8;
        for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 5; xx++) {
          if (glyph[yy][xx] !== '#') continue;
          const px0 = Math.floor(x0 + (xx + 0.5) * gx), py0 = Math.floor(y0 + (yy + 0.5) * gy);
          const px1 = Math.max(px0 + 1, Math.floor(x0 + (xx + 1.5) * gx)), py1 = Math.max(py0 + 1, Math.floor(y0 + (yy + 1.5) * gy));
          for (let y = py0; y < py1 && y < h; y++) for (let x = px0; x < px1 && x < w; x++) {
            const i = (y * w + x) * 4; px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2];
          }
        }
      }
      finish(px, w, h, p, frame);
    },
  },

  blueprint: {
    id: 'blueprint', description: 'Technical blueprint: edges as white linework on blueprint blue with a drafting grid.',
    params: {
      bg: { type: 'color', default: '#123d6e' }, line: { type: 'color', default: '#e9f2ff' },
      grid: { type: 'number', default: 0.025, min: 0, max: 0.1, description: 'grid spacing as a fraction of width (0 = off)' },
      strength: { type: 'number', default: 2.2, min: 0.5, max: 6 },
      fill: { type: 'number', default: 0.12, min: 0, max: 0.6, description: 'faint fill of light shapes' },
      grain: { type: 'number', default: 0.03 }, vignette: { type: 'number', default: 0.2 },
    },
    apply(px, w, h, p, frame) {
      const BG = rgb(p.bg, [18, 61, 110]), LN = rgb(p.line, [233, 242, 255]);
      const L = new Float32Array(w * h);
      for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = lum(px[i], px[i + 1], px[i + 2]);
      const gs = n(p.grid, 0.025) * w, str = n(p.strength, 2.2), fill = n(p.fill, 0.12);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4;
        const xm = x > 0 ? j - 1 : j, xp = x < w - 1 ? j + 1 : j, ym = y > 0 ? j - w : j, yp = y < h - 1 ? j + w : j;
        const gx = L[xp] - L[xm] + 0.5 * (L[xp - (y > 0 ? w : 0)] - L[xm - (y > 0 ? w : 0)] + L[xp + (y < h - 1 ? w : 0)] - L[xm + (y < h - 1 ? w : 0)]);
        const gy = L[yp] - L[ym] + 0.5 * (L[yp - (x > 0 ? 1 : 0)] - L[ym - (x > 0 ? 1 : 0)] + L[yp + (x < w - 1 ? 1 : 0)] - L[ym + (x < w - 1 ? 1 : 0)]);
        let a = clamp01(Math.hypot(gx, gy) * str) + L[j] * fill;
        if (gs > 2) {
          const fx = x % gs, fy = y % gs;
          const major = (x % (gs * 5) < 1) || (y % (gs * 5) < 1);
          if (fx < 1 || fy < 1) a = Math.max(a, major ? 0.28 : 0.13);
        }
        a = clamp01(a);
        for (let k = 0; k < 3; k++) px[i + k] = BG[k] + (LN[k] - BG[k]) * a;
      }
      finish(px, w, h, { grainAnimated: false, ...p }, frame);
    },
  },

  ink: {
    id: 'ink', description: 'Ink silhouette: high-contrast ink on paper with a soft, slightly rough threshold edge.',
    params: {
      ink: { type: 'color', default: '#151312' }, paper: { type: 'color', default: '#f2ece0' },
      threshold: { type: 'number', default: 0.42, min: 0.05, max: 0.95 },
      softness: { type: 'number', default: 0.05, min: 0.005, max: 0.3 },
      roughness: { type: 'number', default: 0.06, min: 0, max: 0.3 },
      invert: { type: 'enum', default: 'auto', options: ['auto', 'on', 'off'], description: 'ink the bright elements on paper (auto: when the scene background is dark)' },
      grain: { type: 'number', default: 0.05 }, vignette: { type: 'number', default: 0.15 },
    },
    apply(px, w, h, p, frame) {
      const INK = rgb(p.ink, [21, 19, 18]), PAP = rgb(p.paper, [242, 236, 224]);
      const t = n(p.threshold, 0.42), s = n(p.softness, 0.05), rough = n(p.roughness, 0.06);
      const inv = p.invert === 'on' || (p.invert !== 'off' && n(p._bgLum, 1) < 0.35);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        // Inverted: anything bright OR vivid (HSV value, so pure red counts) prints as ink.
        let l = inv ? 1 - Math.max(px[i], px[i + 1], px[i + 2]) / 255 : lum(px[i], px[i + 1], px[i + 2]);
        l += (hash(x >> 1, y >> 1, 3) - 0.5) * rough;
        const a = clamp01((t + s - l) / (2 * s)); // 1 = ink
        for (let k = 0; k < 3; k++) px[i + k] = PAP[k] + (INK[k] - PAP[k]) * a;
      }
      finish(px, w, h, { grainAnimated: false, ...p }, frame);
    },
  },
};

/** Resolved parameters (kit defaults overlaid with the spec's params). */
export function styleParams(spec: StyleSpec): Record<string, unknown> {
  const kit = KITS[spec.kit];
  const out: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(kit?.params ?? {})) out[k] = d.default;
  return { ...out, ...(spec.params ?? {}) };
}

/** Applies a style kit to an RGBA buffer in place. Unknown kits are ignored. */
export function applyStyle(px: Pixels, w: number, h: number, spec: StyleSpec | undefined, frame: number) {
  if (!spec || !KITS[spec.kit]) return;
  KITS[spec.kit].apply(px, w, h, styleParams(spec), frame);
}
