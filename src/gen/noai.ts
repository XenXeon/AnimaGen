// "No AI" brain: no language model at all. Finds the topic on (Simple English)
// Wikipedia, ranks sentences with a TextRank-style graph (word overlap), keeps
// the most central ones in reading order, and picks layouts and visuals with
// keyword rules. Factual but encyclopedic; text is CC BY-SA (credited).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { PlanScene, VideoPlan } from './plan.js';
import { matchGraphic, GRAPHICS } from './graphics.js';
import { scenesFor } from './plan.js';
import type { PlanRequest, Progress } from './brains.js';

const STOP = new Set('a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those there their they them he she his her we you your our i me my can could will would should may might must do does did done has have had not no nor so than then too very just also into over under about after before between through during without within up down out off again further once here when where why how all any both each few more most other some such only own same s t don now which who whom what while because until against among per via one two'.split(' '));
const words = (s: string) => s.toLowerCase().match(/[a-z][a-z'-]+/g)?.filter((w) => !STOP.has(w) && w.length > 2) ?? [];

const WIKI_CACHE = join(process.env.ANIMAGEN_CACHE ?? join(homedir(), '.animagen'), 'wiki');
/** Wikipedia API call: cached on disk for a week, with polite back-off on rate limits. */
async function wiki(host: string, params: Record<string, string>) {
  const u = `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`;
  mkdirSync(WIKI_CACHE, { recursive: true });
  const f = join(WIKI_CACHE, `${createHash('sha1').update(u).digest('hex')}.json`);
  if (existsSync(f) && Date.now() - statSync(f).mtimeMs < 7 * 86400e3) return JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown>;
  for (const wait of [0, 2000, 6000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const r = await fetch(u, { headers: { 'user-agent': 'AnimaGen/0.1 (local, offline-first video tool)', 'api-user-agent': 'AnimaGen/0.1' } });
    if (r.status === 429 || r.status >= 500) continue;
    if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
    const j = await r.json() as Record<string, unknown>;
    writeFileSync(f, JSON.stringify(j));
    return j;
  }
  throw new Error('Wikipedia is busy right now (rate limited). Try again in a minute, or use an AI brain.');
}

/** Topic words from a free-form idea ("make a video explaining how vaccines work" -> "vaccines"). */
export function topicOf(idea: string): string {
  return idea.toLowerCase()
    .replace(/\b(make|create|generate|produce|a|an|the|short|quick|simple|video|explainer|animation|animated|about|on|that|which|explains?|explaining|showing|shows?|how|what|why|is|are|do|does|work|works|working|happen|happens|for|kids|beginners|me|please|i|want)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || idea;
}

interface Article { title: string; host: string; sentences: string[] }

const GOOD_SECTION = /(mechanism|how|function|process|works?|effect|biology|cause|structure|types?|use|action|response|production|life cycle|overview|description|principle)/i;
const BAD_SECTION = /(history|etymology|society|culture|controvers|economics|legal|regulation|references|notes|see also|external|further|sources|bibliography|gallery|in popular|related|other websites|trivia|criticism|research|development)/i;

/** Lead + explanatory sections, split into clean sentences (headings never leak into text). */
function articleSentences(wikitext: string): string[] {
  const out: string[] = [];
  let heading = '';
  for (const block of wikitext.split(/\n(?==+[^=]+=+\s*\n)/)) {
    const hm = /^(=+)\s*([^=]+?)\s*=+\s*\n/.exec(block);
    if (hm) heading = hm[2];
    const body = hm ? block.slice(hm[0].length) : block;
    const keep = !heading || (GOOD_SECTION.test(heading) && !BAD_SECTION.test(heading));
    if (!keep) continue;
    for (const para of body.split(/\n+/)) {
      if (!/[.!?]\s*$/.test(para.trim())) continue; // headings, captions, list stubs
      out.push(...para.replace(/\([^()]*\)/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/).map((x) => x.trim()));
    }
  }
  return out.filter((x) => {
    const n = x.split(' ').length;
    return n >= 6 && n <= 32 && /[.!?]$/.test(x) && !/[:;]$/.test(x) && !/^(See|This article|For other)/.test(x)
      && !/\b\w{16,}\b/.test(x) && !/\d-\w|\w\d\w/.test(x); // chemical names, codes
  });
}

async function findArticle(idea: string): Promise<Article | null> {
  const q = topicOf(idea);
  const got: Article[] = [];
  for (const host of ['simple.wikipedia.org', 'en.wikipedia.org']) {
    const s = await wiki(host, { action: 'query', list: 'search', srsearch: q, srlimit: '3' });
    const hits = ((s.query as { search?: { title: string }[] })?.search ?? []);
    for (const h of hits) {
      const e = await wiki(host, { action: 'query', prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: h.title });
      const pages = (e.query as { pages?: Record<string, { extract?: string; title: string }> })?.pages ?? {};
      const p = Object.values(pages)[0];
      if (p?.extract && p.extract.length > 600) { got.push({ title: p.title, host, sentences: articleSentences(p.extract) }); break; }
    }
  }
  if (!got.length) return null;
  // Simple English first (readable), topped up with the English article's explanation.
  const [first, ...rest] = got;
  const seen = new Set(first.sentences);
  return { title: first.title, host: first.host, sentences: [...first.sentences, ...rest.flatMap((r) => r.sentences.filter((x) => !seen.has(x)))] };
}

/** TextRank: sentence centrality by shared content words, with a lead bias. */
function rank(ss: string[], topic: string[]): number[] {
  const ws = ss.map((s) => new Set(words(s)));
  const n = ss.length;
  const sim = (i: number, j: number) => { let c = 0; for (const w of ws[i]) if (ws[j].has(w)) c++; return c / (Math.log(ws[i].size + 1) + Math.log(ws[j].size + 1) + 1e-6); };
  let score = Array(n).fill(1 / n);
  for (let it = 0; it < 20; it++) {
    const next = Array(n).fill(0.15 / n);
    for (let i = 0; i < n; i++) {
      let tot = 0; const row: number[] = [];
      for (let j = 0; j < n; j++) { const v = i === j ? 0 : sim(i, j); row.push(v); tot += v; }
      if (tot) for (let j = 0; j < n; j++) next[j] += 0.85 * score[i] * (row[j] / tot);
    }
    score = next;
  }
  const anaphoric = /^(this|these|those|that|it|its|they|their|such|however|also|because of this|as a result|therefore|in addition|for example|but|and|so)\b/i;
  const explains = /\b(works?|cause[sd]?|makes?|helps?|protects?|teach|train|learns?|produces?|recogni[sz]es?|fights?|attacks?|uses?|called|means?|happens?)\b/i;
  return score.map((s, i) => s * (anaphoric.test(ss[i]) ? 0.04 : 1) * (explains.test(ss[i]) ? 1.35 : 1) * (1 + 0.6 / (1 + i / 4)) * (1 + 0.4 * topic.filter((t) => ws[i].has(t)).length) * (1 + 0.25 * [...ws[i]].filter((w) => matchGraphic(w)).length));
}

const ACTION_RULES: [RegExp, PlanScene['action']][] = [
  [/\b(destroy|kill|eliminat|eat|swallow)/i, 'destroy'], [/\b(attack|invad)/i, 'attack'], [/\b(infect|enter)/i, 'enter'],
  [/\b(bind|attach|stick|latch|mark)/i, 'bind'], [/\b(protect|block|defend|prevent|shield)/i, 'protect'],
  [/\b(produc|make|release|creat|manufactur)/i, 'produce'], [/\b(recogni|detect|identif|remember)/i, 'recognize'], [/\b(become|turn into|transform|change)/i, 'transform'],
];

function visualsOf(s: string): { visual: string; label: string; word: string }[] {
  // Library tags found as whole words/phrases in the sentence (longest first, one per graphic).
  const low = s.toLowerCase();
  const found: { visual: string; label: string; word: string; pos: number }[] = [];
  const seen = new Set<string>();
  const tags = Object.entries(GRAPHICS).flatMap(([name, g]) => g.tags.map((t) => ({ name, t }))).sort((x, y) => y.t.length - x.t.length);
  for (const { name, t } of tags) {
    if (seen.has(name) || t.length < 3) continue;
    const m = new RegExp(`\\b(${t.replace(/[-]/g, '[- ]?')})(s|es)?\\b`, 'i').exec(low);
    if (!m) continue;
    if (found.some((f) => m.index >= f.pos && m.index < f.pos + f.visual.length)) continue;
    seen.add(name);
    const shown = s.slice(m.index, m.index + m[0].length);
    found.push({ visual: t, label: cap(shown), word: shown.split(/\s+/)[0], pos: m.index });
  }
  if (!found.length) {
    // Most specific content word (longest) for an online lookup.
    const w = words(s).filter((x) => !/(ing|ed|ly)$/.test(x)).sort((a, b) => b.length - a.length)[0];
    if (w) found.push({ visual: w, label: cap(w), word: w, pos: low.indexOf(w) });
  }
  return found.sort((a, b) => a.pos - b.pos).slice(0, 3).map(({ visual, label, word }) => ({ visual, label, word }));
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

function captionOf(s: string): string {
  const ws = words(s).filter((w) => w.length > 3);
  return cap(ws.slice(0, 3).join(' '));
}

/** Patterns a sentence can show as a diagram without understanding it. */
function diagramOf(s: string, visuals: string[]): PlanScene['diagram'] | undefined {
  const years = [...s.matchAll(/\b(1[0-9]\d\d|20\d\d)\b/g)];
  if (years.length >= 2) {
    const clauses = s.split(/[,;]|\band\b/).map((c) => c.trim()).filter(Boolean);
    const steps = years.map((y) => {
      const c = clauses.find((x) => x.includes(y[1])) ?? s;
      const what = c.replace(y[1], '').replace(/\b(in|by|around|until|from|since|of)\s*$/i, '').replace(/^\W+|\W+$/g, '').split(/\s+/).slice(0, 5).join(' ');
      return `${y[1]}: ${what || 'event'}`;
    });
    return { type: 'timeline', steps };
  }
  const deg = /(\d+(?:\.\d+)?)\s*(?:°|degrees?)/i.exec(s);
  if (deg && visuals.length) return { type: 'angle', degrees: Math.min(80, Number(deg[1])) };
  const pcts = [...s.matchAll(/([A-Za-z][A-Za-z ]{0,24}?)\s*(?:\(|about|around|is|of|at)?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/g)];
  if (pcts.length >= 2) return { type: 'chart', chart: 'bar', labels: pcts.map((m) => m[1].trim().split(/\s+/).slice(-2).join(' ')), values: pcts.map((m) => Number(m[2])), unit: '%' };
  return undefined;
}

export async function planNoAI(req: PlanRequest, progress: Progress): Promise<VideoPlan> {
  progress('Looking the topic up on Wikipedia…', 0.1);
  const art = await findArticle(req.idea);
  if (!art) throw new Error('Could not find this topic on Wikipedia. Try a simpler topic name (e.g. "vaccines"), or use an AI brain.');
  progress(`Reading "${art.title}" and picking the key facts…`, 0.4);
  const opener = /^(this|these|those|that|it|its|they|their|such|however|also|because of this|as a result|therefore|in addition|for example|but|and|so)\b/i;
  const standalone = art.sentences.filter((x) => !opener.test(x));
  const ss = standalone.length >= 3 ? standalone : art.sentences;
  const topic = words(art.title + ' ' + topicOf(req.idea));
  const n = scenesFor(req.seconds ?? 120);
  const budget = Math.round((req.seconds ?? 120) * 2.4);
  const scores = rank(ss, topic);
  const order = ss.map((s, i) => i).sort((a, b) => scores[b] - scores[a]);
  const pick: number[] = [];
  let wc = 0;
  for (const i of order) {
    if (pick.length >= n - 2) break;
    const len = ss[i].split(' ').length;
    if (wc + len > budget * 1.1 && pick.length >= 2) continue;
    // Avoid near-duplicates.
    const w = new Set(words(ss[i]));
    if (pick.some((j) => { const o = words(ss[j]).filter((x) => w.has(x)).length; return o / Math.max(1, w.size) > 0.6; })) continue;
    pick.push(i); wc += len;
  }
  pick.sort((a, b) => a - b);
  const title = art.title;
  const scenes: PlanScene[] = [];
  const heroVis = visualsOf(title)[0] ?? { visual: title.toLowerCase(), label: title, word: title.split(' ')[0] };
  const q = /^\s*(how|why|what)\b/i.test(req.idea) ? req.idea.trim().replace(/[.?!]*$/, '?') : `What is ${title.toLowerCase()}, and how does it work?`;
  scenes.push({ narration: q.charAt(0).toUpperCase() + q.slice(1), caption: title, layout: 'title', items: [heroVis], action: 'none' });
  for (const i of pick) {
    const s = ss[i];
    const vis = visualsOf(s);
    const num = /(\d[\d,.]*\s*(%|percent|million|billion|trillion|thousand|hundred|years|days)?)/i.exec(s);
    let layout: PlanScene['layout'] = vis.length >= 3 ? 'steps' : vis.length === 2 ? 'interaction' : 'hero';
    let action: PlanScene['action'] = 'none';
    if (num && num[1].replace(/\D/g, '').length >= 2 && !/^1[5-9]\d\d|20\d\d$/.test(num[1].trim())) layout = 'stat';
    else if (vis.length === 2) {
      const rule = ACTION_RULES.find(([re]) => re.test(s));
      if (rule) action = rule[1]; else layout = /\b(unlike|whereas|instead|compared|while|but)\b/i.test(s) ? 'compare' : 'steps';
    } else if (/\b(cop(y|ies)|multipl|million|billion|spread|grow|many)\b/i.test(s) && vis.length === 1) layout = 'multiply';
    else if (/\b(first|then|next|finally|after)\b/i.test(s) && vis.length >= 2) layout = 'steps';
    const caption = vis.length ? vis.filter((v) => v.visual !== topic.join(' ')).slice(0, 2).map((v) => v.label).join(' & ') || captionOf(s) : captionOf(s);
    const diagram = diagramOf(s, vis.map((v) => v.visual));
    if (diagram) { scenes.push({ narration: s, caption, layout: 'diagram', items: vis.length ? vis.slice(0, 1) : [heroVis], action: 'none', diagram }); continue; }
    scenes.push({ narration: s, caption, layout, items: vis.length ? vis : [heroVis], action, ...(layout === 'stat' && num ? { number: num[1].trim() } : {}) });
  }
  scenes.push({ narration: `And that is ${title.toLowerCase()}, in a nutshell.`, caption: title, layout: 'ending', items: [heroVis], action: 'none' });
  progress('Plan ready.', 1);
  return { title, summary: `Facts from Wikipedia's article "${title}".`, scenes, sources: [`https://${art.host}/wiki/${encodeURIComponent(art.title.replace(/ /g, '_'))} (CC BY-SA 4.0)`] };
}
