// AnimaGen Studio entry: hash router between the home page and the editor.
import { showHome } from './home.js';
import { showEditor, topBoxes } from './editor.js';
import { showPlan } from './generate.js';
import { S } from './state.js';
import { drawAt } from './engine.js';
import { evaluate } from '../../core/evaluate.js';

const root = document.getElementById('app')!;

async function route() {
  const pm = /^#\/plan\/([^/]+)/.exec(location.hash);
  if (pm) { S.playing = false; document.title = 'AnimaGen Studio'; await showPlan(root, decodeURIComponent(pm[1])); return; }
  const m = /^#\/p\/([^/]+)/.exec(location.hash);
  if (m) { document.title = 'AnimaGen Studio'; await showEditor(root, decodeURIComponent(m[1])); }
  else {
    S.playing = false;
    document.title = 'AnimaGen Studio';
    await showHome(root);
  }
}

window.addEventListener('hashchange', () => void route());
void (async () => {
  // Opened as `animagen review --project X`: go straight to that project.
  if (!location.hash) {
    try {
      const cfg = await (await fetch('/api/config')).json();
      if (cfg.openProject) { location.hash = `#/p/${encodeURIComponent(cfg.openProject)}`; return; }
    } catch { /* ignore */ }
  }
  await route();
})();

// Debug/test hook (frame-pacing and smoothness diagnostics).
(window as unknown as { __ag: unknown }).__ag = {
  get state() { return S; },
  drawTo: (c: HTMLCanvasElement, t: number) => drawAt(c, S.prep, t, { style: false }),
  evaluate: (t: number) => evaluate(S.prep, t),
  topBoxes,
};
