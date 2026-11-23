// The character library (Node side): ready-made starter mascots, a randomiser, Open Peeps
// busts fetched from DiceBear (CC0), the user's own pictures (background removed), a
// character designed from a reference image, and installing any of them into a project.
//
// Saved characters live in ~/.animagen/characters/<id>/character.json, with their files
// (faces, picture) beside it. Specs in the library refer to those files as "lib:<id>/<file>";
// installing copies them into the project's assets and swaps in asset ids.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { createHash } from 'node:crypto';
import type { CharacterSpec, Project } from '../schema/types.js';
import { BODIES, SPECIES, EYES, HAIR, ACCESSORIES, PEEPS_FACES } from '../core/character.js';
import type { PatchOp } from '../project/idpath.js';

export const CHAR_DIR = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'characters');

/** Ready-made mascots: a good start that the creator can change. */
export const STARTERS: Record<string, CharacterSpec> = {
  pip: { kind: 'procedural', name: 'Pip', body: 'bean', colors: { body: '#5b8cff', belly: '#a9c6ff', accent: '#ffcc33' }, accessories: ['scarf'] },
  miso: { kind: 'procedural', name: 'Miso', body: 'critter', species: 'cat', colors: { body: '#ff9f43', belly: '#ffe0b8', accent: '#3ee0d0' } },
  bolt: { kind: 'procedural', name: 'Bolt', body: 'robot', eyes: 'screen', colors: { body: '#3f7cff', accent: '#ffcc33', visor: '#0f1630' }, accessories: ['antenna'] },
  ada: { kind: 'procedural', name: 'Ada', body: 'human', hair: 'bob', colors: { body: '#2ec4b6', skin: '#f2c29b', hair: '#3b2a20', accent: '#ff5a6e' }, accessories: ['glasses'] },
  doc: { kind: 'procedural', name: 'Doc', body: 'human', hair: 'tuft', colors: { body: '#7aa7ff', skin: '#c98d6b', hair: '#1f1a17', accent: '#ff5a6e' }, accessories: ['labcoat', 'glasses'] },
  boo: { kind: 'procedural', name: 'Boo', body: 'ghost', colors: { body: '#f4f1ff', cheek: '#ff9ab5' } },
  bruno: { kind: 'procedural', name: 'Professor Bruno', body: 'ball', species: 'bear', colors: { body: '#a0704c', belly: '#e8c9a8' }, accessories: ['gradcap'] },
  zog: { kind: 'procedural', name: 'Zog', body: 'bean', species: 'alien', colors: { body: '#7bd66c', belly: '#c4f5b6' } },
  nova: { kind: 'procedural', name: 'Nova', body: 'critter', species: 'fox', colors: { body: '#ff7a45', belly: '#fff1e0', accent: '#9d7bff' }, accessories: ['headphones'] },
  rex: { kind: 'procedural', name: 'Rex', body: 'critter', species: 'dog', colors: { body: '#d9a066', belly: '#f6e2c4', accent: '#ff5a6e' }, accessories: ['bowtie'] },
  glitch: { kind: 'procedural', name: 'Glitch', body: 'box', render: 'pixel', colors: { body: '#e36b5c', accent: '#ffcc33' }, accessories: ['crown'] },
  blob: { kind: 'procedural', name: 'Gloop', body: 'blob', species: 'monster', colors: { body: '#9d7bff', belly: '#d7c8ff' } },
};

/** The library: starters plus everything the user saved. */
export function listLibrary(): { id: string; spec: CharacterSpec; starter: boolean }[] {
  const out = Object.entries(STARTERS).map(([id, spec]) => ({ id, spec, starter: true }));
  if (existsSync(CHAR_DIR)) for (const d of readdirSync(CHAR_DIR)) {
    const f = join(CHAR_DIR, d, 'character.json');
    if (existsSync(f)) try { out.push({ id: d, spec: JSON.parse(readFileSync(f, 'utf8')), starter: false }); } catch { /* skip broken */ }
  }
  return out;
}

export function getCharacter(id: string): CharacterSpec | undefined {
  if (STARTERS[id]) return STARTERS[id];
  const f = join(CHAR_DIR, safeId(id), 'character.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined;
}

export const safeId = (s: string) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'character').slice(0, 40);

