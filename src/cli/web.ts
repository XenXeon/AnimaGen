// `web` verbs (new, bake, gpu) and the bake that render/still/publish run first.
// The bake code (and the browser) only loads when a project has web layers.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Layer, Project } from '../schema/types.js';
import { patchProject, type Loaded } from '../project/store.js';
import type { GpuMode } from '../render/webbrowser.js';
import type { WebBakeReport } from '../render/webbake.js';

export function hasWebLayers(p: Project): boolean {
  const walk = (ls: Layer[] = []): boolean => ls.some((l) => l.type === 'web' || walk(l.children));
  return p.scenes.some((s) => walk(s.layers));
}

export interface BakeFor { scale: number; range?: [number, number]; formatId?: string; gpu?: string; force?: boolean; layer?: string; progress?: boolean; json?: boolean }

/** Bakes the project's web layers if it has any (render, still, publish and `web bake` call this). */
export async function bakeFor(l: Loaded, o: BakeFor): Promise<WebBakeReport | undefined> {
  if (!hasWebLayers(l.project)) return undefined;
  const { bakeWebLayers } = await import('../render/webbake.js');
  let last = 0;
  return bakeWebLayers(l.project, l.dir, {
    scale: o.scale, range: o.range, formatId: o.formatId, gpu: o.gpu as GpuMode | undefined, force: o.force, layer: o.layer,
    // Same "@progress done total" lines as the render, so Studio's job bar shows the bake too.
    onProgress: o.progress ? (d, n) => { if (d === n || Date.now() - last > 250) { last = Date.now(); process.stderr.write(`@progress ${d} ${n}\n`); } }
      : o.json ? undefined : (d, n, id) => { if (Date.now() - last > 500) { last = Date.now(); process.stderr.write(`\r  baking web layer ${id} ${d}/${n}`); } },
  });
}

/** Render scale for a format: output width over design width. */
export function scaleFor(p: Project, width: number | undefined, formatId: string | undefined, fallback: number): number {
  const fmt = p.formats.find((f) => f.id === formatId) ?? p.formats[0];
  return width ? width / fmt.w : fallback;
}

const starter = (id: string) => `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; font-family: system-ui, sans-serif; }
  #root { width: 100%; height: 100%; display: grid; place-items: center; align-content: center; gap: 2vh; }
  .card { padding: 4vh 6vw; border-radius: 3vh; background: linear-gradient(135deg, #6d5dfc, #22d3ee); color: #fff; font-size: 8vh; font-weight: 700;
          animation: rise 1.2s cubic-bezier(.2, .8, .2, 1) both; }
  .sub { color: #fff; font-size: 3.5vh; opacity: .85; animation: fade .8s ease-out 1s both; }
  @keyframes rise { from { transform: translateY(20vh) scale(.9); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes fade { from { opacity: 0; } to { opacity: .85; } }
</style></head>
<body>
<div id="root" data-composition-id="${id}" data-duration="5">
  <div class="card">Hello from the web</div>
  <div class="sub">Any HTML, CSS, SVG, canvas or WebGL</div>
</div>
<script>
  // AnimaGen seeks this page frame by frame. This seek pauses every CSS animation and
  // transition (and anything else on the Web Animations API) at the asked time. For canvas,
  // WebGL or a library timeline, draw the moment t yourself inside seek(t).
  // The layer's vars arrive as window.__animagenVars.
  window.__hf = {
    duration: 5,
    seek(t) { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; } },
  };
</script>
</body></html>
`;

/** `web new <name>`: a starter page in web/<name>/ and a layer showing it. */
export function webNew(l: Loaded, name: string, o: { scene?: string; size?: string; who: string; expectRev?: number; force?: boolean }) {
  const id = name.replace(/[^A-Za-z0-9_-]/g, '-');
  const rel = `web/${id}/index.html`;
  const file = join(l.dir, 'web', id, 'index.html');
  if (existsSync(file) && !o.force) throw Object.assign(new Error(`${rel} already exists (pass --force to overwrite)`), { code: 'E_EXISTS' });
  const scene = l.project.scenes.find((s) => s.id === (o.scene ?? l.project.scenes[0]?.id));
  if (!scene) throw Object.assign(new Error(`no scene ${o.scene ?? ''}`), { code: 'E_NOT_FOUND' });
  const fmt = l.project.formats[0];
  const [w, h] = o.size ? o.size.toLowerCase().split('x').map(Number) : [fmt.w, fmt.h];
  if (!(w > 0 && h > 0)) throw Object.assign(new Error('--size WxH, e.g. 1280x720'), { code: 'E_ARGS' });
  mkdirSync(join(l.dir, 'web', id), { recursive: true });
  writeFileSync(file, starter(id));
  const layer = { id, type: 'web', anchor: 'center', web: { src: rel }, props: { x: 0, y: 0, w, h } };
  const res = patchProject(l, [{ op: 'add', path: `/scenes/${scene.id}/layers/-`, value: layer }], { who: o.who, expectRev: o.expectRev });
  return { loaded: res.loaded, layer: id, file };
}

/** `web gpu`: which renderer the browser's WebGL gets on this machine. */
export async function webGpu(gpu?: string) {
  const { launchBrowser } = await import('../render/webbrowser.js');
  const b = await launchBrowser({ gpu: gpu as GpuMode | undefined });
  try { return { renderer: b.renderer, gpu: b.gpu, webgl: b.renderer !== 'no webgl' }; } finally { await b.close(); }
}

/** `web add <name>`: a HyperFrames registry block or component as a web layer. */
export async function webAdd(l: Loaded, name: string, o: { scene?: string; vars?: string; who: string; expectRev?: number }) {
  const { addRegistryItem } = await import('../project/webregistry.js');
  const vars: Record<string, string> = {};
  for (const kv of (o.vars ?? '').split(',').filter(Boolean)) { const i = kv.indexOf('='); if (i > 0) vars[kv.slice(0, i).trim()] = kv.slice(i + 1); }
  const scene = l.project.scenes.find((s) => s.id === (o.scene ?? l.project.scenes[0]?.id));
  if (!scene) throw Object.assign(new Error(`no scene ${o.scene ?? ''}`), { code: 'E_NOT_FOUND' });
  const r = await addRegistryItem(l.dir, l.project, name, { vars });
  const res = patchProject(l, [{ op: 'add', path: `/scenes/${scene.id}/layers/-`, value: r.layer }], { who: o.who, expectRev: o.expectRev });
  return { loaded: res.loaded, layer: r.layer.id, files: r.files, credit: r.credit, pageDuration: r.duration };
}
