// The three "brains" that turn an idea into a plan:
//   claude - the user's installed Claude Code, run headless (no API key)
//   local  - a small open model bundled with AnimaGen (llama.cpp + Qwen 3 4B), offline
//   noai   - no model at all: Wikipedia + classic extractive summarising (noai.ts)
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, mkdirSync, renameSync, createWriteStream, copyFileSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { tmpdir, cpus } from 'node:os';
import { planPrompt, planSchema, scenesFor, normalizePlan, type VideoPlan } from './plan.js';
import { planNoAI } from './noai.js';

export type BrainId = 'claude' | 'local' | 'noai';
export interface PlanRequest {
  idea: string; seconds?: number; lengthNote?: string; audience?: string; presenter?: boolean;
  /** Claude also designs: it picks every scene's shot from the shot library (shotlist.ts). */
  designer?: boolean;
  /** Claude model alias: opus (default, strongest), sonnet, haiku. */
  model?: string;
  /** A second pass where Claude reviews the draft against a teaching checklist and fixes it (default on). */
  review?: boolean;
}
export const CLAUDE_MODELS: Record<string, string> = { opus: 'Claude Opus (best)', sonnet: 'Claude Sonnet (faster)', haiku: 'Claude Haiku (fastest)' };
const modelOf = (m?: string) => (m && CLAUDE_MODELS[m] ? m : process.env.ANIMAGEN_CLAUDE_MODEL ?? 'opus');
export type Progress = (msg: string, frac?: number) => void;

// ---- availability ---------------------------------------------------------------------
export function modelsDir(): string {
  return resolve(process.env.ANIMAGEN_LLM_DIR ?? join(process.env.ANIMAGEN_ROOT ?? process.cwd(), 'models'));
}
function findLocal(): { server: string | null; model: string | null } {
  const dir = modelsDir();
  const exe = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
  const server = [join(dir, 'llama', exe), join(dir, exe)].find(existsSync) ?? null;
  let model: string | null = null;
  const llm = join(dir, 'llm');
  if (existsSync(llm)) {
    // A model still being written (download in progress) is not usable yet.
    const ggufs = readdirSync(llm).filter((f) => f.endsWith('.gguf') && Date.now() - statSync(join(llm, f)).mtimeMs > 30000 && statSync(join(llm, f)).size > 500e6);
    if (ggufs.length) model = join(llm, ggufs.sort()[0]);
  }
  return { server, model };
}

let claudeOk: boolean | null = null;
export async function brainStatus() {
  if (claudeOk === null) {
    claudeOk = await new Promise<boolean>((res) => {
      const p = spawn(process.platform === 'win32' ? 'claude.exe' : 'claude', ['--version'], { stdio: 'ignore', shell: false });
      p.on('error', () => res(false));
      p.on('close', (c) => res(c === 0));
    });
  }
  const l = findLocal();
  return {
    claude: { ready: claudeOk, note: claudeOk ? 'Uses your Claude Code subscription (no API key). Best quality, ~1-2 min.' : 'Claude Code not found on this computer.' },
    local: { ready: !!(l.server && l.model), note: l.server && l.model ? `Built-in model (${l.model.split(/[\\/]/).pop()}), fully offline. ~3-8 min on this CPU.` : 'Built-in model not installed (models/ folder).' },
    noai: { ready: true, note: 'No AI: Wikipedia facts + keyword-matched graphics. Needs internet. Fast, encyclopedia-style.' },
  };
}