/** Saves a spec (and keeps any files already in its folder). Returns the id used. */
export function saveCharacter(spec: CharacterSpec, id?: string): string {
  const cid = safeId(id ?? spec.name ?? 'character');
  if (STARTERS[cid] && !id) return saveCharacter(spec, `${cid}-2`);
  mkdirSync(join(CHAR_DIR, cid), { recursive: true });
  writeFileSync(join(CHAR_DIR, cid, 'character.json'), JSON.stringify(spec, null, 2));
  return cid;
}

export function deleteCharacter(id: string) {
  if (STARTERS[id]) throw new Error('built-in characters can’t be deleted');
  rmSync(join(CHAR_DIR, safeId(id)), { recursive: true, force: true });
}

// ---- random -------------------------------------------------------------------------------
const hsl = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
};
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return s / 4294967296; }; }

/** A random, colour-harmonious mascot (the creator's dice button). */
export function randomCharacter(seed = Date.now()): CharacterSpec {
  const r = rng(seed);
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const body = pick(['bean', 'bean', 'critter', 'critter', 'ball', 'robot', 'human', 'ghost', 'blob'] as const);
  const species = body === 'robot' ? 'none' : body === 'human' ? 'none' : pick(['none', 'cat', 'bear', 'bunny', 'dog', 'mouse', 'fox', 'monster', 'alien', 'none'] as const);
  const h = Math.floor(r() * 360);
  const accs = [...new Set([pick(['', '', 'glasses', 'cap', 'beanie', 'headphones', 'bowtie', 'scarf', 'gradcap', 'crown']), body === 'robot' ? 'antenna' : ''])].filter(Boolean);
  return {
    kind: 'procedural', name: pick(['Pip', 'Moxie', 'Bean', 'Nib', 'Toast', 'Kip', 'Zuzu', 'Momo', 'Fig', 'Tiko']),
    body, species, eyes: body === 'robot' ? 'screen' : pick(['round', 'round', 'dot', 'oval'] as const),
    hair: body === 'human' ? pick(['tuft', 'bob', 'curly', 'bun', 'spiky', 'long'] as const) : 'none',
    accessories: accs,
    colors: { body: hsl(h, 0.72, 0.62), belly: r() > 0.4 ? hsl(h, 0.8, 0.84) : '', accent: hsl((h + 150) % 360, 0.85, 0.6), hair: hsl((h + 30) % 360, 0.35, 0.22), skin: pick(['#f2c29b', '#e0a57e', '#c98d6b', '#8d5a3b', '#f5d6c0']) },
  };
}

/** A starter that suits the topic (when the generator picks the mascot itself). */
export function mascotForTopic(text: string): CharacterSpec {
  const s = text.toLowerCase();
  const pick = (id: string) => ({ ...STARTERS[id] });
  if (/\b(space|planet|star|galaxy|universe|moon|mars|alien|orbit|season)/.test(s)) return pick('zog');
  if (/\b(code|program|computer|ai|robot|software|data|internet|algorithm|chip|tech)/.test(s)) return pick('bolt');
  if (/\b(health|body|disease|virus|vaccine|cell|brain|heart|pain|medicine|doctor|sleep|fibromyalgia)/.test(s)) return pick('doc');
  if (/\b(history|math|physics|chemistry|school|learn|science|study|equation)/.test(s)) return pick('bruno');
  if (/\b(money|finance|invest|business|market|economy|tax|bank)/.test(s)) return pick('nova');
  if (/\b(animal|cat|dog|nature|forest|ocean|bird)/.test(s)) return pick('miso');
  return pick('pip');
}

// ---- Open Peeps (CC0) via DiceBear --------------------------------------------------------
export const PEEPS_OPTIONS = {
  head: ['short1', 'short2', 'short3', 'short4', 'short5', 'medium1', 'medium2', 'medium3', 'mediumBangs', 'long', 'longCurly', 'longBangs', 'bun', 'buns', 'afro', 'longAfro', 'bantuKnots', 'cornrows', 'dreads1', 'twists', 'pomp', 'mohawk', 'flatTop', 'grayShort', 'grayBun', 'hijab', 'turban', 'hatBeanie', 'hatHip', 'noHair1', 'noHair2', 'bear'],
  skin: ['ffdbb4', 'edb98a', 'd08b5b', 'ae5d29', '694d3d'],
  accessories: ['', 'glasses', 'glasses2', 'glasses3', 'glasses4', 'glasses5', 'sunglasses', 'sunglasses2'],
  facialHair: ['', 'chin', 'full', 'goatee1', 'moustache1', 'moustache3', 'moustache6'],
};

