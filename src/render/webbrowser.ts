// Web layers: a headless Chromium (Edge or Chrome) driven over the DevTools protocol. It opens
// a page, waits for the HyperFrames seek contract (window.__hf.seek), seeks each moment and
// captures it with alpha. GPU through Chrome's ANGLE (Direct3D 11 / Metal / Vulkan, any vendor),
// or SwiftShader on the CPU. Node only.
//
// The seek contract and the runtime pages load come from HyperFrames (Apache-2.0,
// https://github.com/heygen-com/hyperframes); this driver is AnimaGen's own (see spikes/RESULTS.md).
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type GpuMode = 'auto' | 'on' | 'off';

export class WebError extends Error {
  constructor(message: string, public code: 'E_NO_BROWSER' | 'E_WEB_NOT_READY' | 'E_WEB_LOAD' | 'E_STOPPED') { super(message); }
}

/** A Chromium-family browser: ANIMAGEN_BROWSER, then Edge, then Chrome. */
export function findBrowser(): string | null {
  const env = process.env.ANIMAGEN_BROWSER;
  if (env) return existsSync(env) ? env : null;
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean) as string[];
  const cands = process.platform === 'win32'
    ? pf.flatMap((p) => [join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), join(p, 'Google', 'Chrome', 'Application', 'chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'];
  return cands.find((c) => existsSync(c)) ?? null;
}

