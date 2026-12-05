// JSON Schema validation (ajv) with JSON Pointer locations, plus id checks.
import Ajv from 'ajv';
import schema from '../schema/project.schema.json';
import type { Layer, Project } from '../schema/types.js';

export interface Finding {
  code: string;
  severity: 'error' | 'warn' | 'info';
  category: 'schema' | 'pipeline' | 'timing' | 'layout' | 'look' | 'motion' | 'assets';
  message: string;
  scene?: string;
  target?: string;
  /** Global frame (for timeline findings). */
  frame?: number;
  /** ID path into the project file. */
  path?: string;
  fix?: string;
}

let validator: ReturnType<Ajv['compile']> | null = null;

export function validateSchema(p: unknown): Finding[] {
  if (!validator) validator = new Ajv({ allErrors: true, strict: false }).compile(schema);
  if (validator(p)) return [];
  return (validator.errors ?? []).slice(0, 50).map((e) => ({
    code: 'schema',
    severity: 'error' as const,
    category: 'schema' as const,
    path: e.instancePath || '/',
    message: `${e.instancePath || '/'} ${e.message}${e.params && 'additionalProperty' in e.params ? `: "${(e.params as { additionalProperty: string }).additionalProperty}"` : ''}${e.params && 'allowedValues' in e.params ? ` (${(e.params as { allowedValues: string[] }).allowedValues.join(', ')})` : ''}`,
  }));
}

export function validateIds(p: Project): Finding[] {
  const out: Finding[] = [];
  const seen = new Map<string, string>();
  const claim = (id: string, where: string) => {
    if (seen.has(id)) out.push({ code: 'id-unique', severity: 'error', category: 'schema', message: `id "${id}" used twice (${seen.get(id)} and ${where})`, path: where });
    else seen.set(id, where);
  };
  for (const s of p.scenes ?? []) {
    claim(s.id, `/scenes/${s.id}`);
    const walk = (ls: { id: string; children?: unknown[] }[], base: string) => {
      for (const l of ls) {
        claim(l.id, `${base}/${l.id}`);
        if (l.children) walk(l.children as { id: string }[], `${base}/${l.id}/children`);
      }
    };
    walk(s.layers ?? [], `/scenes/${s.id}/layers`);
    for (const m of s.motions ?? []) claim(m.id, `/scenes/${s.id}/motions/${m.id}`);
    for (const k of s.storyboard?.keyframes ?? []) claim(k.id, `/scenes/${s.id}/storyboard/keyframes/${k.id}`);
    for (const c of s.comments ?? []) claim(c.id, `/scenes/${s.id}/comments/${c.id}`);
  }
  for (const b of p.story?.beats ?? []) claim(b.id, `/story/beats/${b.id}`);
  return out;
}

/** Web layers name a page (or a registry block) and the page file exists. Node only (reads the disk). */
export function validateWeb(p: Project, dir: string, exists: (path: string) => boolean): Finding[] {
  const out: Finding[] = [];
  const walk = (ls: Layer[], base: string, scene: string) => {
    for (const l of ls) {
      const path = `${base}/${l.id}`;
      if (l.type === 'web') {
        const w = l.web ?? {};
        const parts = (w.src ?? '').split(/[\/]/);
        if (!w.src) out.push({ code: 'web-source', severity: 'error', category: 'assets', scene, target: l.id, path: `${path}/web`, message: w.block ? `${l.id} names registry item "${w.block}" but has no page: run \`web add ${w.block}\` to copy it into the project` : `${l.id} is a web layer without a page: set web.src, or use \`web new\` or \`web add\`` });
        else if (/^([A-Za-z]:|[\/])/.test(w.src) || parts.includes('..') || parts.length < 2) out.push({ code: 'web-source', severity: 'error', category: 'assets', scene, target: l.id, path: `${path}/web/src`, message: `${l.id}: the page must sit in its own folder inside the project (e.g. web/<name>/index.html), not ${w.src}: the whole folder is served and hashed` });
        else if (w.src && !exists(`${dir}/${w.src}`)) out.push({ code: 'web-source', severity: 'error', category: 'assets', scene, target: l.id, path: `${path}/web/src`, message: `${l.id}: page file not found: ${w.src}` });
      }
      if (l.children) walk(l.children, `${path}/children`, scene);
    }
  };
  for (const s of p.scenes ?? []) walk(s.layers ?? [], `/scenes/${s.id}/layers`, s.id);
  return out;
}