/** Downloads every face of one Open Peeps person (~32 small SVGs) into the library. */
export async function fetchPeeps(o: { head?: string; skin?: string; clothing?: string; accessories?: string; facialHair?: string; seed?: string; name?: string }, onProgress?: (done: number, total: number) => void): Promise<{ id: string; spec: CharacterSpec }> {
  const params = new URLSearchParams({ seed: o.seed ?? 'animagen', size: '512', head: o.head ?? 'short2', skinColor: (o.skin ?? 'edb98a').replace('#', ''), clothingColor: (o.clothing ?? '8fa7df').replace('#', '') });
  if (o.accessories) { params.set('accessories', o.accessories); params.set('accessoriesProbability', '100'); } else params.set('accessoriesProbability', '0');
  if (o.facialHair) { params.set('facialHair', o.facialHair); params.set('facialHairProbability', '100'); } else params.set('facialHairProbability', '0');
  params.set('maskProbability', '0');
  const key = createHash('sha1').update(params.toString()).digest('hex').slice(0, 8);
  const id = safeId(`${o.name ?? 'peep'}-${key}`);
  const dir = join(CHAR_DIR, id);
  mkdirSync(dir, { recursive: true });
  const faces: Record<string, string> = {};
  let done = 0;
  for (const face of PEEPS_FACES) {
    const f = join(dir, `${face}.svg`);
    if (!existsSync(f) || statSync(f).size < 200) {
      const u = new URL('https://api.dicebear.com/9.x/open-peeps/svg');
      u.search = params.toString();
      u.searchParams.set('face', face);
      const r = await fetch(u, { headers: { 'user-agent': 'AnimaGen/1.0 (local video tool)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`DiceBear: HTTP ${r.status}`);
      writeFileSync(f, await r.text());
    }
    faces[face] = `lib:${id}/${face}.svg`;
    onProgress?.(++done, PEEPS_FACES.length);
  }
  const spec: CharacterSpec = {
    kind: 'peeps', name: o.name ?? 'Presenter', arms: true, faces,
    colors: { body: `#${(o.clothing ?? '8fa7df').replace('#', '')}`, outline: '#1d1b2e' },
    peeps: { head: o.head, skin: o.skin, clothing: o.clothing, accessories: o.accessories, facialHair: o.facialHair, seed: o.seed },
    source: { from: 'Open Peeps by Pablo Stanley, via DiceBear', license: 'CC0 1.0', url: 'https://www.openpeeps.com/' },
  };
  writeFileSync(join(dir, 'character.json'), JSON.stringify(spec, null, 2));
  return { id, spec };
}

// ---- the user's own picture -----------------------------------------------------------------
/** Imports a picture (PNG, JPG, WebP or SVG) as a character. Flat backgrounds are removed. */
export async function importImage(file: string, name = basename(file, extname(file))): Promise<{ id: string; spec: CharacterSpec }> {
  const id = safeId(name);
  const dir = join(CHAR_DIR, id);
  mkdirSync(dir, { recursive: true });
  const ext = extname(file).toLowerCase();
  let out = join(dir, `image${ext === '.svg' ? '.svg' : '.png'}`);
  let aspect = 0.75;
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  if (ext === '.svg') {
    copyFileSync(file, out);
    const img = await loadImage(readFileSync(out));
    aspect = img.width / Math.max(1, img.height);
  } else {
    const img = await loadImage(readFileSync(file));
    const W = Math.min(1400, img.width), H = Math.round((img.height * W) / img.width);
    const c = createCanvas(W, H), g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H);
    removeFlatBackground(d.data, W, H);
    const [x0, y0, x1, y1] = alphaBox(d.data, W, H);
    g.putImageData(d, 0, 0);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const crop = createCanvas(cw, ch);
    crop.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
    writeFileSync(out, crop.toBuffer('image/png'));
    aspect = cw / ch;
    out = join(dir, 'image.png');
  }
  const spec: CharacterSpec = { kind: 'image', name, image: `lib:${id}/${basename(out)}`, aspect: +aspect.toFixed(4), neck: 0.42, arms: false, source: { from: 'your picture' } };
  writeFileSync(join(dir, 'character.json'), JSON.stringify(spec, null, 2));
  return { id, spec };
}

/** Makes a flat, border-connected background transparent (soft edge), like a magic wand from the corners. */
export function removeFlatBackground(px: Uint8ClampedArray | Uint8Array, W: number, H: number) {
  // Already transparent around the edge: nothing to do.
  let transparent = 0, n = 0;
  const border: number[] = [];
  for (let x = 0; x < W; x += 4) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y += 4) border.push(y * W, y * W + W - 1);
  for (const i of border) { n++; if (px[i * 4 + 3] < 20) transparent++; }
  if (transparent / n > 0.6) return;
  // The background colour: the median of the border.
  const ch = (k: number) => border.map((i) => px[i * 4 + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [ch(0), ch(1), ch(2)];
  const spread = border.filter((i) => Math.abs(px[i * 4] - bg[0]) + Math.abs(px[i * 4 + 1] - bg[1]) + Math.abs(px[i * 4 + 2] - bg[2]) < 60).length / border.length;
  if (spread < 0.55) return; // a busy background: leave it (the user can cut it out themselves)
  const dist = (i: number) => Math.abs(px[i * 4] - bg[0]) + Math.abs(px[i * 4 + 1] - bg[1]) + Math.abs(px[i * 4 + 2] - bg[2]);
  const seen = new Uint8Array(W * H);
  const stack: number[] = [];
  for (const i of border) if (dist(i) < 70) { stack.push(i); seen[i] = 1; }
  while (stack.length) {
    const i = stack.pop()!;
    const d = dist(i);
    px[i * 4 + 3] = d < 40 ? 0 : Math.min(px[i * 4 + 3], Math.round(((d - 40) / 30) * 255));
    const x = i % W, y = (i / W) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !seen[j] && dist(j) < 70) { seen[j] = 1; stack.push(j); }
  }
}

function alphaBox(px: Uint8ClampedArray | Uint8Array, W: number, H: number): [number, number, number, number] {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < x0 ? [0, 0, W - 1, H - 1] : [x0, y0, x1, y1];
}

/** Dominant colours of a picture (most-used first, near-white/black and flat backgrounds ignored). */
export async function paletteOf(file: string, k = 4): Promise<string[]> {
  const { loadImage, createCanvas } = await import('@napi-rs/canvas');
  const img = await loadImage(readFileSync(file));
  const W = 96, H = Math.max(1, Math.round((img.height * W) / img.width));
  const c = createCanvas(W, H), g = c.getContext('2d');
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  removeFlatBackground(d, W, H);
  const bins = new Map<string, { n: number; r: number; g: number; b: number; sat: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (mx < 35 || mn > 235) continue;
    const key = `${r >> 5},${gg >> 5},${b >> 5}`;
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0, sat: 0 };
    e.n++; e.r += r; e.g += gg; e.b += b; e.sat += (mx - mn) / Math.max(1, mx);
    bins.set(key, e);
  }
  return [...bins.values()].sort((a, b) => b.n * (0.5 + b.sat / b.n) - a.n * (0.5 + a.sat / a.n)).slice(0, k)
    .map((e) => '#' + [e.r, e.g, e.b].map((v) => Math.round(v / e.n).toString(16).padStart(2, '0')).join(''));
}

/** JSON schema a brain fills to design a mascot (from a reference image or a description). */
export const CHARACTER_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'body', 'species', 'eyes', 'hair', 'accessories', 'colors'],
  properties: {
    name: { type: 'string' },
    body: { enum: [...BODIES] }, species: { enum: [...SPECIES] }, eyes: { enum: [...EYES] }, hair: { enum: [...HAIR] },
    accessories: { type: 'array', items: { enum: [...ACCESSORIES] }, maxItems: 3 },
    render: { enum: ['vector', 'pixel'] },
    colors: { type: 'object', additionalProperties: false, required: ['body'], properties: { body: { type: 'string' }, belly: { type: 'string' }, accent: { type: 'string' }, hair: { type: 'string' }, skin: { type: 'string' } } },
  },
};

