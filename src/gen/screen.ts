// Screenshots of software, for tutorials and product showcases: the picture sits in a
// browser-style window, the view eases in towards the part being talked about, and
// highlight boxes with labels pop in when the narration mentions them. Boxes live inside
// the zooming picture, so they stay on their target while it moves.
//
// Plan: { "type": "screen", "image": "shots/editor.png", "title": "AnimaGen Studio",
//         "focus": [x, y, w, h], "notes": ["0.02,0.06,0.17,0.72: The library", …] }
// Coordinates are fractions of the screenshot (0-1). The image becomes a project asset
// when the plan is built (see installPlanImages), which also records its pixel size.
import type { Layer } from '../schema/types.js';
import type { Builder } from './recipes.js';

export interface ScreenSpec { image?: string; size?: number[]; focus?: number[]; notes?: string[]; title?: string; labels?: string[] }

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);

export function screen(b: Builder, d: ScreenSpec) {
  b.headline();
  const [top, bot] = b.band();
  const [iw, ih] = d.size && d.size.length === 2 && d.size[0] > 0 ? d.size : [1920, 1080];
  const U = b.U;
  // The window: as large as the band allows, keeping the screenshot's shape.
  const barH = Math.round(U * 0.04);
  const maxW = b.cw * (b.portrait ? 0.96 : 0.94), maxH = (bot - top) * 0.97 - barH;
  const k = Math.min(maxW / iw, maxH / ih);
  const W = Math.round(iw * k), H = Math.round(ih * k);
  const cy = Math.round((top + bot) / 2 + barH / 2), cx = 0;
  const t0 = 4;
  // Window chrome: a rounded frame, a title bar with three dots and the title.
  const frame = b.id('win');
  b.layers.push({ id: frame, type: 'group', anchor: 'center', props: { x: cx, y: Math.round(cy - barH / 2) }, children: [
    { id: `${frame}_sh`, type: 'rect', props: { w: W + 10, h: H + barH + 10, radius: Math.round(U * 0.016), fill: '#0b0d14', opacity: 0.55, y: 8 } },
    { id: `${frame}_bg`, type: 'rect', props: { w: W + 4, h: H + barH + 4, radius: Math.round(U * 0.014), fill: '#1b1e29', stroke: '#3a3f55', strokeWidth: 2 } },
    ...[0, 1, 2].map((i): Layer => ({ id: `${frame}_d${i}`, type: 'ellipse', props: { x: Math.round(-W / 2 + barH * (0.55 + i * 0.5)), y: Math.round(-(H + barH) / 2 + barH / 2), w: Math.round(barH * 0.3), h: Math.round(barH * 0.3), fill: ['#ff5f57', '#febc2e', '#28c840'][i] } })),
    { id: `${frame}_t`, type: 'text', props: { text: d.title ?? d.labels?.[0] ?? '', size: Math.round(barH * 0.42), weight: 600, color: '#a9aec4', y: Math.round(-(H + barH) / 2 + barH / 2), align: 'center' } },
  ] });
  b.motion('enter.land', frame, t0, { fromScale: 0.9 });
  // The screenshot, clipped to the window, inside a group that zooms.
  const zoom = b.id('zoom');
  const boxes: Layer[] = [];
  const notes = (d.notes ?? []).map((n) => /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*:\s*(.+)$/.exec(n)).filter((m): m is RegExpExecArray => !!m).slice(0, 5);
  const narr = b.c.words;
  let prev = Math.round(b.c.dur * 0.15);
  const times: number[] = [];
  const placed: number[][] = [];
  notes.forEach((m, i) => {
    const label = m[5].trim();
    // The first narration word of the label, after the previous box.
    const ws = words(label);
    const hit = narr.find((w) => w.f0 > prev && ws.some((x) => w.text.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(x.slice(0, 5))));
    const t = hit ? Math.max(prev + 10, hit.f0 - 4) : Math.round(b.c.dur * (0.2 + (0.55 * i) / Math.max(1, notes.length - 1)));
    times.push(Math.min(t, Math.round(b.c.dur * 0.8)));
    prev = times[i];
    const [x, y, w, h] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    const bx = (x + w / 2 - 0.5) * W, by = (y + h / 2 - 0.5) * H;
    const id = b.id(`hl${i}`);
    const lw = Math.max(3, Math.round(U * 0.004));
    const fs = Math.round(U * 0.026);
    const tw = Math.min(W * 0.5, label.length * fs * 0.56 + fs * 1.2);
    // The label sits under the box, else above it, else inside its bottom or top edge: the first
    // place that stays in the window and clear of every earlier label.
    const lh = fs * 1.6;
    const lx = Math.max(-W / 2 + tw / 2 - bx, Math.min(W / 2 - tw / 2 - bx, 0));
    const spots = [h * H / 2 + fs * 1.05, -h * H / 2 - fs * 1.05, h * H / 2 - fs * 1.05, -h * H / 2 + fs * 1.05];
    const fits = (oy: number) => Math.abs(by + oy) + lh / 2 <= H / 2 - 2;
    const clear = (oy: number) => placed.every((r) => Math.abs(bx + lx - r[0]) * 2 >= tw + r[2] + 6 || Math.abs(by + oy - r[1]) * 2 >= lh + r[3] + 6);
    let ly = spots.find((oy) => fits(oy) && clear(oy)) ?? spots.find(fits) ?? spots[0];
    // Still crowded: step down (or up) until clear.
    for (let k = 0; k < 8 && !clear(ly); k++) ly += (by > 0 ? -1 : 1) * (lh + 6);
    placed.push([bx + lx, by + ly, tw, lh]);
    boxes.push({ id, type: 'group', props: { x: Math.round(bx), y: Math.round(by), opacity: 0 }, children: [
      { id: `${id}_dim`, type: 'rect', props: { w: Math.round(w * W + lw * 2), h: Math.round(h * H + lw * 2), radius: 8, fill: 'none', stroke: '{color.accent2}', strokeWidth: lw } },
      { id: `${id}_lb`, type: 'rect', props: { x: Math.round(lx), y: Math.round(ly), w: Math.round(tw), h: Math.round(fs * 1.6), radius: Math.round(fs * 0.8), fill: '{color.accent2}' } },
      { id: `${id}_lt`, type: 'text', props: { x: Math.round(lx), y: Math.round(ly), text: label, size: fs, weight: 750, color: '#14121c', align: 'center' } },
    ] });
  });
  b.layers.push({ id: b.id('clip'), type: 'group', anchor: 'center', clip: true, props: { x: cx, y: cy }, children: [
    { id: b.id('mask'), type: 'rect', props: { w: W, h: H, radius: 6, fill: '#000000' } },
    { id: zoom, type: 'group', props: { x: 0, y: 0, scale: 1 }, children: [
      { id: b.id('img'), type: 'image', asset: d.image, props: { w: W, h: H } },
      ...boxes,
    ] },
  ] });
  // Boxes land when mentioned; the one before steps back, so one highlight leads at a time.
  boxes.forEach((bx, i) => {
    const next = times[i + 1];
    b.track(bx.id, 'opacity', next !== undefined ? [[times[i], 0], [times[i] + 5, 1], [next, 1], [next + 8, 0.3]] : [[times[i], 0], [times[i] + 5, 1]], '{motion.ease.cruise}');
    b.track(bx.id, 'scale', [[times[i], 1.12], [times[i] + 12, 1]], '{motion.ease.enter}');
  });
  // The slow push towards the focus (or towards the first highlight).
  // Without an explicit focus, zoom to the area that holds every highlight, so none of them
  // (or their labels) is pushed out of the window.
  const nb = notes.map((m) => [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]);
  const union = nb.length ? (() => { const x0 = Math.min(...nb.map((q) => q[0])), y0 = Math.min(...nb.map((q) => q[1])), x1 = Math.max(...nb.map((q) => q[0] + q[2])), y1 = Math.max(...nb.map((q) => q[1] + q[3])); return [x0 - 0.04, y0 - 0.06, x1 - x0 + 0.08, y1 - y0 + 0.14]; })() : undefined;
  const f = d.focus && d.focus.length === 4 ? d.focus : union;
  if (f) {
    const s = Math.max(1, Math.min(2.2, 0.85 / Math.max(f[2], f[3] * (W / H) * (H / W))));
    const fx = (f[0] + f[2] / 2 - 0.5) * W, fy = (f[1] + f[3] / 2 - 0.5) * H;
    // Keep the zoomed picture covering the window.
    const mx = (W * (s - 1)) / 2, my = (H * (s - 1)) / 2;
    const tx = Math.max(-mx, Math.min(mx, -fx * s)), ty = Math.max(-my, Math.min(my, -fy * s));
    const a = Math.max(t0 + 16, (times[0] ?? Math.round(b.c.dur * 0.25)) - 10), e = Math.min(b.c.dur - 6, a + Math.round(b.c.fps * 2.2));
    b.track(zoom, 'scale', [[a, 1], [e, s]], '{motion.ease.move}');
    b.track(zoom, 'x', [[a, 0], [e, Math.round(tx)]], '{motion.ease.move}');
    b.track(zoom, 'y', [[a, 0], [e, Math.round(ty)]], '{motion.ease.move}');
  }
}
