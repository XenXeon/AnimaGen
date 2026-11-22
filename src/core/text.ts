// Text layout shared by renderer, lint and inspect. Needs only a width measurer,
// so it runs identically against Chrome's canvas and @napi-rs/canvas
// (Phase 0 showed identical measureText widths in both).

export interface Measurer { measure(text: string, font: string): number }

export interface TextUnit { text: string; x: number; w: number; line: number }
export interface TextLine { text: string; x: number; y: number; w: number; start: number }
export interface TextLayout {
  font: string;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  lines: TextLine[];
  words: TextUnit[];
  letters: TextUnit[];
  width: number;
  height: number;
}

export function fontString(p: Record<string, unknown>): string {
  const size = Number(p.size ?? 64);
  const weight = p.weight ?? 600;
  const style = p.italic ? 'italic ' : '';
  const family = String(p.font ?? 'Segoe UI');
  return `${style}${weight} ${size}px "${family}"`;
}

/**
 * Lays out text centred on (0,0) by default. props: text, size, weight, font,
 * letterSpacing (px), lineHeight (multiplier), maxWidth (px), align.
 */
export function layoutText(m: Measurer, p: Record<string, unknown>): TextLayout {
  const font = fontString(p);
  const size = Number(p.size ?? 64);
  const ls = Number(p.letterSpacing ?? 0);
  const lh = size * Number(p.lineHeight ?? 1.15);
  const maxW = p.maxWidth ? Number(p.maxWidth) : Infinity;
  const align = String(p.align ?? 'center');
  const width = (s: string) => m.measure(s, font) + ls * [...s].length;

  // Wrap: explicit newlines first, then greedy word wrap against maxWidth.
  const rawLines: string[] = [];
  for (const para of String(p.text ?? '').split('\n')) {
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
    // Words and letters with kerning-aware prefix positions.
    const re = /\S+/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(text))) {
      const px = width(text.slice(0, mm.index));
      words.push({ text: mm[0], x: x + px, w: width(mm[0]), line: i });
    }
    const chars = [...text];
    let prefix = '';
    for (const ch of chars) {
      const px = width(prefix);
      if (ch.trim()) letters.push({ text: ch, x: x + px, w: width(ch), line: i });
      prefix += ch;
    }
    start += chars.length + 1;
  });
  return { font, size, lineHeight: lh, letterSpacing: ls, lines, words, letters, width: maxLineW, height: n * lh };
}

/** A cheap measurer for environments without canvas (approximate). */
export const approxMeasurer: Measurer = {
  measure(text, font) {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 64);
    return [...text].length * size * 0.55;
  },
};