export const characterPrompt = (what: string) => `Design a simple cartoon mascot for explainer videos, built from these parts only (see the schema): a body shape (bean, ball, ghost and blob are one-piece; human, robot, critter and box have a separate head), a species that adds ears, tail and snout (or none), an eye style, hair (for humans), up to 3 accessories, and hex colours (body, optional belly patch, accent, hair, skin). ${what} Match the reference's colours, overall shape and personality as closely as these parts allow. Give it a short, friendly name.`;

/** Cleans a brain's answer into a valid procedural spec. */
export function normalizeCharacter(raw: unknown): CharacterSpec {
  const o = (raw ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);
  const hex = (v: unknown) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim()) ? `#${v.trim().replace('#', '')}` : undefined);
  const c = (o.colors ?? {}) as Record<string, unknown>;
  return {
    kind: 'procedural', name: String(o.name ?? 'Mascot').slice(0, 40),
    body: pick(o.body, BODIES, 'bean'), species: pick(o.species, SPECIES, 'none'), eyes: pick(o.eyes, EYES, 'round'), hair: pick(o.hair, HAIR, 'none'),
    accessories: (Array.isArray(o.accessories) ? o.accessories : []).filter((a): a is string => (ACCESSORIES as readonly string[]).includes(a as string)).slice(0, 3),
    render: o.render === 'pixel' ? 'pixel' : 'vector',
    colors: { body: hex(c.body) ?? '#5b8cff', belly: hex(c.belly), accent: hex(c.accent), hair: hex(c.hair), skin: hex(c.skin) },
  };
}

