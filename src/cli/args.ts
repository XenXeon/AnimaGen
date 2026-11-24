// Tiny argv parser: positionals plus --key value / --key=value / --flag.
export interface Args { _: string[]; [k: string]: string | boolean | string[] }

const BOOL = new Set(['json', 'force', 'dry-run', 'open', 'help', 'no-audio', 'labels', 'all', 'fit', 'remove', 'no-voice', 'no-captions', 'plan-only', 'offline', 'apply', 'music', 'sfx', 'no-music', 'no-sfx', 'progress', 'no-video']);

export function parseArgs(argv: string[]): Args {
  const out: Args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const key = eq > 0 ? a.slice(2, eq) : a.slice(2);
      if (eq > 0) out[key] = a.slice(eq + 1);
      else if (BOOL.has(key) || i + 1 >= argv.length || argv[i + 1].startsWith('--')) out[key] = true;
      else out[key] = argv[++i];
    } else out._.push(a);
  }
  return out;
}

export const str = (a: Args, k: string, d?: string) => (typeof a[k] === 'string' ? (a[k] as string) : d);
export const num = (a: Args, k: string, d?: number) => (typeof a[k] === 'string' ? Number(a[k]) : d);
