// S4/S5 parity cases. Each case draws into a 480x270 canvas with the standard
// Canvas 2D API. Rendered by Node (skia-canvas, @napi-rs/canvas) and by Chrome,
// then pixel-diffed.
import { drawScene } from './scenes.mjs';

export const W = 480, H = 270;

const BLENDS = ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];

function blendCase(mode) {
  return (ctx) => {
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#ff3b30'); g.addColorStop(0.5, '#34c759'); g.addColorStop(1, '#007aff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = mode;
    const g2 = ctx.createLinearGradient(0, 0, 0, H);
    g2.addColorStop(0, '#ffcc00'); g2.addColorStop(1, '#5856d6');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 110, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  };
}

const bg = (ctx, c = '#fff') => { ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); };

export const CASES = {
  'scene-flat': (ctx) => drawScene(ctx, 'flat', 1, W, H),
  'scene-heavy': (ctx) => drawScene(ctx, 'heavy', 1, W, H),
  'scene-kinetic': (ctx) => drawScene(ctx, 'kinetic', 1, W, H),
  'text-arial': (ctx) => { bg(ctx); ctx.fillStyle = '#000'; ctx.font = '48px Arial'; ctx.fillText('Hamburgefonstiv 123', 10, 80); ctx.font = 'bold 32px Arial'; ctx.fillText('The quick brown fox', 10, 160); },
  'text-segoe': (ctx) => { bg(ctx); ctx.fillStyle = '#000'; ctx.font = '44px "Segoe UI"'; ctx.fillText('Kinetic Typography', 10, 100); },
  'letter-spacing': (ctx) => { bg(ctx); ctx.fillStyle = '#000'; ctx.font = '40px Arial'; ctx.letterSpacing = '12px'; ctx.fillText('SPACED OUT', 10, 120); ctx.letterSpacing = '0px'; },
  'filter-blur': (ctx) => { bg(ctx); ctx.filter = 'blur(8px)'; ctx.fillStyle = '#e63946'; ctx.fillRect(140, 60, 200, 150); ctx.filter = 'none'; },
  'filter-drop-shadow': (ctx) => { bg(ctx); ctx.filter = 'drop-shadow(10px 10px 6px rgba(0,0,0,0.6))'; ctx.fillStyle = '#457b9d'; ctx.beginPath(); ctx.arc(240, 135, 80, 0, Math.PI * 2); ctx.fill(); ctx.filter = 'none'; },
  'shadow-blur': (ctx) => { bg(ctx); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 20; ctx.shadowOffsetX = 8; ctx.shadowOffsetY = 8; ctx.fillStyle = '#2a9d8f'; ctx.fillRect(140, 60, 200, 150); },
  'gradients': (ctx) => {
    const l = ctx.createLinearGradient(0, 0, W, H); l.addColorStop(0, '#264653'); l.addColorStop(1, '#e9c46a');
    ctx.fillStyle = l; ctx.fillRect(0, 0, W, H);
    const r = ctx.createRadialGradient(240, 135, 10, 240, 135, 120); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
    if (ctx.createConicGradient) { const c = ctx.createConicGradient(0, 400, 70); c.addColorStop(0, 'red'); c.addColorStop(0.5, 'blue'); c.addColorStop(1, 'red'); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(400, 70, 50, 0, Math.PI * 2); ctx.fill(); }
  },
  'strokes-dash': (ctx) => { bg(ctx); ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.setLineDash([20, 10]); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(20, 200); ctx.bezierCurveTo(120, 20, 360, 260, 460, 60); ctx.stroke(); ctx.setLineDash([]); },
  'round-rect-clip': (ctx) => { bg(ctx, '#222'); ctx.save(); ctx.beginPath(); ctx.roundRect(60, 40, 360, 190, 40); ctx.clip(); const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#f72585'); g.addColorStop(1, '#4cc9f0'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); },
  ...Object.fromEntries(BLENDS.map((m) => ['blend-' + m, blendCase(m)])),
};

// S5: variable font weight sweep using Windows' built-in variable font Bahnschrift.
// If weights interpolate continuously, ink coverage rises smoothly; if they snap
// to named instances, consecutive weights produce identical ink.
export const VF_WEIGHTS = [100, 200, 300, 350, 400, 450, 500, 600, 700, 800, 900];
export function drawWeight(ctx, w) {
  bg(ctx);
  ctx.fillStyle = '#000';
  ctx.font = `${w} 64px Bahnschrift`;
  ctx.fillText('Weight', 20, 150);
}
export function inkCount(data) {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) n += 255 - data[i];
  return Math.round(n / 255);
}