// ---- Claude (headless Claude Code) -----------------------------------------------------
async function planClaude(req: PlanRequest, progress: Progress): Promise<unknown> {
  const prompt = planPrompt(req.idea, { seconds: req.seconds, lengthNote: req.lengthNote, audience: req.audience, svg: true, presenter: req.presenter, designer: req.designer });
  const schema = planSchema({ scenes: req.seconds ? scenesFor(req.seconds) : undefined, svg: true, presenter: req.presenter, designer: req.designer });
  const model = modelOf(req.model);
  const name = CLAUDE_MODELS[model] ?? model;
  const draft = await askClaude(prompt, schema, model, (m, f) => progress(`${name} is writing the script and planning the scenes…`, Math.min(0.55, (f ?? 0) * 0.6)));
  if (req.review === false) return draft;
  // Editor's pass: the same model checks the draft like a demanding teacher and rewrites weak scenes.
  try {
    return await askClaude(`${reviewPrompt()}

THE BRIEF (as given to the writer):
${prompt}

THE DRAFT PLAN:
${JSON.stringify(draft)}`, schema, model, (m, f) => progress(`${name} is reviewing the plan scene by scene…`, 0.6 + Math.min(0.35, (f ?? 0) * 0.4)));
  } catch (e) {
    progress(`The review pass failed (${(e as Error).message.slice(0, 80)}); keeping the first draft.`, 0.95);
    return draft;
  }
}

/** The editor's checklist for the second pass. */
function reviewPrompt(): string {
  return `You are the editor of an animated explainer. Below are the brief and a draft plan written for it. Return the COMPLETE improved plan (same JSON format, every scene), fixing every problem on this checklist:

1. SHOW, DON'T SYMBOLISE. Every scene must show the idea itself. An icon may only stand for a concrete physical thing that is literally being discussed. Replace any icon used as a metaphor or symbol for an abstract idea (a target for a "boundary" or "goal", a car for a "street" or "margin", a question mark for "which one", a shield for "safe", a lock for a "rule", a gear for a "setting", a rocket for "lift" or "boost", a lightbulb for an "idea") with the diagram that shows the real thing.
2. DIAGRAMS FOR EVERYTHING TECHNICAL. Data, geometry, mechanisms, processes, formulas and algorithms get diagrams: scatter for data points, classes, decision boundaries, margins and clustering; graph for functions; chart for real quantities; equation for formulas; flow or code for algorithms; annotate for parts; the physical diagrams for physical processes. Never use a bar chart to mean "two groups".
3. ONE RUNNING EXAMPLE. Introduce one concrete example early and keep using it, building the same diagram up step by step across consecutive scenes, one new element per scene, so the viewer watches the idea being constructed.
4. EVERY EQUATION IS EXPLAINED. Before or after each equation, a scene shows what it means geometrically or in the example. Use proper TeX: \\text{...} for words inside formulas, \\Rightarrow, \\xi, \\|w\\|.
5. NO FILLER. Remove or merge scenes that repeat a point, list vague benefits, or show nothing new. Recaps must show the actual diagrams, not icons.
5b. HOOK AND PACE. The first scene states the question or the surprise in its first 3 seconds (no greeting, no "in this video"); evidence appears within 15 seconds; something new appears every 3-5 seconds early on. Hooks, questions and turning points use layout "statement" (at most one scene in five). Each claim is followed by a scene that shows it. The ending is short and quieter than the opening.
5c. NO SLOP. Remove "Meet X", "Unlock", "the future of", "game-changer", "Not just X, it's Y", triplets of one-word sentences, and any statistic that is not true.
6. ACCURACY. Check every fact, number and formula. Fix mistakes.
7. Keep the narration natural, spoken and beginner-friendly, keep the requested length, keep layout "title" first and "ending" last, and keep any presenter cues sensible.`;
}

// ---- Local model (llama.cpp server, started on demand) -------------------------------------
let server: { proc: ChildProcess; port: number; model: string } | null = null;
async function ensureServer(progress: Progress): Promise<number> {
  const { server: exe, model } = findLocal();
  if (!exe || !model) throw new Error('The built-in model is not installed (expected models/llama/llama-server and models/llm/*.gguf).');
  if (server && server.proc.exitCode === null && server.model === model) return server.port;
  const port = 8131;
  const threads = Math.max(2, Math.min(8, cpus().length));
  progress('Starting the built-in model…', 0.02);
  const proc = spawn(exe, ['-m', model, '--port', String(port), '--host', '127.0.0.1', '-c', '8192', '-t', String(threads), '--no-webui', '-np', '1'], { stdio: 'ignore', windowsHide: true });
  proc.unref(); // never keeps the CLI/server process alive on its own
  server = { proc, port, model };
  proc.on('exit', () => { if (server?.proc === proc) server = null; });
  process.on('exit', () => { try { proc.kill(); } catch { /* ignore */ } });
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return port; } catch { /* loading */ }
    if (proc.exitCode !== null) throw new Error('The built-in model failed to start.');
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error('The built-in model took too long to start.');
}

