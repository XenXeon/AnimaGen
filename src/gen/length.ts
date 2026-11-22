// Free-form video length ("45 seconds", "3 min", "1:30", "as short as possible",
// "as long as it needs") -> target seconds, or a note for the brain to decide.

export interface LengthSpec { seconds?: number; note: string }

export function parseLength(input: string | number | undefined): LengthSpec {
  if (typeof input === 'number' && isFinite(input) && input > 0) return { seconds: Math.max(10, Math.round(input)), note: `${Math.round(input)} seconds` };
  const t = String(input ?? '').trim().toLowerCase();
  if (!t) return { seconds: 60, note: 'about 1 minute' };
  const mmss = /(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(t);
  if (mmss) {
    const s = mmss[3] !== undefined ? Number(mmss[1]) * 3600 + Number(mmss[2]) * 60 + Number(mmss[3]) : Number(mmss[1]) * 60 + Number(mmss[2]);
    if (s > 0) return { seconds: Math.max(10, s), note: t };
  }
  let total = 0, found = false;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b|seconds?|secs?|s\b)/g)) {
    const n = Number(m[1]);
    const u = m[2];
    total += /^h/.test(u) ? n * 3600 : /^m/.test(u) ? n * 60 : n;
    found = true;
  }
  if (!found) { const bare = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(t); if (bare) { total = Number(bare[1]) * (Number(bare[1]) <= 15 ? 60 : 1); found = true; } }
  if (found && total > 0) return { seconds: Math.max(10, Math.round(total)), note: t };
  if (/as short as possible|shortest|tiny|super short|very short/.test(t)) return { seconds: 25, note: 'as short as possible while still explaining it clearly' };
  if (/as long as (it|you) (needs?|takes?|want)|as long as possible|as long as needed|complete|in[- ]depth|thorough|detailed|everything/.test(t)) return { note: 'as long as the topic needs to be explained completely and in depth (do not cut important parts)' };
  if (/short|quick|brief/.test(t)) return { seconds: 40, note: t };
  if (/long|deep/.test(t)) return { seconds: 300, note: t };
  return { seconds: 60, note: t };
}
