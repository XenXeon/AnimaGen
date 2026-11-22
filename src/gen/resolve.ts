// Finds a graphic for every plan item, from four sources in order:
//   1. the built-in procedural library (consistent style, offline),
//   2. a drawing the AI made for this item (svg),
//   3. open-source illustrations fetched from Iconify (MIT/Apache/CC-BY sets, cached),
//   4. a generated fallback disc with the initial (always works).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Layer } from '../schema/types.js';
import type { PlanItem, VideoPlan } from './plan.js';
import { fallbackGraphic, makeGraphic, matchGraphic } from './graphics.js';
import { svgToLayer } from './svg.js';

export interface Credit { item: string; source: string; license: string; url?: string }
export interface Resolved { layer: Layer; source: 'library' | 'ai' | 'online' | 'generated'; credit?: Credit }

const CACHE = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'icons');
// Colourful flat sets first (they read as illustrations), then mono sets recoloured to the palette.
const SETS: { prefix: string; license: string; mono: boolean }[] = [
  { prefix: 'fluent-emoji-flat', license: 'MIT (Microsoft Fluent Emoji)', mono: false },
  { prefix: 'noto', license: 'Apache-2.0 (Google Noto Emoji)', mono: false },
  { prefix: 'healthicons', license: 'MIT (Health Icons)', mono: true },
  { prefix: 'streamline-flex-color', license: 'CC-BY-4.0 (Streamline)', mono: false },
  { prefix: 'tabler', license: 'MIT (Tabler Icons)', mono: true },
];

async function fetchText(url: string, ms = 8000): Promise<string | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'AnimaGen (local video tool)' } });
    clearTimeout(t);
    return r.ok ? await r.text() : null;
  } catch { return null; }
}

/** Searches Iconify for `query`; returns {svg, set, name} from the best set, cached on disk. */
export async function fetchIcon(query: string): Promise<{ svg: string; set: typeof SETS[number]; name: string } | null> {
  const q = query.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
  if (!q) return null;
  mkdirSync(CACHE, { recursive: true });
  const memo = join(CACHE, `q-${q.replace(/\s+/g, '_')}.json`);
  if (existsSync(memo)) {
    try {
      const m = JSON.parse(readFileSync(memo, 'utf8'));
      if (!m) return null;
      const f = join(CACHE, `${m.prefix}--${m.name}.svg`);
      if (existsSync(f)) return { svg: readFileSync(f, 'utf8'), set: SETS.find((s) => s.prefix === m.prefix)!, name: m.name };
    } catch { /* refetch */ }
  }
  for (const set of SETS) {
    const res = await fetchText(`https://api.iconify.design/search?query=${encodeURIComponent(q)}&prefix=${set.prefix}&limit=8`);
    if (!res) continue;
    let icons: string[] = [];
    try { icons = JSON.parse(res).icons ?? []; } catch { continue; }
    // Prefer names that contain the query words.
    const words = q.split(' ');
    icons.sort((a, b) => score(b) - score(a));
    function score(n: string) { const nm = n.split(':')[1] ?? n; return words.filter((w) => nm.includes(w)).length * 10 - nm.length / 10; }
    // Only icons whose name really contains the word (search also returns loose matches,
    // e.g. "dot" -> "dotted-face"): a wrong picture is worse than a plain generated one.
    const sing = (w: string) => w.replace(/(ies)$/, 'y').replace(/(ses|xes|ches|shes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, '$1');
    const want = words.map(sing);
    const good = icons.filter((full) => { const toks = (full.split(':')[1] ?? '').split('-').map(sing); return want.every((w) => toks.includes(w)); });
    for (const full of good.slice(0, 3)) {
      const name = full.split(':')[1];
      const svg = await fetchText(`https://api.iconify.design/${set.prefix}/${name}.svg`);
      if (!svg || !svg.includes('<svg')) continue;
      writeFileSync(join(CACHE, `${set.prefix}--${name}.svg`), svg);
      writeFileSync(memo, JSON.stringify({ prefix: set.prefix, name }));
      return { svg, set, name };
    }
  }
  writeFileSync(memo, 'null');
  return null;
}

export async function resolveItem(item: PlanItem, id: string, i: number, o: { online: boolean }): Promise<Resolved> {
  const lib = matchGraphic(item.visual) ?? matchGraphic(item.label ?? '');
  if (lib) return { layer: makeGraphic(lib, id)!, source: 'library' };
  if (item.svg) {
    const l = svgToLayer(item.svg, { idPrefix: id, size: 200, color: '{color.accent}' });
    if (l && (l.children?.length ?? 0) >= 2) return { layer: l, source: 'ai', credit: { item: item.visual, source: 'drawn by the AI for this video', license: 'yours' } };
  }
  if (o.online) {
    for (const q of [item.visual, item.label, item.visual.split(' ').pop()].filter((x, k, a): x is string => !!x && a.indexOf(x) === k)) {
      const hit = await fetchIcon(q);
      if (!hit) continue;
      const l = svgToLayer(hit.svg, { idPrefix: id, size: 200, color: hit.set.mono ? '{color.accent3}' : undefined });
      if (l) return { layer: l, source: 'online', credit: { item: item.visual, source: `${hit.set.prefix}:${hit.name} via Iconify`, license: hit.set.license, url: `https://icon-sets.iconify.design/${hit.set.prefix}/${hit.name}/` } };
    }
  }
  return { layer: fallbackGraphic(item.label ?? item.visual, id, i), source: 'generated' };
}

/** Resolves every item of every scene. Keyed "sceneIndex:itemIndex". */
export async function resolvePlan(plan: VideoPlan, o: { online: boolean; onItem?: (done: number, total: number) => void }): Promise<Map<string, Resolved>> {
  const out = new Map<string, Resolved>();
  const all = plan.scenes.flatMap((s, si) => s.items.map((it, ii) => ({ si, ii, it })));
  let done = 0;
  // A few at a time: fast, and polite to the public API.
  const queue = [...all];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      out.set(`${job.si}:${job.ii}`, await resolveItem(job.it, `gfx${job.si}_${job.ii}`, job.ii + job.si, o));
      o.onItem?.(++done, all.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}
