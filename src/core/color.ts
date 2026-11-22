// Minimal color parsing and interpolation (hex, rgb(a), a few names).
export type RGBA = [number, number, number, number];

const NAMES: Record<string, RGBA> = {
  black: [0, 0, 0, 1], white: [255, 255, 255, 1], transparent: [0, 0, 0, 0],
  red: [255, 0, 0, 1], green: [0, 128, 0, 1], blue: [0, 0, 255, 1],
};

export function parseColor(c: string): RGBA | null {
  const s = c.trim().toLowerCase();
  if (NAMES[s]) return NAMES[s];
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  return null;
}

export function formatColor([r, g, b, a]: RGBA): string {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(4)})`;
}

export function lerpColor(a: string, b: string, u: number): string {
  const ca = parseColor(a), cb = parseColor(b);
  if (!ca || !cb) return u < 0.5 ? a : b;
  return formatColor([0, 1, 2, 3].map((i) => ca[i] + (cb[i] - ca[i]) * u) as RGBA);
}

export function withAlpha(c: string, alpha: number): string {
  const p = parseColor(c);
  if (!p) return c;
  return formatColor([p[0], p[1], p[2], p[3] * alpha]);
}

/** WCAG relative luminance. */
export function luminance(c: string): number | null {
  const p = parseColor(c);
  if (!p) return null;
  const ch = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(p[0]) + 0.7152 * ch(p[1]) + 0.0722 * ch(p[2]);
}

export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a), lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function isColorString(v: unknown): v is string {
  return typeof v === 'string' && parseColor(v) !== null;
}
