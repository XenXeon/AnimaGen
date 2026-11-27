// Node-only side of art direction: the bundled fonts on disk and which looks were used lately.

import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { registerFontFile } from '../render/fonts-node.js';
import type { Look } from './direction.js';

const historyFile = () => join(homedir(), '.animagen', 'looks.json');

/** Looks of the last videos made on this computer, newest first. */
export function recentLooks(): string[] { try { return JSON.parse(readFileSync(historyFile(), 'utf8')).recent ?? []; } catch { return []; } }

export function rememberLook(id: string) {
  try { mkdirSync(dirname(historyFile()), { recursive: true }); writeFileSync(historyFile(), JSON.stringify({ recent: [id, ...recentLooks().filter((x) => x !== id)].slice(0, 6) })); } catch { /* ignore */ }
}

/** Repo font folder (works from src/ and dist/). */
function fontRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const up of ['..', '../..', '../../..']) { const d = resolve(here, up, 'assets', 'fonts'); if (existsSync(d)) return d; }
  return resolve('assets', 'fonts');
}

/** Makes the look's fonts measurable while composing (the export registers the project copies). */
export function registerLookFonts(l: Look) {
  const root = fontRoot();
  for (const f of l.fonts) { const p = join(root, f); if (existsSync(p)) registerFontFile(p, `look:${f}`); }
}

/** Copies the look's fonts into the project and returns the asset entries to add. */
export function installLookFonts(projectDir: string, l: Look): Record<string, { path: string; kind: 'font' }> {
  const out: Record<string, { path: string; kind: 'font' }> = {};
  const root = fontRoot();
  for (const f of l.fonts) {
    const src = join(root, f);
    if (!existsSync(src)) continue;
    const file = f.split('/').pop()!;
    const rel = `assets/fonts/${file}`;
    const dst = join(projectDir, rel);
    if (!existsSync(dst)) { mkdirSync(dirname(dst), { recursive: true }); copyFileSync(src, dst); }
    out[`font_${file.replace(/\.ttf$/, '').replace(/[^a-z0-9]+/gi, '_')}`] = { path: rel, kind: 'font' };
  }
  return out;
}