/** A mascot in the spirit of a reference image: Claude looks at it; other brains use its colours. */
export async function characterFromReference(file: string, brain: 'claude' | 'local' | 'noai', progress: (m: string, f?: number) => void = () => {}): Promise<CharacterSpec> {
  const colors = await paletteOf(file).catch(() => [] as string[]);
  if (brain === 'claude') {
    try {
      const { askClaude } = await import('../gen/brains.js');
      const raw = await askClaude(characterPrompt(`Look at the reference image in the file "ref${extname(file).toLowerCase()}" (read it first). Its main colours are ${colors.join(', ') || 'unknown'}.`), CHARACTER_SCHEMA, 'sonnet', progress, [file]);
      return { ...normalizeCharacter(raw), source: { from: 'designed by Claude from your reference image' } };
    } catch (e) { progress(`Claude couldn’t look at the image (${(e as Error).message.slice(0, 80)}); using its colours instead.`); }
  }
  const spec = randomCharacter(colors.length ? parseInt(colors[0].slice(1), 16) : Date.now());
  if (colors[0]) spec.colors = { ...spec.colors, body: colors[0], belly: colors[2] ?? spec.colors?.belly, accent: colors[1] ?? spec.colors?.accent };
  return { ...spec, source: { from: 'colours taken from your reference image' } };
}

// ---- into a project -------------------------------------------------------------------------
/** Copies a character's files into the project and returns the patch that adds it as `cid`. */
export function installOps(project: Project, dir: string, cid: string, spec: CharacterSpec): PatchOp[] {
  const ops: PatchOp[] = [];
  const s: CharacterSpec = JSON.parse(JSON.stringify(spec));
  const assets: Record<string, { path: string; kind: 'image' }> = {};
  const lib = (v: string | undefined, role: string) => {
    if (!v || !v.startsWith('lib:')) return v;
    const src = join(CHAR_DIR, v.slice(4));
    const rel = `assets/characters/${cid}/${basename(src)}`;
    mkdirSync(join(dir, 'assets', 'characters', cid), { recursive: true });
    if (existsSync(src)) copyFileSync(src, join(dir, rel));
    const aid = `ch_${cid}_${role}`.replace(/[^A-Za-z0-9_.-]/g, '_');
    assets[aid] = { path: rel, kind: 'image' };
    return aid;
  };
  if (s.image) s.image = lib(s.image, 'image');
  if (s.faces) for (const k of Object.keys(s.faces)) s.faces[k] = lib(s.faces[k], k)!;
  if (!project.assets) ops.push({ op: 'add', path: '/assets', value: {} });
  for (const [aid, a] of Object.entries(assets)) ops.push({ op: 'add', path: `/assets/${aid}`, value: a });
  if (!project.characters) ops.push({ op: 'add', path: '/characters', value: {} });
  ops.push({ op: 'add', path: `/characters/${cid}`, value: s });
  return ops;
}