async function planLocal(req: PlanRequest, progress: Progress): Promise<unknown> {
  const port = await ensureServer(progress);
  const prompt = planPrompt(req.idea, { seconds: req.seconds, lengthNote: req.lengthNote, audience: req.audience, svg: false, presenter: req.presenter });
  const schema = planSchema({ scenes: req.seconds ? scenesFor(req.seconds) : undefined, svg: false, presenter: req.presenter });
  const expect = 140 * scenesFor(req.seconds ?? 180) + 100; // rough output tokens, for the progress bar
  const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'system', content: 'You write accurate, vivid explainer video plans as JSON.' }, { role: 'user', content: prompt }],
      response_format: { type: 'json_schema', json_schema: { name: 'plan', schema } },
      temperature: 0.6, top_p: 0.9, max_tokens: Math.max(6000, 220 * scenesFor(req.seconds ?? 300)), stream: true,
    }),
  });
  if (!r.ok || !r.body) throw new Error(`built-in model error ${r.status}`);
  let text = '', n = 0, buf = '';
  const dec = new TextDecoder();
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try { const d = JSON.parse(data).choices?.[0]?.delta?.content; if (d) { text += d; n++; if (n % 20 === 0) progress(`The built-in model is writing the plan… (${n} words so far)`, Math.min(0.95, 0.05 + n / expect)); } } catch { /* partial */ }
    }
  }
  return JSON.parse(text);
}

// ---- one-click install of the built-in model ---------------------------------------------
export const LOCAL_FILES = {
  runtime: { name: 'llama-b12633-bin-win-cpu-x64.zip', url: 'https://github.com/ggml-org/llama.cpp/releases/download/b12633/llama-b12633-bin-win-cpu-x64.zip', size: 25e6, note: 'llama.cpp runtime (MIT), github.com/ggml-org' },
  model: { name: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf', url: 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf', size: 2.5e9, note: 'Qwen 3 4B (Apache-2.0), huggingface.co/unsloth' },
};

async function download(url: string, out: string, onBytes: (n: number) => void) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`download failed (${r.status}) ${url}`);
  const part = `${out}.part`;
  const ws = createWriteStream(part);
  let n = 0;
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    n += chunk.length; onBytes(n);
    if (!ws.write(chunk)) await new Promise((res) => ws.once('drain', res));
  }
  await new Promise<void>((res, rej) => ws.end((e?: Error | null) => (e ? rej(e) : res())));
  renameSync(part, out);
}

/** Downloads the llama.cpp runtime and the model into models/ (Windows x64 CPU build). */
export async function installLocal(progress: Progress) {
  if (process.platform !== 'win32') throw new Error('One-click install is for Windows; put llama-server and a .gguf model in the models/ folder.');
  const dir = modelsDir();
  mkdirSync(join(dir, 'llama'), { recursive: true });
  mkdirSync(join(dir, 'llm'), { recursive: true });
  const st = findLocal();
  const total = (st.server ? 0 : LOCAL_FILES.runtime.size) + (st.model ? 0 : LOCAL_FILES.model.size);
  let base = 0;
  if (!st.server) {
    const zip = join(dir, LOCAL_FILES.runtime.name);
    await download(LOCAL_FILES.runtime.url, zip, (n) => progress(`Downloading the runtime… ${(n / 1e6).toFixed(0)} MB`, n / total));
    await new Promise<void>((res, rej) => { const p = spawn('tar', ['-xf', zip, '-C', join(dir, 'llama')], { stdio: 'ignore' }); p.on('close', (c) => (c === 0 ? res() : rej(new Error('could not unpack the runtime')))); p.on('error', rej); });
    rmSync(zip, { force: true });
    base = LOCAL_FILES.runtime.size;
  }
  if (!st.model) {
    const out = join(dir, 'llm', LOCAL_FILES.model.name);
    await download(LOCAL_FILES.model.url, out, (n) => progress(`Downloading the model… ${(n / 1e9).toFixed(2)} of 2.5 GB`, (base + n) / total));
  }
}

