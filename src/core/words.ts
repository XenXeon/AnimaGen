// Spoken-word cue helpers (words come from `audio voiceover` / `audio align`).
import type { Word } from '../schema/types.js';

export const normWord = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}']/gu, '');

/** "12" = index; "trillion" = first match; "trillion#2" = second match. */
export function findWord(words: Word[], key: string): Word | undefined {
  if (/^\d+$/.test(key)) return words[+key];
  const [txt, nth] = key.split('#');
  const want = normWord(txt);
  let k = 0;
  for (const w of words) if (normWord(w.text) === want && ++k === (nth ? +nth : 1)) return w;
  return undefined;
}

/** Index of the first occurrence of a run of words (normalised), at or after `from`. -1 if absent. */
export function findWordRun(words: Word[], run: string[], from = 0): number {
  const want = run.map(normWord).filter(Boolean);
  if (!want.length) return -1;
  outer: for (let i = Math.max(0, from); i + want.length <= words.length; i++) {
    for (let j = 0; j < want.length; j++) if (normWord(words[i + j].text) !== want[j]) continue outer;
    return i;
  }
  return -1;
}
