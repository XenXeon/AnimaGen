// Web-layer spike: can we seek-and-capture HTML pages frame-exact with alpha, on the GPU
// (ANGLE) or on SwiftShader, through @hyperframes/engine or our own CDP driver? How fast?
//   node spikes/web/spike.mjs [engine|cdp|all]
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] ?? 'all';
const OUT = join(here, 'out'); mkdirSync(OUT, { recursive: true });
const EDGE = `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const server = createServer((req, res) => {
  const p = join(here, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(here) || !existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const results = [];

async function cdpRun(page, gpu) {
  const port = 9400 + Math.floor(Math.random() * 400);
  const angle = gpu ? ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ag-web-'))}`, '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1920,1080', ...angle, 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(150); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const wait = new Map();
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.rej(new Error(d.error.message)) : w.res(d.result); } });
  const cdp = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => { const r = await Promise.race([cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }), sleep(15000).then(() => { throw new Error('evaluate timeout: ' + e.slice(0, 80)); })]); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await cdp('Page.navigate', { url: `${BASE}/${page}` });
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) { await sleep(100); ready = await ev('!!((window.__hf && typeof window.__hf.seek === "function") || (window.__player && typeof window.__player.seek === "function"))').catch(() => false); }
  const hfKeys = await ev('JSON.stringify({ hf: window.__hf ? Object.keys(window.__hf) : null, player: window.__player ? Object.keys(window.__player) : null, renderReady: !!window.__renderReady, w: Object.keys(window).filter(k => k.startsWith("__")) })');
  if (!ready) { ws.close(); proc.kill(); return { path: 'cdp', page, gpu, ready, hfKeys }; }
  const duration = await ev('window.__hf ? window.__hf.duration : -1');
  const renderer = await ev(`(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return 'no webgl'; const x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); })()`);
  const N = Number(process.env.N ?? 60), t0 = performance.now(); console.error(page, gpu ? 'gpu' : 'sw', renderer);
  for (let f = 0; f < N; f++) {
    await ev(`(async () => { await (window.__hf && window.__hf.seek ? window.__hf : window.__player).seek(${(f / 30).toFixed(4)}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (f % 40 === 0) writeFileSync(join(OUT, `${page.replace('.html', '')}-${gpu ? 'gpu' : 'sw'}-f${f}.png`), Buffer.from(shot.data, 'base64'));
  }
  const fps = N / ((performance.now() - t0) / 1000);
  ws.close(); proc.kill();
  return { path: 'cdp', page, gpu, ready, hfKeys, duration, renderer, fps: +fps.toFixed(1) };
}

async function engineRun(page) {
  try {
    process.env.PRODUCER_HEADLESS_SHELL_PATH ??= EDGE;
    const eng = await import('@hyperframes/engine');
    const lease = await eng.acquireBrowser({ captureMode: 'screenshot' });
    const session = eng.createCaptureSession({ browser: lease.browser, url: `${BASE}/${page}`, width: 1920, height: 1080, fps: 30 });
    await eng.initializeSession(session);
    const t0 = performance.now(); const N = 60;
    for (let f = 0; f < N; f++) await eng.captureFrame(session, f, join(OUT, `${page.replace('.html', '')}-engine-f${String(f).padStart(3, '0')}.png`));
    const fps = N / ((performance.now() - t0) / 1000);
    await eng.closeCaptureSession(session); await lease.release();
    return { path: 'engine', page, ok: true, fps: +fps.toFixed(1) };
  } catch (e) {
    return { path: 'engine', page, ok: false, error: String(e?.message ?? e).split('\n').slice(0, 4).join(' | ') };
  }
}

for (const page of (process.env.PAGES ?? 'gsap.html,three.html').split(',')) {
  if (mode === 'all' || mode === 'cdp') for (const gpu of (process.env.GPU ?? 'on,off').split(',').map((g) => g === 'on')) { try { results.push(await cdpRun(page, gpu)); } catch (e) { results.push({ path: 'cdp', page, gpu, error: e.message }); } }
  if (mode === 'all' || mode === 'engine') results.push(await engineRun(page));
}
console.log(JSON.stringify(results, null, 1));
server.close();
process.exit(0);