// ---- generic structured asks (used by AI edits) ---------------------------------------------
/**
 * Ask Claude Code (headless) for JSON matching `schema`. model: sonnet | opus | haiku.
 * No tools, except with `files`: they are copied into its working folder as ref.<ext>
 * (ref2.<ext>, …) and it may only Read them (used to look at reference images).
 */
export async function askClaude(prompt: string, schema: object, model: string, progress: Progress, files: string[] = []): Promise<unknown> {
  const cwd = mkdtempSync(join(tmpdir(), 'animagen-claude-'));
  files.forEach((f, i) => copyFileSync(f, join(cwd, `ref${i ? i + 1 : ''}${extname(f).toLowerCase()}`)));
  const tools = files.length ? ['--tools', 'Read', '--allowedTools', 'Read'] : ['--tools', ''];
  try {
    const out = await new Promise<string>((res, rej) => {
      const p = spawn(process.platform === 'win32' ? 'claude.exe' : 'claude', ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(schema), ...tools, '--strict-mcp-config', '--no-session-persistence', '--model', model], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      let o = '', e = '';
      p.stdout.on('data', (d) => (o += d));
      p.stderr.on('data', (d) => (e += d));
      const started = Date.now();
      const tick = setInterval(() => progress(`Claude (${model}) is working on it…`, Math.min(0.9, 0.05 + (Date.now() - started) / 60000)), 1000);
      p.on('error', (err) => { clearInterval(tick); rej(err); });
      p.on('close', (c) => { clearInterval(tick); c === 0 ? res(o) : rej(new Error(`Claude Code failed: ${(e || o).trim().slice(0, 300)}`)); });
      p.stdin.end(prompt);
    });
    const j = JSON.parse(out);
    if (j.is_error) throw new Error(String(j.result ?? 'Claude returned an error'));
    return j.structured_output ?? JSON.parse(String(j.result).replace(/^```(json)?|```$/g, ''));
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

/** Ask the built-in model for JSON matching `schema` (constrained decoding). */
export async function askLocal(prompt: string, schema: object, progress: Progress): Promise<unknown> {
  const port = await ensureServer(progress);
  progress('The built-in model is working on it…', 0.1);
  const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: 'You edit explainer video plans. Reply with JSON only.' }, { role: 'user', content: prompt }], response_format: { type: 'json_schema', json_schema: { name: 'edit', schema } }, temperature: 0.4, max_tokens: 4000 }),
  });
  if (!r.ok) throw new Error(`built-in model error ${r.status}`);
  const j = await r.json() as { choices?: { message?: { content?: string } }[] };
  return JSON.parse(j.choices?.[0]?.message?.content ?? '{}');
}

export function stopLocal() { try { server?.proc.kill(); } catch { /* ignore */ } server = null; }

/** Idea -> normalised plan, with the chosen brain. */
export async function makePlan(brain: BrainId, req: PlanRequest, progress: Progress): Promise<VideoPlan> {
  const fallbackTitle = req.idea.replace(/^(make|create|explain|a video (about|on)|video (about|on)|tell me)\s+/i, '').slice(0, 60);
  let raw: unknown;
  if (brain === 'claude') raw = await planClaude(req, progress);
  else if (brain === 'local') raw = await planLocal(req, progress);
  else raw = await planNoAI(req, progress);
  const plan = normalizePlan(raw, fallbackTitle);
  if (plan.scenes.length < 2) throw new Error('The plan came back empty. Try rephrasing the idea or another brain.');
  return plan;
}
