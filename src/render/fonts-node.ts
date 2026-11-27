// Node font index: scans system/user font folders (and project font assets),
// caches face metadata to disk, and loads font files lazily for GlyphText.
import opentype, { type Font } from 'opentype.js';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Path2D } from '@napi-rs/canvas';
import { GlyphText, type FaceInfo, type FaceSource, type LoadedFace } from '../core/fonts.js';

export interface IndexedFace extends FaceInfo { file: string }

const INDEX_VERSION = 3;

/** opentype.js warns about harmless table quirks on stderr; keep CLI output clean. */
function quiet<T>(fn: () => T): T {
  const w = console.warn;
  console.warn = () => {};
  try { return fn(); } finally { console.warn = w; }
}

function fontDirs(): string[] {
  const dirs: string[] = [];
  const win = process.env.WINDIR ?? 'C:/Windows';
  dirs.push(join(win, 'Fonts'));
  if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
  if (process.platform === 'darwin') dirs.push('/System/Library/Fonts', '/Library/Fonts');
  if (process.platform === 'linux') dirs.push('/usr/share/fonts', '/usr/local/share/fonts');
  return dirs.filter((d) => existsSync(d));
}

export function describeFont(font: Font, key: string, file: string): IndexedFace {
  const names = ((font.names as unknown as { windows?: Record<string, Record<string, string>> }).windows ?? font.names) as unknown as Record<string, Record<string, string> | undefined>;
  const en = (k: string) => { const v = names[k]; return v ? v.en ?? Object.values(v)[0] : undefined; };
  const legacy = en('fontFamily') ?? 'Unknown';
  // Static cuts of variable fonts often name the family after the instance ("Space Grotesk Light",
  // "Bricolage Grotesque 96pt ExtraBold"): drop optical-size and weight words so every cut joins
  // its real family (the legacy name still matches as an alias).
  const WEIGHTS = /\s+(\d+pt|Thin|Hairline|ExtraLight|UltraLight|Light|Regular|Book|Medium|SemiBold|DemiBold|Bold|ExtraBold|UltraBold|Black|Heavy|Italic)$/i;
  const tidy = (f: string) => { let t = f; for (let i = 0; i < 4 && WEIGHTS.test(t); i++) t = t.replace(WEIGHTS, ''); return t || f; };
  const family = tidy(en('preferredFamily') ?? en('typographicFamily') ?? legacy);
  const sub = en('preferredSubfamily') ?? en('typographicSubfamily') ?? en('fontSubfamily') ?? '';
  const os2 = font.tables.os2 as { usWeightClass?: number; fsSelection?: number } | undefined;
  const fvar = font.tables.fvar as { axes?: { tag: string; minValue: number; maxValue: number }[] } | undefined;
  const ax = fvar?.axes?.find((a) => a.tag === 'wght');
  return {
    key, file, family, legacyFamily: legacy !== family ? legacy : undefined,
    weight: os2?.usWeightClass ?? 400,
    italic: !!((os2?.fsSelection ?? 0) & 1) || /italic|oblique/i.test(sub),
    wght: ax ? [ax.minValue, ax.maxValue] : undefined,
  };
}

let systemIndex: IndexedFace[] | null = null;

/** System font index, cached in the temp dir and rebuilt when the folders change. */
export function systemFaces(): IndexedFace[] {
  if (systemIndex) return systemIndex;
  const files: string[] = [];
  for (const d of fontDirs()) {
    const walk = (dir: string, depth: number) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        let st;
        try { st = statSync(p); } catch { continue; }
        if (st.isDirectory() && depth < 3) walk(p, depth + 1);
        else if (/\.(ttf|otf)$/i.test(f)) files.push(p);
      }
    };
    walk(d, 0);
  }
  const sig = `${INDEX_VERSION}:${files.length}:${files.reduce((a, f) => a + statSync(f).size, 0)}`;
  const cacheFile = join(tmpdir(), 'animagen-fontindex.json');
  try {
    const c = JSON.parse(readFileSync(cacheFile, 'utf8'));
    if (c.sig === sig) return (systemIndex = c.faces);
  } catch { /* rebuild */ }
  const faces: IndexedFace[] = [];
  quiet(() => {
    for (const file of files) {
      try {
        const font = opentype.parse(readFileSync(file).buffer as ArrayBuffer, { lowMemory: true });
        faces.push(describeFont(font, file, file));
      } catch { /* unsupported (e.g. bitmap-only) */ }
    }
  });
  try { writeFileSync(cacheFile, JSON.stringify({ sig, faces })); } catch { /* ignore */ }
  return (systemIndex = faces);
}

const extra: IndexedFace[] = [];
const loaded = new Map<string, Font>();

/** Adds a project font file (asset); it takes priority over system faces of the same family. */
export function registerFontFile(file: string, key = file): IndexedFace | null {
  if (extra.some((f) => f.key === key)) return extra.find((f) => f.key === key)!;
  try {
    const font = quiet(() => opentype.parse(readFileSync(file).buffer as ArrayBuffer));
    loaded.set(key, font);
    const face = describeFont(font, key, file);
    extra.push(face);
    return face;
  } catch { return null; }
}

/** Registers every font asset of a project (kind "font" or .ttf/.otf). */
export function registerProjectFonts(project: { assets?: Record<string, { path: string; kind?: string }> }, dir: string) {
  for (const [id, a] of Object.entries(project.assets ?? {})) {
    if (a.kind === 'font' || /\.(ttf|otf)$/i.test(a.path)) {
      const p = join(dir, a.path);
      if (existsSync(p)) registerFontFile(p, `asset:${id}`);
    }
  }
}

/** Finds an indexed face by key (used to serve font files safely by key only). */
export function faceByKey(key: string): IndexedFace | undefined {
  return extra.find((f) => f.key === key) ?? systemFaces().find((f) => f.key === key);
}

export function facesFor(family: string): IndexedFace[] {
  const f = family.toLowerCase();
  const match = (x: IndexedFace) => x.family.toLowerCase() === f || x.legacyFamily?.toLowerCase() === f;
  const own = extra.filter(match);
  return own.length ? own : systemFaces().filter(match);
}

export function loadFace(info: IndexedFace): LoadedFace | null {
  let font = loaded.get(info.key);
  if (!font) {
    try { font = quiet(() => opentype.parse(readFileSync(info.file).buffer as ArrayBuffer)); } catch { return null; }
    loaded.set(info.key, font);
  }
  return { ...info, font };
}

export const nodeFaceSource: FaceSource = {
  faces(family) {
    return facesFor(family).map(loadFace).filter((x): x is LoadedFace => !!x);
  },
};

let gt: GlyphText | null = null;
export function nodeGlyphText(): GlyphText {
  return (gt ??= new GlyphText(nodeFaceSource, Path2D as unknown as new (d?: string) => Path2D));
}
