// Phase 3 verbs: voiceover (TTS), align (user recording), visemes, captions.
// Heavy lifting is done by audio/animagen_audio.py (Kokoro, faster-whisper, Rhubarb).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Layer, MotionInstance, Project, Scene, Word } from '../schema/types.js';
import { patchProject, type Loaded } from '../project/store.js';
import type { PatchOp } from '../project/idpath.js';
import { Tokens, toFrames } from '../core/tokens.js';
import { zones } from '../core/layoutzones.js';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');

function python(): string {
  const cands = [process.env.ANIMAGEN_PY, join(repo, 'audio', '.venv', 'Scripts', 'python.exe'), join(repo, 'audio', '.venv', 'bin', 'python'),
    join(repo, 'spikes', 'audio', '.venv', 'Scripts', 'python.exe'), join(repo, 'spikes', 'audio', '.venv', 'bin', 'python')];
  for (const c of cands) if (c && existsSync(c)) return c;
  return 'python';
}

function helper(args: string[]): Record<string, unknown> {
  const script = join(repo, 'audio', 'animagen_audio.py');
  const r = spawnSync(python(), ['-I', script, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const line = (r.stdout ?? '').trim().split('\n').filter(Boolean).pop();
  if (!line) throw Object.assign(new Error(`audio helper failed: ${(r.stderr ?? '').trim().split('\n').slice(-3).join(' | ') || 'no output'}`), { code: 'E_AUDIO' });
  const j = JSON.parse(line);
  if (!j.ok) throw Object.assign(new Error(j.error?.message ?? 'audio helper error'), { code: j.error?.code ?? 'E_AUDIO' });
  return j;
}

interface AlignedWord { w: string; start: number; end: number; p: number; matched: boolean }

/** VO script assembled from beats in scene order, remembering which scene each word belongs to. */
function scriptFromBeats(p: Project): { text: string; sceneOfWord: string[] } {
  const parts: string[] = [];
  const sceneOfWord: string[] = [];
  for (const s of p.scenes) for (const id of s.beatIds ?? []) {
    const vo = p.story?.beats?.find((b) => b.id === id)?.vo?.trim();
    if (!vo) continue;
    parts.push(vo);
    for (const _ of vo.split(/\s+/).filter(Boolean)) sceneOfWord.push(s.id);
  }
  return { text: parts.join(' '), sceneOfWord };
}

function toWords(aligned: AlignedWord[], fps: number, startFrame: number): Word[] {
  return aligned.map((w) => ({ text: w.w, f0: +(startFrame + w.start * fps).toFixed(2), f1: +(startFrame + w.end * fps).toFixed(2), p: w.p }));
}

/** Scene durations so each scene starts just before its first spoken word ("the voice is the clock"). */
function fitScenes(p: Project, words: Word[], sceneOfWord: string[], fps: number): Record<string, number> {
  const preRoll = Math.round(0.2 * fps);
  const tokens = Tokens.from(p.tokens as Record<string, unknown>);
  const tail = toFrames(tokens.get('pace.endCard'), fps);
  const firstWord = new Map<string, number>();
  sceneOfWord.forEach((sid, i) => { if (!firstWord.has(sid)) firstWord.set(sid, i); });
  const starts: number[] = [];
  p.scenes.forEach((s, k) => {
    const wi = firstWord.get(s.id);
    starts.push(k === 0 ? 0 : wi !== undefined && words[wi] ? Math.max(starts[k - 1] + 1, Math.round(words[wi].f0) - preRoll) : starts[k - 1] + s.durationFrames);
  });
  // Scenes with no words keep their length; shift later starts accordingly.
  const out: Record<string, number> = {};
  p.scenes.forEach((s, k) => {
    if (k < p.scenes.length - 1) out[s.id] = Math.max(1, starts[k + 1] - starts[k]);
    else {
      const last = words[words.length - 1];
      out[s.id] = Math.max(s.durationFrames, Math.ceil((last?.f1 ?? 0) - starts[k]) + tail);
    }
  });
  return out;
}

function upsertTrack(p: Project, id: string, path: string, startFrame: number): PatchOp[] {
  const tracks = [...(p.audio?.tracks ?? []).filter((t) => t.id !== id), { id, path, startFrame }];
  return [
    { op: 'add', path: '/audio', value: { ...(p.audio ?? {}), tracks } },
    { op: 'add', path: '/assets', value: { ...(p.assets ?? {}), [id]: { path, kind: 'audio' } } },
  ];
}

export interface AudioOpts { who: string; expectRev?: number; changeRequest?: string }

export function voiceover(l: Loaded, a: { script?: string; voice?: string; speed?: number; fit?: boolean; startFrame?: number; model?: string }, o: AudioOpts) {
  const p = l.project, fps = p.timebase.fps;
  let text: string, sceneOfWord: string[] = [];
  if (a.script) text = (existsSync(a.script) ? readFileSync(a.script, 'utf8') : a.script).trim();
  else ({ text, sceneOfWord } = scriptFromBeats(p));
  if (!text) throw Object.assign(new Error('no script: pass --script <file|"text"> or write story.beats[].vo for the scenes'), { code: 'E_NO_SCRIPT' });
  const adir = join(l.dir, 'audio');
  mkdirSync(adir, { recursive: true });
  const scriptFile = join(adir, 'vo-script.txt');
  writeFileSync(scriptFile, text);
  const wav = join(adir, 'vo.wav');
  const tts = helper(['tts', '--text-file', scriptFile, '--out', wav, '--voice', a.voice ?? 'af_heart', '--speed', String(a.speed ?? 1)]);
  const al = helper(['align', '--wav', wav, '--script-file', scriptFile, '--model', a.model ?? 'small']);
  const startFrame = a.startFrame ?? Math.round(0.3 * fps);
  const words = toWords(al.words as AlignedWord[], fps, startFrame);
  const ops: PatchOp[] = [...upsertTrack(p, 'vo', 'audio/vo.wav', startFrame), { op: 'add', path: '/cues', value: { ...(p.cues ?? {}), words } }];
  if (p.brief) ops.push({ op: 'add', path: '/brief/voice', value: 'tts' });
  let durations: Record<string, number> | undefined;
  if (a.fit) {
    if (!sceneOfWord.length) throw Object.assign(new Error('--fit needs the script to come from story.beats[].vo (so words map to scenes)'), { code: 'E_FIT' });
    durations = fitScenes(p, words, sceneOfWord, fps);
    for (const [sid, d] of Object.entries(durations)) ops.push({ op: 'replace', path: `/scenes/${sid}/durationFrames`, value: d });
  }
  const res = patchProject(l, ops, { who: o.who, expectRev: o.expectRev, changeRequest: o.changeRequest });
  return { loaded: res.loaded, out: { wav, duration: tts.duration, synthSec: tts.synthSec, asrSec: al.asrSec, words: words.length, matchedRatio: al.matchedRatio, durations } };
}

export function alignRecording(l: Loaded, a: { file: string; script?: string; startFrame?: number; model?: string; fit?: boolean }, o: AudioOpts) {
  const p = l.project, fps = p.timebase.fps;
  const src = resolve(a.file);
  if (!existsSync(src)) throw Object.assign(new Error(`no such file ${src}`), { code: 'E_NO_FILE' });
  const adir = join(l.dir, 'audio');
  mkdirSync(adir, { recursive: true });
  const name = basename(src);
  const dest = join(adir, name);
  if (resolve(dest) !== src) copyFileSync(src, dest);
  let scriptFile: string | undefined, sceneOfWord: string[] = [];
  if (a.script) { scriptFile = join(adir, 'vo-script.txt'); writeFileSync(scriptFile, existsSync(a.script) ? readFileSync(a.script, 'utf8') : a.script); }
  else if (a.fit) {
    const sb = scriptFromBeats(p);
    if (sb.text) { scriptFile = join(adir, 'vo-script.txt'); writeFileSync(scriptFile, sb.text); sceneOfWord = sb.sceneOfWord; }
  }
  const al = helper(['align', '--wav', dest, ...(scriptFile ? ['--script-file', scriptFile] : []), '--model', a.model ?? 'small']);
  const startFrame = a.startFrame ?? 0;
  const words = toWords(al.words as AlignedWord[], fps, startFrame);
  const ops: PatchOp[] = [...upsertTrack(p, 'vo', `audio/${name}`, startFrame), { op: 'add', path: '/cues', value: { ...(p.cues ?? {}), words } }];
  if (p.brief) ops.push({ op: 'add', path: '/brief/voice', value: 'user-vo' });
  let durations: Record<string, number> | undefined;
  if (a.fit && sceneOfWord.length) {
    durations = fitScenes(p, words, sceneOfWord, fps);
    for (const [sid, d] of Object.entries(durations)) ops.push({ op: 'replace', path: `/scenes/${sid}/durationFrames`, value: d });
  }
  const res = patchProject(l, ops, { who: o.who, expectRev: o.expectRev, changeRequest: o.changeRequest });
  return { loaded: res.loaded, out: { file: dest, duration: al.duration, asrSec: al.asrSec, words: words.length, source: al.source, matchedRatio: al.matchedRatio, transcript: al.transcript, durations } };
}

export function visemes(l: Loaded, o: AudioOpts) {
  const p = l.project, fps = p.timebase.fps;
  const vo = p.audio?.tracks.find((t) => t.id === 'vo');
  if (!vo) throw Object.assign(new Error('no "vo" audio track; run audio voiceover or audio align first'), { code: 'E_NO_VO' });
  const script = join(l.dir, 'audio', 'vo-script.txt');
  const r = helper(['visemes', '--wav', join(l.dir, vo.path), ...(existsSync(script) ? ['--script-file', script] : [])]);
  const start = vo.startFrame ?? 0;
  const cues = (r.cues as { start: number; end: number; value: string }[]).map((c) => ({ f0: +(start + c.start * fps).toFixed(2), f1: +(start + c.end * fps).toFixed(2), v: c.value }));
  const res = patchProject(l, [{ op: 'add', path: '/cues', value: { ...(p.cues ?? {}), visemes: cues } }], { who: o.who, expectRev: o.expectRev, changeRequest: o.changeRequest });
  return { loaded: res.loaded, out: { visemes: cues.length } };
}

/**
 * Generates caption layers synced to cues.words, per scene: groups of up to
 * maxWords, broken at punctuation and pauses. Re-running replaces cap_* layers.
 */
export function captions(l: Loaded, a: { maxWords?: number; position?: 'bottom' | 'center' | 'top'; size?: number; remove?: boolean }, o: AudioOpts) {
  const p = l.project, fps = p.timebase.fps;
  const words = p.cues?.words ?? [];
  if (!words.length && !a.remove) throw Object.assign(new Error('no cues.words; run audio voiceover or audio align first'), { code: 'E_NO_WORDS' });
  const fmt = p.formats[0];
  const maxWords = a.maxWords ?? 4;
  // Same zones the scene layouts use, so captions never sit on top of content or leave the safe area.
  const tk = Tokens.from(p.tokens as Record<string, unknown>);
  const sv = fmt.safe ? (tk.resolve(fmt.safe) as { inset?: number[] } | undefined)?.inset : undefined;
  const z = zones(fmt.w, fmt.h, (sv && sv.length === 4 ? sv : [0.05, 0.05, 0.05, 0.05]) as [number, number, number, number]);
  const size = a.size ?? z.caption.size;
  const y = a.position === 'top' ? -fmt.h * 0.34 : a.position === 'center' ? 0 : z.caption.y;
  const starts: number[] = [];
  let acc = 0;
  for (const s of p.scenes) { starts.push(acc); acc += s.durationFrames; }
  const sceneIdx = (f: number) => { let k = 0; starts.forEach((st, i) => { if (st <= f) k = i; }); return k; };

  // 1) Phrases: break at punctuation, pauses (>0.6 s) and scene cuts.
  type Group = { i0: number; i1: number; scene: number };
  const phrases: Group[] = [];
  let cur: Group | null = null;
  words.forEach((w, i) => {
    const sc = sceneIdx(w.f0);
    const prev = words[i - 1];
    const brk = !cur || cur.scene !== sc || /[.!?;:,]$/.test(prev?.text ?? '') || (prev && w.f0 - prev.f1 > 0.6 * fps);
    if (brk) { cur = { i0: i, i1: i, scene: sc }; phrases.push(cur); } else cur!.i1 = i;
  });
  // 2) Long phrases split into balanced chunks ("Every single one / of them is / a tiny factory."),
  //    never leaving a one-word orphan when a phrase is just over the limit.
  const groups: Group[] = [];
  for (const ph of phrases) {
    const n = ph.i1 - ph.i0 + 1;
    const chunks = n <= maxWords + 1 ? 1 : Math.ceil(n / maxWords);
    const size = Math.ceil(n / chunks);
    for (let k = 0; k < n; k += size) groups.push({ i0: ph.i0 + k, i1: Math.min(ph.i1, ph.i0 + k + size - 1), scene: ph.scene });
  }

  const scenes: Scene[] = JSON.parse(JSON.stringify(p.scenes));
  for (const s of scenes) {
    s.layers = s.layers.filter((x) => !x.id.startsWith('cap_'));
    s.motions = (s.motions ?? []).filter((m) => !m.target.startsWith('cap_'));
  }
  if (!a.remove) groups.forEach((g, n) => {
    const s = scenes[g.scene];
    const id = `cap_${s.id}_${n + 1}`;
    const text = words.slice(g.i0, g.i1 + 1).map((w) => w.text).join(' ');
    const layer: Layer = {
      id, type: 'text', anchor: 'center', role: 'caption',
      props: { x: Math.round(z.cx), y: Math.round(y), text, size, weight: 650, color: '{color.fg}', font: '{type.family.body}', maxWidth: z.caption.maxWidth },
      effects: { shadow: { color: 'rgba(0,0,0,0.65)', blur: 14, y: 2 } },
    };
    s.layers.push(layer);
    const motions: MotionInstance[] = [{ id: `m_${id}_in`, preset: 'text.speak', target: id, at: 0, params: { fromWord: g.i0 } }];
    const next = groups[n + 1];
    const sceneStart = starts[g.scene], sceneEnd = sceneStart + s.durationFrames;
    const lastEnd = Math.round(words[g.i1].f1 - sceneStart); // scene-relative
    const lastShown = Math.round(words[g.i1].f0 - sceneStart) + 2; // last word visible by now
    const lead = 2, exitDur = 4;
    let exitStart: number | null = null, dur = exitDur;
    if (next && next.scene === g.scene) {
      // Fully gone by the time the next group appears (no overlap), even when words are back to back.
      const nextIn = Math.round(words[next.i0].f0 - sceneStart) - lead;
      exitStart = Math.min(nextIn - 1, Math.max(lastShown, nextIn - exitDur));
      dur = Math.max(1, nextIn - exitStart);
    } else {
      // Silence follows: hold 0.8 s after the last word, unless the scene ends first (the cut removes it).
      const t = lastEnd + Math.round(0.8 * fps);
      if (t < sceneEnd - sceneStart - exitDur) exitStart = t;
    }
    if (exitStart !== null) motions.push({ id: `m_${id}_out`, preset: 'exit.default', target: id, at: exitStart, params: { dur, toScale: 1 } });
    s.motions = [...(s.motions ?? []), ...motions];
  });
  const ops: PatchOp[] = scenes.map((s) => ({ op: 'replace', path: `/scenes/${s.id}`, value: s }));
  const res = patchProject(l, ops, { who: o.who, expectRev: o.expectRev, changeRequest: o.changeRequest });
  return { loaded: res.loaded, out: { groups: a.remove ? 0 : groups.length, removed: !!a.remove } };
}
