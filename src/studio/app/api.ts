// Studio API client.
import { toast } from './ui.js';

export async function getJSON<T = unknown>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j as T;
}
export async function postJSON<T = Record<string, unknown>>(url: string, data: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({ error: r.statusText }));
  if (!r.ok) throw Object.assign(new Error(j.error ?? r.statusText), { status: r.status });
  return j as T;
}

/**
 * Writes for one project are serialized and chain revisions, so quick edits
 * (dragging, typing) never collide with each other. A stale-rev or rejected
 * edit shows the reason and triggers onConflict (reload).
 */
export class ProjectClient {
  rev = 0;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(public id: string, private onConflict: () => void) {}
  base() { return `/api/p/${encodeURIComponent(this.id)}`; }
  post<T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}, o: { quiet?: boolean } = {}): Promise<T | null> {
    const run = async () => {
      try {
        const j = await postJSON<T & { rev?: number }>(`${this.base()}/${action}`, { ...data, expectRev: this.rev });
        if (typeof j.rev === 'number') this.rev = j.rev;
        return j as T;
      } catch (e) {
        if (!o.quiet) toast((e as Error).message, 'err', 4200);
        if ((e as { status?: number }).status === 409 || (e as { status?: number }).status === 422) this.onConflict();
        return null;
      }
    };
    const p = this.chain.then(run, run);
    this.chain = p;
    return p;
  }
  async upload(file: File): Promise<string | null> {
    const r = await fetch(`${this.base()}/upload?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    const j = await r.json();
    if (!r.ok) { toast(j.error ?? 'upload failed', 'err'); return null; }
    return j.path as string;
  }
}