/** ANGLE backend for hardware: the platform's native graphics API, which every GPU vendor supports. */
function angleFlags(gpu: GpuMode): string[] {
  if (gpu === 'off') return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const native = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'vulkan';
  // --enable-unsafe-swiftshader keeps WebGL working if the GPU can't be used (Chrome falls back).
  return [`--use-angle=${native}`, '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
}

export const isSoftwareRenderer = (r: string) => /swiftshader|llvmpipe|software|no webgl/i.test(r);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A page is ready when it seeks itself (window.__hf.seek) or when HyperFrames' runtime has built it (__renderReady + __player). */
const READY = `!!((window.__hf && typeof window.__hf.seek === 'function') || (window.__renderReady === true && window.__player && typeof (window.__player.renderSeek || window.__player.seek) === 'function'))`;

export interface CaptureRequest {
  url: string;
  /** CSS pixels the page lays out in. */
  viewport: [number, number];
  /** Pixel size of each captured frame (same aspect as the viewport). */
  size: [number, number];
  /** Page seconds to capture, given the page's duration; returns [index, seconds] pairs. */
  plan: (duration: number) => [number, number][];
  transparent: boolean;
  outDir: string;
  readyMs?: number;
  onFrame?: (done: number, total: number) => void;
  signal?: AbortSignal;
}
export interface CaptureResult { duration: number; captured: number[]; network: string[] }

export interface WebBrowser {
  renderer: string;
  gpu: boolean;
  capture(r: CaptureRequest): Promise<CaptureResult>;
  close(): Promise<void>;
}

/** Launches the browser and reads which renderer WebGL got. */
export async function launchBrowser(o: { gpu?: GpuMode } = {}): Promise<WebBrowser> {
  const exe = findBrowser();
  if (!exe) throw new WebError('No Chromium browser found for web layers. Install Edge or Chrome, run scripts/setup.ps1 -Web, or set ANIMAGEN_BROWSER.', 'E_NO_BROWSER');
  const mode: GpuMode = o.gpu ?? ((process.env.ANIMAGEN_WEB_GPU as GpuMode) || 'auto');
  const profile = mkdtempSync(join(tmpdir(), 'animagen-web-'));
  const proc: ChildProcess = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', ...angleFlags(mode), 'about:blank'], { stdio: 'ignore' });
  // Chrome writes its port and browser target to DevToolsActivePort.
  let wsUrl = '';
  for (let i = 0; i < 150 && !wsUrl; i++) {
    await sleep(100);
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) { const [port, path] = readFileSync(f, 'utf8').split('\n'); if (port && path) wsUrl = `ws://127.0.0.1:${port.trim()}${path.trim()}`; }
    if (proc.exitCode !== null) break;
  }
  if (!wsUrl) { proc.kill(); throw new WebError(`${exe} did not start its DevTools endpoint`, 'E_NO_BROWSER'); }

  const ws = new WebSocket(wsUrl);
  await new Promise<void>((res, rej) => { ws.addEventListener('open', () => res()); ws.addEventListener('error', () => rej(new WebError('could not connect to the browser', 'E_NO_BROWSER'))); });
  let id = 0;
  const wait = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>();
  const listeners = new Set<(m: { method: string; params: any; sessionId?: string }) => void>();
  ws.addEventListener('message', (ev) => {
    const d = JSON.parse(String(ev.data));
    if (d.id && wait.has(d.id)) { const w = wait.get(d.id)!; wait.delete(d.id); d.error ? w.rej(new Error(d.error.message)) : w.res(d.result); }
    else if (d.method) for (const l of listeners) l(d);
  });
  const send = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((res, rej) => {
    const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  async function openTab() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cmd = (m: string, p: object = {}) => send(m, p, sessionId);
    const evaluate = async (expression: string, timeoutMs = 15000) => {
      const r = await Promise.race([cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
        sleep(timeoutMs).then(() => { throw new Error(`page did not answer within ${timeoutMs} ms`); })]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    return { targetId, sessionId, cmd, evaluate, close: () => send('Target.closeTarget', { targetId }).catch(() => {}) };
  }

  // Which renderer did WebGL get?
  const probe = await openTab();
  const renderer: string = await probe.evaluate(`(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return 'no webgl'; const x = g.getExtension('WEBGL_debug_renderer_info'); return String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)); })()`).catch(() => 'unknown');
  await probe.close();

  return {
    renderer,
    gpu: !isSoftwareRenderer(renderer),
    async capture(r) {
      const tab = await openTab();
      const consoleErrors: string[] = [];
      const network = new Set<string>();
      const onEvent = (m: { method: string; params: any; sessionId?: string }) => {
        if (m.sessionId !== tab.sessionId) return;
        if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? 'exception');
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description ?? '').join(' '));
        if (m.method === 'Network.requestWillBeSent') {
          const u = String(m.params.request?.url ?? '');
          if (/^https?:/i.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u)) network.add(u);
        }
      };
      listeners.add(onEvent);
      try {
        await tab.cmd('Page.enable'); await tab.cmd('Runtime.enable'); await tab.cmd('Network.enable');
        const dpr = r.size[0] / r.viewport[0];
        await tab.cmd('Emulation.setDeviceMetricsOverride', { width: r.viewport[0], height: r.viewport[1], deviceScaleFactor: dpr, mobile: false });
        if (r.transparent) await tab.cmd('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
        const nav = await tab.cmd('Page.navigate', { url: r.url });
        if (nav.errorText) throw new WebError(`could not load ${r.url}: ${nav.errorText}`, 'E_WEB_LOAD');
        const readyMs = r.readyMs ?? 20000, t0 = Date.now();
        let ready = false;
        while (!ready && Date.now() - t0 < readyMs) {
          if (r.signal?.aborted) throw new WebError('stopped', 'E_STOPPED');
          await sleep(100);
          ready = await tab.evaluate(READY, 5000).catch(() => false);
        }
        if (!ready) throw new WebError(`the page never became ready (window.__hf.seek missing after ${Math.round(readyMs / 1000)} s: give the page a root with data-composition-id and data-duration, or define window.__hf = { duration, seek(t) })${consoleErrors.length ? `; page error: ${consoleErrors[0]}` : ''}`, 'E_WEB_NOT_READY');
        const duration = Number(await tab.evaluate(`(() => { const h = window.__hf || {}; if (typeof h.duration === 'number' && h.duration > 0) return h.duration;
          const pd = window.__player && window.__player.getDuration ? Number(window.__player.getDuration()) : 0; if (pd > 0) return pd;
          const root = document.querySelector('[data-composition-id]'); return root ? Number(root.getAttribute('data-duration')) : 0; })()`)) || 0;
        const plan = r.plan(duration);
        mkdirSync(r.outDir, { recursive: true });
        const captured: number[] = [];
        for (const [idx, t] of plan) {
          if (r.signal?.aborted) throw new WebError('stopped', 'E_STOPPED');
          await tab.evaluate(`(async () => { const t = ${t.toFixed(6)}, h = window.__hf, p = window.__player;
            if (h && typeof h.seek === 'function') await h.seek(t); else await (p.renderSeek ? p.renderSeek(t) : p.seek(t));
            if (window.__hfWaitForSeekCompletion) { try { await window.__hfWaitForSeekCompletion(); } catch {} }
            await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))); })()`);
          const shot = await tab.cmd('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false });
          const file = join(r.outDir, `f${String(idx).padStart(6, '0')}.png`);
          writeFileSync(`${file}.part`, Buffer.from(shot.data, 'base64'));
          renameSync(`${file}.part`, file);
          captured.push(idx);
          r.onFrame?.(captured.length, plan.length);
        }
        return { duration, captured, network: [...network] };
      } finally {
        listeners.delete(onEvent);
        await tab.close();
      }
    },
    async close() {
      try { await send('Browser.close'); } catch { /* already gone */ }
      ws.close(); proc.kill();
      await sleep(200);
      try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold it */ }
    },
  };
}
