// HyperFrames registry items (Apache-2.0, https://github.com/heygen-com/hyperframes) as web
// layers. `web add <name>` copies an item's files into web/<name>/ once; CDN scripts are
// downloaded beside it, so renders never touch the network. Node only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize } from 'node:path';
import type { Layer, Project } from '../schema/types.js';
import { fitRect } from '../core/webtime.js';

/** Pinned registry commit (see spikes/RESULTS.md, "Web layers spike"). */
export const HF_COMMIT = '5a29551';
const REMOTE = `https://raw.githubusercontent.com/heygen-com/hyperframes/${HF_COMMIT}/registry`;
const KINDS = ['blocks', 'components', 'examples'];

interface RegistryItem {
  name: string; type?: string; title?: string; author?: string; license?: string; description?: string;
  dimensions?: { width: number; height: number }; duration?: number;
  variables?: { id: string; default?: string | number | boolean }[];
  files: { path: string; target?: string; type?: string }[];
}

export interface AddedItem { layer: Layer; files: string[]; credit: string; duration?: number }

const safeRel = (p: string) => { const n = normalize(p).replace(/\\/g, '/'); return !n.startsWith('..') && !n.startsWith('/') && !/^[A-Za-z]:/.test(n) ? n : null; };

async function getBytes(url: string): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** The item's manifest and a reader for its files, from a local registry folder or the pinned GitHub commit. */
async function openItem(name: string, registryDir?: string): Promise<{ item: RegistryItem; read: (rel: string) => Promise<Buffer>; url: string }> {
  const local = registryDir ?? process.env.ANIMAGEN_HF_REGISTRY;
  if (local) {
    for (const k of KINDS) {
      const d = join(local, k, name);
      if (existsSync(join(d, 'registry-item.json'))) return { item: JSON.parse(readFileSync(join(d, 'registry-item.json'), 'utf8')), read: async (rel) => readFileSync(join(d, rel)), url: d };
    }
    throw Object.assign(new Error(`no registry item "${name}" in ${local}`), { code: 'E_NOT_FOUND' });
  }
  for (const k of KINDS) {
    const base = `${REMOTE}/${k}/${name}`;
    let manifest: Buffer;
    try { manifest = await getBytes(`${base}/registry-item.json`); } catch { continue; }
    return { item: JSON.parse(manifest.toString('utf8')), read: (rel) => getBytes(`${base}/${rel.split('/').map(encodeURIComponent).join('/')}`), url: `https://github.com/heygen-com/hyperframes/tree/${HF_COMMIT}/registry/${k}/${name}` };
  }
  throw Object.assign(new Error(`no HyperFrames registry item "${name}" (or the registry is unreachable)`), { code: 'E_NOT_FOUND' });
}

/** Downloads <script src="https://…"> into vendor/ and points the page at the local copy. */
async function localizeScripts(html: string, folder: string, files: string[]): Promise<string> {
  const srcs = [...new Set([...html.matchAll(/<script[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]))];
  for (const url of srcs) {
    const file = basename(new URL(url).pathname) || 'script.js';
    const rel = `vendor/${file}`;
    try {
      const bytes = await getBytes(url);
      mkdirSync(join(folder, 'vendor'), { recursive: true });
      writeFileSync(join(folder, rel), bytes);
      files.push(join(folder, rel));
      html = html.split(url).join(rel);
    } catch { /* left as is: lint's web-network rule reports it after a bake */ }
  }
  return html;
}

/** Copies a registry item into web/<name>/ and returns the layer that shows it (not yet in the project). */
export async function addRegistryItem(dir: string, project: Project, name: string, o: { vars?: Record<string, string>; registryDir?: string } = {}): Promise<AddedItem> {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw Object.assign(new Error('registry names are lowercase letters, digits and dashes'), { code: 'E_ARGS' });
  const folder = join(dir, 'web', name);
  if (existsSync(folder)) throw Object.assign(new Error(`web/${name}/ already exists; remove it or rename it first`), { code: 'E_EXISTS' });
  const { item, read, url } = await openItem(name, o.registryDir);
  const files: string[] = [];
  let page: string | null = null;
  for (const f of item.files ?? []) {
    const rel = safeRel(f.path);
    if (!rel) continue;
    const out = join(folder, rel);
    mkdirSync(dirname(out), { recursive: true });
    let bytes = await read(rel);
    if (/\.html?$/i.test(rel)) bytes = Buffer.from(await localizeScripts(bytes.toString('utf8'), dirname(out), files), 'utf8');
    writeFileSync(out, bytes);
    files.push(out);
    if (!page && (f.type === 'hyperframes:composition' || /\.html?$/i.test(rel))) page = `web/${name}/${rel}`;
  }
  if (!page) throw Object.assign(new Error(`registry item "${name}" has no HTML page`), { code: 'E_WEB_LOAD' });
  const vars: Record<string, string | number | boolean> = {};
  for (const v of item.variables ?? []) if (v.default !== undefined) vars[v.id] = v.default;
  Object.assign(vars, o.vars ?? {});
  const fmt = project.formats[0];
  const vp: [number, number] | undefined = item.dimensions ? [item.dimensions.width, item.dimensions.height] : undefined;
  const fit = vp ? fitRect('contain', vp[0], vp[1], fmt.w, fmt.h) : { dw: fmt.w, dh: fmt.h };
  const author = item.author ?? 'HeyGen HyperFrames';
  const license = item.license ?? 'Apache-2.0';
  const credit = `"${item.title ?? name}" by ${author} (${license}), from the HyperFrames registry`;
  const taken = new Set(project.scenes.flatMap((s) => s.layers.map((l) => l.id)));
  let id = name; for (let i = 2; taken.has(id); i++) id = `${name}-${i}`;
  const layer: Layer = {
    id, type: 'web', anchor: 'center', name: item.title ?? name,
    web: { src: page, ...(Object.keys(vars).length ? { vars } : {}), ...(vp ? { viewport: vp } : {}), source: { library: 'hyperframes', id: name, license, author, credit, url } },
    props: { x: 0, y: 0, w: Math.round(fit.dw), h: Math.round(fit.dh) },
  } as Layer;
  return { layer, files, credit, duration: item.duration };
}
