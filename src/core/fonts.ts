// Text as vector glyph outlines. Skia/Chrome rasterize fillText from cached
// glyph bitmaps snapped to quantized sizes/positions, so slowly scaling or
// drifting text visibly stair-steps (Phase 1 S8: temporal stepping ratio 1.97,
// vs 0.43 for outline paths). Drawing glyph outlines as paths makes text move
// with true sub-pixel precision, and gives identical metrics in Node and the
// browser because both read the same font file.
import type { Font, Glyph } from 'opentype.js';

export interface FontSpec { family: string; weight: number; italic: boolean; size: number }

/** One font file (face) of a family, as described by the font index. */
export interface FaceInfo {
  key: string; // stable id (file path or asset id)
  family: string; // preferred/typographic family
  legacyFamily?: string;
  weight: number;
  italic: boolean;
  /** [min, max] when the face has a variable weight axis */
  wght?: [number, number];
}

export interface LoadedFace extends FaceInfo { font: Font }

/** Supplies loaded faces for a family (Node: from disk; browser: fetched). */
export interface FaceSource { faces(family: string): LoadedFace[] }

/** CSS-like face matching: italic first, then a variable axis covering the weight, then nearest weight. */
export function pickFace<T extends FaceInfo>(faces: T[], weight: number, italic: boolean): T | null {
  if (!faces.length) return null;
  const sameStyle = faces.filter((f) => f.italic === italic);
  const pool = sameStyle.length ? sameStyle : faces;
  const statics = pool.filter((f) => !f.wght);
  // Prefer an exact static weight (correct advances), then a variable axis, then nearest static.
  const exact = statics.find((f) => f.weight === weight);
  if (exact) return exact;
  const variable = pool.find((f) => f.wght && weight >= f.wght[0] && weight <= f.wght[1]);
  if (variable) return variable;
  const list = statics.length ? statics : pool;
  return [...list].sort((a, b) => {
    const da = Math.abs(a.weight - weight), db = Math.abs(b.weight - weight);
    if (da !== db) return da - db;
    return weight > 400 ? b.weight - a.weight : a.weight - b.weight;
  })[0];
}

