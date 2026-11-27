// Text layout shared by renderer, lint and inspect. Needs only a width
// measurer. With glyph outlines (core/fonts.ts) the widths come from the font
// file itself, so Node and the browser lay text out identically.
import { specOf, type FontSpec, type GlyphText } from './fonts.js';

export interface Measurer { measure(text: string, spec: FontSpec): number }

export interface TextUnit { text: string; x: number; w: number; line: number }
export interface TextLine { text: string; x: number; y: number; w: number; start: number }
export interface TextLayout {
  font: string;
  spec: FontSpec;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  lines: TextLine[];
  words: TextUnit[];
  letters: TextUnit[];
  width: number;
  height: number;
}

/**
 * The text to show. Counters: a numeric `count` (animatable) formatted with
 * `format` ("{n}%", "{n} trillion") and `decimals`, grouped with commas.
 */
export function textOf(p: Record<string, unknown>): string {
  if (typeof p.count === 'number' && typeof p.format === 'string') {
    const d = Number(p.decimals ?? 0);
    const n = p.count.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    return p.format.replace('[n]', n);
  }
  // `case: "upper"` is a style: the text stays as written (and editable) but draws in capitals.
  const t = String(p.text ?? '');
  return p.case === 'upper' ? t.toUpperCase() : t;
}

export function fontString(p: Record<string, unknown>): string {
  const s = specOf(p);
  return `${s.italic ? 'italic ' : ''}${s.weight} ${s.size}px "${s.family}"`;
}

/**
 * Lays out text centred on (0,0) by default. props: text, size, weight, font,
 * italic, letterSpacing (px), lineHeight (multiplier), maxWidth (px), align.
 */
export function layoutText(m: Measurer, p: Record<string, unknown>): TextLayout {
  const spec = specOf(p);
  const font = fontString(p);
  const size = spec.size;
  const ls = Number(p.letterSpacing ?? 0);
  const lh = size * Number(p.lineHeight ?? 1.15);
  const maxW = p.maxWidth ? Number(p.maxWidth) : Infinity;
  const align = String(p.align ?? 'center');
  const width = (s: string) => m.measure(s, spec) + ls * [...s].length;

  // Wrap: explicit newlines first, then greedy word wrap against maxWidth.
  const rawLines: string[] = [];
  for (const para of textOf(p).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { rawLines.push(''); continue; }
    let cur = words[0];
    for (const w of words.slice(1)) {
      const next = cur + ' ' + w;
      if (width(next) > maxW) { rawLines.push(cur); cur = w; } else cur = next;
    }
    rawLines.push(cur);
  }

  const lines: TextLine[] = [];
  const words: TextUnit[] = [];
  const letters: TextUnit[] = [];
  const n = rawLines.length;
  let start = 0;
  let maxLineW = 0;
  rawLines.forEach((text, i) => {
    const w = width(text);
    maxLineW = Math.max(maxLineW, w);
    const x = align === 'left' ? 0 : align === 'right' ? -w : -w / 2;
    const y = (i - (n - 1) / 2) * lh;
    lines.push({ text, x, y, w, start });
    const re = /\S+/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(text))) words.push({ text: mm[0], x: x + width(text.slice(0, mm.index)), w: width(mm[0]), line: i });
    let prefix = '';
    for (const ch of [...text]) {
      if (ch.trim()) letters.push({ text: ch, x: x + width(prefix), w: width(ch), line: i });
      prefix += ch;
    }
    start += [...text].length + 1;
  });
  return { font, spec, size, lineHeight: lh, letterSpacing: ls, lines, words, letters, width: maxLineW, height: n * lh };
}

/** Measures with the font file when available, else falls back (e.g. canvas measureText). */
export function glyphMeasurer(gt: GlyphText, fallback: Measurer): Measurer {
  return { measure: (text, spec) => gt.measure(text, spec) ?? fallback.measure(text, spec) };
}

/** A cheap measurer for environments without canvas or fonts (approximate). */
export const approxMeasurer: Measurer = {
  measure(text, spec) { return [...text].length * spec.size * 0.55; },
};
