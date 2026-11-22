// Minimal typings for the parts of opentype.js 2.x that AnimaGen uses.
declare module 'opentype.js' {
  export interface PathLike { toPathData(decimals?: number): string; commands: unknown[] }
  export interface Glyph {
    index: number;
    unicode?: number;
    advanceWidth?: number;
    numberOfContours?: number;
    path?: unknown;
    getPath(x: number, y: number, fontSize: number, options?: unknown, font?: Font): PathLike;
  }
  export interface Font {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    names: Record<string, unknown>;
    tables: Record<string, unknown>;
    getAdvanceWidth(text: string, fontSize: number, options?: unknown): number;
    charToGlyphIndex(ch: string): number;
    getPath(text: string, x: number, y: number, fontSize: number, options?: unknown): PathLike;
    forEachGlyph(text: string, x: number, y: number, fontSize: number, options: unknown, cb: (glyph: Glyph, x: number, y: number, fontSize: number) => void): number;
  }
  export function parse(buffer: ArrayBuffer, options?: { lowMemory?: boolean }): Font;
  const opentype: { parse: typeof parse };
  export default opentype;
}