export function parseFamily(f: string): string {
  return f.split(',')[0].trim().replace(/^["']|["']$/g, '');
}

export function specOf(p: Record<string, unknown>): FontSpec {
  return {
    family: parseFamily(String(p.font ?? 'Segoe UI')),
    weight: Number(p.weight ?? 600),
    italic: !!p.italic,
    size: Number(p.size ?? 64),
  };
}

type P2D = Path2D;
type Path2DCtor = new (d?: string) => P2D;

interface Placed { glyph: Glyph; x: number }

/**
 * Glyph text engine: measuring, shaping (kerning + letter spacing) and cached
 * glyph Path2Ds in font units. One instance per process/page.
 */
export class GlyphText {
  private paths = new Map<string, P2D>();
  private faceCache = new Map<string, LoadedFace | null>();
  constructor(private src: FaceSource, private Path2D: Path2DCtor) {}

  face(spec: FontSpec): LoadedFace | null {
    const k = `${spec.family.toLowerCase()}|${spec.weight}|${spec.italic}`;
    let f = this.faceCache.get(k);
    if (f === undefined) {
      const faces = this.src.faces(spec.family);
      f = pickFace(faces, spec.weight, spec.italic);
      // Never cache "no faces": in the browser fonts arrive asynchronously, and a
      // cached miss from before they loaded silently forced canvas text (stepping) forever.
      if (faces.length) this.faceCache.set(k, f);
    }
    return f;
  }

  /** Forget face lookups (call after new font files become available). */
  invalidate() { this.faceCache.clear(); this.coverage.clear(); }

  private opts(face: LoadedFace, spec: FontSpec, letterSpacingPx = 0) {
    const o: Record<string, unknown> = { kerning: true, letterSpacing: letterSpacingPx / spec.size };
    if (face.wght) o.variation = { wght: Math.max(face.wght[0], Math.min(face.wght[1], spec.weight)) };
    return o;
  }

  private coverage = new Map<string, boolean>();
  /** True when the face has a real glyph for every visible character (no tofu). */
  covers(face: LoadedFace, text: string): boolean {
    const k = `${face.key}|${text}`;
    let c = this.coverage.get(k);
    if (c === undefined) {
      c = [...text].every((ch) => /\s/.test(ch) || face.font.charToGlyphIndex(ch) > 0);
      if (this.coverage.size > 5000) this.coverage.clear();
      this.coverage.set(k, c);
    }
    return c;
  }

  /** Face usable for this exact text, or null (caller falls back to canvas text, which has OS font fallback). */
  private faceFor(text: string, spec: FontSpec): LoadedFace | null {
    const face = this.face(spec);
    return face && this.covers(face, text) ? face : null;
  }

  /** Advance width in px (kerning included, letter spacing excluded). Null if no usable face. */
  measure(text: string, spec: FontSpec): number | null {
    const face = this.faceFor(text, spec);
    if (!face) return null;
    if (!this.unshaped.has(face.font)) {
      try { return face.font.getAdvanceWidth(text, spec.size, this.opts(face, spec) as never); } catch { this.unshaped.add(face.font); }
    }
    const g = this.plain(face, text, spec, 0);
    return g.length ? g[g.length - 1].x + (g[g.length - 1].glyph.advanceWidth ?? 0) * (spec.size / face.font.unitsPerEm) : 0;
  }

  /** Glyphs with x offsets in px from the run start. */
  shape(text: string, spec: FontSpec, letterSpacingPx: number): { face: LoadedFace; glyphs: Placed[] } | null {
    const face = this.faceFor(text, spec);
    if (!face) return null;
    if (!this.unshaped.has(face.font)) {
      try {
        const glyphs: Placed[] = [];
        face.font.forEachGlyph(text, 0, 0, spec.size, this.opts(face, spec, letterSpacingPx) as never, (glyph: Glyph, x: number) => { glyphs.push({ glyph, x }); });
        return { face, glyphs };
      } catch { this.unshaped.add(face.font); }
    }
    return { face, glyphs: this.plain(face, text, spec, letterSpacingPx) };
  }

  /** Faces whose substitution tables opentype.js can't run (some newer fonts): laid out glyph by glyph. */
  private unshaped = new WeakSet<object>();

  /** One glyph per character with kerning: no ligatures, but correct for any font. */
  private plain(face: LoadedFace, text: string, spec: FontSpec, letterSpacingPx: number): Placed[] {
    const f = face.font as unknown as { unitsPerEm: number; charToGlyph(c: string): Glyph; getKerningValue?(a: Glyph, b: Glyph): number };
    const k = spec.size / f.unitsPerEm;
    const out: Placed[] = [];
    let x = 0, prev: Glyph | null = null;
    for (const ch of text) {
      const g = f.charToGlyph(ch);
      if (prev && f.getKerningValue) { try { x += f.getKerningValue(prev, g) * k; } catch { /* no kerning */ } }
      out.push({ glyph: g, x });
      x += (g.advanceWidth ?? 0) * k + letterSpacingPx;
      prev = g;
    }
    return out;
  }

  /** Path of a glyph in font units (y down), cached per face/glyph/weight. */
  glyphPath(face: LoadedFace, glyph: Glyph, weight: number): P2D {
    const w = face.wght ? Math.round(Math.max(face.wght[0], Math.min(face.wght[1], weight))) : 0;
    const k = `${face.key}|${glyph.index}|${w}`;
    let p = this.paths.get(k);
    if (!p) {
      const upm = face.font.unitsPerEm;
      const opt = face.wght ? { variation: { wght: w } } : undefined;
      const d = (glyph.getPath as (x: number, y: number, size: number, o?: unknown, f?: Font) => { toPathData(n: number): string })(0, 0, upm, opt, face.font).toPathData(2);
      p = new this.Path2D(d);
      this.paths.set(k, p);
    }
    return p;
  }

  /** Absolute outline commands for a run (same placement as draw), for morphing. Null if no usable face. */
  runCommands(text: string, x: number, y: number, spec: FontSpec, letterSpacingPx: number): { type: 'M' | 'L' | 'C' | 'Q' | 'Z'; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }[] | null {
    const shaped = this.shape(text, spec, letterSpacingPx);
    if (!shaped) return null;
    const { face, glyphs } = shaped;
    const font = face.font;
    const k = spec.size / font.unitsPerEm;
    const baseline = y + ((font.ascender + font.descender) / 2) * k;
    const opt = face.wght ? { variation: { wght: Math.max(face.wght[0], Math.min(face.wght[1], spec.weight)) } } : undefined;
    const out: ReturnType<GlyphText['runCommands']> & object = [];
    for (const g of glyphs) {
      if (g.glyph.unicode === 32) continue;
      const p = (g.glyph.getPath as (x: number, y: number, size: number, o?: unknown, f?: Font) => { commands: unknown[] })(x + g.x, baseline, spec.size, opt, font);
      out.push(...(p.commands as typeof out));
    }
    return out;
  }

  /**
   * Draws a run so the middle of its em box sits on y (like textBaseline
   * "middle"), left edge at x. Returns false if the font isn't available.
   */
  draw(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spec: FontSpec, letterSpacingPx: number, mode: { fill?: string | CanvasGradient; stroke?: string; strokeWidth?: number }): boolean {
    const shaped = this.shape(text, spec, letterSpacingPx);
    if (!shaped) return false;
    const { face, glyphs } = shaped;
    const font = face.font;
    const k = spec.size / font.unitsPerEm;
    const baseline = y + ((font.ascender + font.descender) / 2) * k;
    for (const pass of ['stroke', 'fill'] as const) {
      if (pass === 'stroke' && !(mode.stroke && mode.strokeWidth)) continue;
      if (pass === 'fill' && !mode.fill) continue;
      for (const g of glyphs) {
        if (g.glyph.unicode === 32) continue; // spaces have no outline
        const path = this.glyphPath(face, g.glyph, spec.weight);
        ctx.save();
        ctx.translate(x + g.x, baseline);
        ctx.scale(k, k);
        if (pass === 'stroke') {
          ctx.strokeStyle = mode.stroke!;
          ctx.lineWidth = mode.strokeWidth! / k;
          ctx.lineJoin = 'round';
          ctx.stroke(path);
        } else {
          ctx.fillStyle = mode.fill!;
          ctx.fill(path);
        }
        ctx.restore();
      }
    }
    return true;
  }
}
