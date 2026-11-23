// Studio routes for characters (mascots/presenters) and channel profiles. Library files
// (Open Peeps faces, the user's pictures) are served as plain bytes for previews.
import { existsSync, mkdirSync, readFileSync, statSync, createReadStream } from 'node:fs';
import { join, normalize, extname } from 'node:path';
import { tmpdir } from 'node:os';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as lib from '../character/library.js';
import * as ch from '../gen/channels.js';
import { PLATFORMS } from '../gen/outro.js';
import { BODIES, SPECIES, EYES, HAIR, ACCESSORIES, EXPRESSION_NAMES, GESTURES } from '../core/character.js';
import { load, type Loaded } from '../project/store.js';
import type { CharacterSpec, Layer } from '../schema/types.js';
import type { PatchOp } from '../project/idpath.js';

interface Deps {
  body: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  saveUpload: (req: IncomingMessage, file: string, limit: number) => Promise<void>;
  dirOf: (id: string) => string;
  humanPatch: (l: Loaded, ops: PatchOp[], note?: string) => Loaded;
}

const fail = (status: number, msg: string) => Object.assign(new Error(msg), { status });

export function characterRoutes(d: Deps) {
  return {
    /** GET routes; returns undefined when the path isn't ours. `res` is used for file bytes. */
    async get(path: string, url: URL, res: ServerResponse): Promise<unknown | undefined> {
      if (path === '/api/characters') return lib.listLibrary();
      if (path === '/api/characters/parts') return { bodies: BODIES, species: SPECIES, eyes: EYES, hair: HAIR, accessories: ACCESSORIES, expressions: EXPRESSION_NAMES, gestures: GESTURES, peeps: lib.PEEPS_OPTIONS };
      if (path === '/api/characters/random') return lib.randomCharacter(Number(url.searchParams.get('seed') ?? Date.now()));
      if (path === '/api/characters/file') {
        // A library file (face SVG or picture), only from inside the library folder.
        const rel = normalize(String(url.searchParams.get('f') ?? '')).replace(/^[/\\]+/, '');
        const file = join(lib.CHAR_DIR, rel);
        if (!rel || rel.includes('..') || !file.startsWith(lib.CHAR_DIR) || !existsSync(file) || !statSync(file).isFile()) throw fail(404, 'not found');
        res.writeHead(200, { 'content-type': extname(file) === '.svg' ? 'image/svg+xml' : 'image/png', 'content-length': statSync(file).size, 'cache-control': 'private, max-age=3600' });
        createReadStream(file).pipe(res);
        return null;
      }
      if (path === '/api/channels') return ch.listChannels().map((c) => ({ ...c, logoUrl: c.profile.logo ? `/api/channels/logo?id=${encodeURIComponent(c.id)}` : undefined }));
      if (path === '/api/channels/platforms') return PLATFORMS;
      if (path === '/api/channels/logo') {
        const p = ch.getChannel(String(url.searchParams.get('id') ?? ''));
        if (!p?.logo || !existsSync(p.logo)) throw fail(404, 'no logo');
        res.writeHead(200, { 'content-type': extname(p.logo) === '.svg' ? 'image/svg+xml' : 'image/png', 'cache-control': 'no-store' });
        createReadStream(p.logo).pipe(res);
        return null;
      }
      return undefined;
    },

    async post(path: string, url: URL, req: IncomingMessage): Promise<unknown | undefined> {
      if (path === '/api/characters/save') {
        const b = await d.body(req);
        const spec = b.spec as CharacterSpec;
        if (!spec || typeof spec !== 'object') throw fail(400, 'no character');
        const id = lib.saveCharacter(spec.kind === 'procedural' ? { ...lib.normalizeCharacter(spec), ...(spec.source ? { source: spec.source } : {}) } : spec, typeof b.id === 'string' && b.id ? b.id : undefined);
        return { ok: true, id };
      }
      if (path === '/api/characters/delete') { lib.deleteCharacter(String((await d.body(req)).id ?? '')); return { ok: true }; }
      if (path === '/api/characters/peeps') {
        const b = await d.body(req);
        const r = await lib.fetchPeeps({ head: str(b.head), skin: str(b.skin), clothing: str(b.clothing), accessories: str(b.accessories), facialHair: str(b.facialHair), seed: str(b.seed), name: str(b.name) });
        return { ok: true, ...r };
      }
      if (path === '/api/characters/import' || path === '/api/characters/reference') {
        const name = String(url.searchParams.get('name') ?? 'picture').replace(/[^A-Za-z0-9 ._-]/g, '_').slice(0, 60);
        const ext = (extname(String(url.searchParams.get('file') ?? '')) || '.png').toLowerCase();
        if (!['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)) throw fail(415, 'Choose a PNG, JPG, WebP or SVG picture.');
        const tmp = join(tmpdir(), `animagen-char-${Date.now()}${ext}`);
        mkdirSync(tmpdir(), { recursive: true });
        await d.saveUpload(req, tmp, 40 * 1024 * 1024);
        if (path === '/api/characters/import') return { ok: true, ...(await lib.importImage(tmp, name.replace(/\.[a-z0-9]+$/i, ''))) };
        const brain = url.searchParams.get('brain') === 'noai' ? 'noai' : 'claude';
        const spec = await lib.characterFromReference(tmp, brain);
        return { ok: true, spec };
      }
      if (path === '/api/channels/save') {
        const b = await d.body(req);
        const p = b.profile as ch.ChannelProfileT;
        if (!p?.name) throw fail(400, 'A channel needs a name.');
        const logo = typeof b.logoUpload === 'string' && b.logoUpload.startsWith(tmpdir()) ? b.logoUpload : undefined;
        return { ok: true, id: ch.saveChannel(p, typeof b.id === 'string' ? b.id : undefined, logo) };
      }
      if (path === '/api/channels/delete') { ch.deleteChannel(String((await d.body(req)).id ?? '')); return { ok: true }; }
      if (path === '/api/channels/logo') {
        // The logo arrives first; saving the profile then copies it into the channel's folder.
        const ext = (extname(String(url.searchParams.get('file') ?? '')) || '.png').toLowerCase();
        if (!ch.isLogoFile(`x${ext}`)) throw fail(415, 'Choose a PNG, JPG, WebP or SVG logo.');
        const tmp = join(tmpdir(), `animagen-logo-${Date.now()}${ext}`);
        await d.saveUpload(req, tmp, 20 * 1024 * 1024);
        return { ok: true, file: tmp };
      }
      const m = /^\/api\/p\/([^/]+)\/character-add$/.exec(path);
      if (m) {
        // A library character into this project, standing in one scene or all of them.
        const id = decodeURIComponent(m[1]);
        const b = await d.body(req);
        const spec = lib.getCharacter(String(b.character ?? ''));
        if (!spec) throw fail(404, 'no such character');
        const l = load(d.dirOf(id));
        const existing = Object.entries(l.project.characters ?? {}).find(([, s]) => JSON.stringify(s.name) === JSON.stringify(spec.name) && s.kind === spec.kind);
        const cid = existing?.[0] ?? uniqueCid(l, lib.safeId(String(b.character)).replace(/-/g, '_'));
        const ops = existing ? [] : lib.installOps(l.project, l.dir, cid, spec);
        const fmt = l.project.formats[0];
        const portrait = fmt.h > fmt.w * 1.1;
        const hgt = Math.round(Number(b.h ?? (portrait ? fmt.h * 0.22 : fmt.h * 0.5)));
        const scenes = b.scene === 'all' ? l.project.scenes : l.project.scenes.filter((s) => s.id === b.scene);
        if (!scenes.length) throw fail(400, 'no such scene');
        const added: string[] = [];
        for (const s of scenes) {
          let lid = `${s.id}_${cid}`;
          for (let k = 2; s.layers.some((x) => x.id === lid); k++) lid = `${s.id}_${cid}${k}`;
          const layer: Layer = { id: lid, type: 'character', name: spec.name ?? cid, anchor: 'center', props: { character: cid, h: hgt, x: Math.round(Number(b.x ?? (portrait ? -fmt.w * 0.3 : fmt.w * 0.32))), y: Math.round(Number(b.y ?? fmt.h * 0.38)), expression: 'happy', talk: 1 } };
          ops.push({ op: 'add', path: `/scenes/${s.id}/layers/-`, value: layer });
          added.push(lid);
        }
        const out = d.humanPatch(l, ops, `added ${spec.name ?? 'a character'}`);
        return { ok: true, rev: out.project.meta.rev, character: cid, layers: added };
      }
      return undefined;
    },
  };
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
function uniqueCid(l: Loaded, base: string) {
  let id = base || 'character';
  for (let k = 2; l.project.characters?.[id]; k++) id = `${base}${k}`;
  return id;
}
void readFileSync;
