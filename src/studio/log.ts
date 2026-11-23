// Studio's log file (~/.animagen/studio.log): starts, crashes and memory pressure, with the
// memory in use at the time, so a crash can be explained afterwards. Kept small.
import { appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const LOG_FILE = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'studio.log');

export function memLine(): string {
  const m = process.memoryUsage();
  const mb = (x: number) => `${Math.round(x / 2 ** 20)} MB`;
  return `rss ${mb(m.rss)}, heap ${mb(m.heapUsed)}, external ${mb(m.external)}`;
}

export function studioLog(msg: string) {
  try {
    mkdirSync(join(LOG_FILE, '..'), { recursive: true });
    try { if (statSync(LOG_FILE).size > 2 * 1024 * 1024) renameSync(LOG_FILE, LOG_FILE + '.old'); } catch { /* no log yet */ }
    appendFileSync(LOG_FILE, `${new Date().toISOString()} [${memLine()}] ${msg}\n`);
  } catch { /* logging must never fail the app */ }
}
