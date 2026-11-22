// Shared benchmark scenes written against the standard Canvas 2D API.
// The same file runs in skia-canvas, @napi-rs/canvas and the browser.
// All drawing is in a 1920x1080 logical space; callers pass a scale factor.

// Deterministic PRNG (mulberry32) so every binding draws identical content.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE = ['#ff6b6b', '#feca57', '#48dbfb', '#1dd1a1', '#5f27cd', '#ff9ff3', '#54a0ff', '#00d2d3'];
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function background(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, 1080);
  g.addColorStop(0, '#0b1d3a');
  g.addColorStop(1, '#1f4068');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1920, 1080);
}

// Scene A: flat explainer vectors. ~240 shapes, fills + strokes + bezier blobs.
function flat(ctx, t) {
  background(ctx);
  const r = rng(1);
  for (let i = 0; i < 240; i++) {
    const x = r() * 1920, y = r() * 1080, s = 10 + r() * 60;
    const phase = r() * Math.PI * 2;
    ctx.save();
    ctx.translate(x + Math.sin(t * 2 + phase) * 30, y + Math.cos(t * 1.5 + phase) * 20);
    ctx.rotate(t * (r() - 0.5));
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.strokeStyle = '#0b1d3a';
    ctx.lineWidth = 4;
    const kind = i % 3;
    ctx.beginPath();
    if (kind === 0) ctx.rect(-s / 2, -s / 2, s, s);
    else if (kind === 1) ctx.arc(0, 0, s / 2, 0, Math.PI * 2);
    else {
      ctx.moveTo(-s, 0);
      ctx.bezierCurveTo(-s, -s, s, -s, s, 0);
      ctx.bezierCurveTo(s, s * 0.8, -s, s * 0.8, -s, 0);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // A "character": blob body, eyes, mouth.
  const bob = Math.sin(t * 4) * 15;
  ctx.fillStyle = '#feca57';
  ctx.beginPath();
  ctx.ellipse(960, 600 + bob, 180, 200 + bob * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  for (const ex of [900, 1020]) { ctx.beginPath(); ctx.arc(ex, 540 + bob, 30, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#111';
  for (const ex of [905, 1025]) { ctx.beginPath(); ctx.arc(ex, 545 + bob, 14, 0, Math.PI * 2); ctx.fill(); }
}

// Scene B: Kurzgesagt-ish "heavy" frame. Glows (shadowBlur), radial gradients,
// blend modes and a blurred background layer — the expensive stuff.
function heavy(ctx, t) {
  background(ctx);
  const r = rng(2);
  // Soft glowing orbs.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const x = r() * 1920, y = r() * 1080, rad = 40 + r() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, PALETTE[i % PALETTE.length] + 'cc');
    g.addColorStop(1, PALETTE[i % PALETTE.length] + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + Math.sin(t + i) * 40, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // Glowing shapes with drop shadows.
  for (let i = 0; i < 30; i++) {
    const x = 100 + (i % 10) * 180, y = 250 + Math.floor(i / 10) * 260;
    ctx.save();
    ctx.shadowColor = PALETTE[i % PALETTE.length];
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#ffffff';
    ctx.translate(x, y + Math.sin(t * 3 + i) * 20);
    ctx.rotate(t + i);
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-50, -50, 100, 100, 24) : ctx.rect(-50, -50, 100, 100);
    ctx.fill();
    ctx.restore();
  }
  // Big blurred planet via filter.
  ctx.save();
  ctx.filter = 'blur(12px)';
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath();
  ctx.arc(1500, 300, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Scene C: dense kinetic typography. ~350 individually transformed glyphs + headline.
const WORDS = 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG WHILE TINY ROBOTS EXPLAIN QUANTUM PHYSICS'.split(' ');
function kinetic(ctx, t) {
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, 1920, 1080);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = 'bold 40px Arial';
  let k = 0;
  for (let row = 0; row < 14; row++) {
    const word = WORDS[row % WORDS.length] + ' ' + WORDS[(row + 3) % WORDS.length] + ' ' + WORDS[(row + 7) % WORDS.length];
    for (let c = 0; c < word.length; c++, k++) {
      const local = Math.min(1, Math.max(0, (t * 2 - k * 0.004) % 1.2));
      const e = ease(local);
      ctx.save();
      ctx.globalAlpha = e;
      ctx.translate(120 + c * 64, 60 + row * 72 + (1 - e) * 40);
      ctx.rotate((1 - e) * 0.6);
      ctx.scale(0.5 + e * 0.5, 0.5 + e * 0.5);
      ctx.fillStyle = PALETTE[k % PALETTE.length];
      ctx.fillText(word[c], 0, 0);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 180px Arial';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#fff';
  ctx.strokeText('ANIMAGEN', 960, 540 + Math.sin(t * 3) * 20);
  ctx.fillStyle = '#feca57';
  ctx.fillText('ANIMAGEN', 960, 540 + Math.sin(t * 3) * 20);
}

export const SCENES = { flat, heavy, kinetic };

// Draws scene `name` at time t into a ctx whose canvas is W x H device pixels.
export function drawScene(ctx, name, t, W, H) {
  const s = Math.min(W / 1920, H / 1080);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.translate((W - 1920 * s) / 2, (H - 1080 * s) / 2);
  ctx.scale(s, s);
  SCENES[name](ctx, t);
  ctx.restore();
}
