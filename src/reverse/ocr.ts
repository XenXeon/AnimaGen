// Reading on-screen text offline with the OCR engine built into Windows 10/11
// (Windows.Media.Ocr, through a small PowerShell script). No model to download.
// Elsewhere it reports "unavailable": no text is read, and lettering stays inside the cut-outs.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface OcrWord { text: string; x: number; y: number; w: number; h: number }
export interface OcrLine extends OcrWord { words: OcrWord[] }
export interface OcrPage { file: string; lines: OcrLine[] }

function script(): string | null {
  const roots = [process.env.ANIMAGEN_ROOT, join(dirname(fileURLToPath(import.meta.url)), '..'), join(dirname(fileURLToPath(import.meta.url)), '..', '..')].filter(Boolean) as string[];
  for (const r of roots) { const f = join(r, 'scripts', 'ocr.ps1'); if (existsSync(f)) return f; }
  return null;
}

export const ocrAvailable = () => process.platform === 'win32' && !!script();

/** OCR a batch of images (one PowerShell process for all of them). */
export function ocrImages(files: string[]): Promise<OcrPage[]> {
  const s = script();
  if (process.platform !== 'win32' || !s || !files.length) return Promise.resolve(files.map((file) => ({ file, lines: [] })));
  return new Promise((res) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', s, ...files], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const chunks: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => chunks.push(d));
    p.on('close', () => {
      // Decode once (a character split across chunks would otherwise turn into U+FFFD).
      const out = Buffer.concat(chunks).toString('utf8');
      const pages: OcrPage[] = [];
      for (const line of out.split(/\r?\n/)) {
        const t = line.trim();
        if (!t.startsWith('{')) continue;
        try {
          const j = JSON.parse(t) as { file: string; lines?: OcrLine[] | OcrLine };
          const lines = Array.isArray(j.lines) ? j.lines : j.lines ? [j.lines] : [];
          pages.push({ file: j.file, lines: lines.map((l) => ({ ...l, words: Array.isArray(l.words) ? l.words : l.words ? [l.words as unknown as OcrWord] : [] })) });
        } catch { /* skip */ }
      }
      res(files.map((file) => pages.find((pg) => pg.file === file) ?? { file, lines: [] }));
    });
    p.on('error', () => res(files.map((file) => ({ file, lines: [] }))));
  });
}
