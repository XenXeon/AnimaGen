// Readings -> an editable AnimaGen project. Each shot is a scene; each object a layer of
// what it is (a vector shape, or the artwork itself cut from the frame); each line of
// text a real text layer with the words read off the screen, sized by matching its
// measured width; motion as keyframes with fitted eases; colours as palette tokens.
import type { Keyframe, Layer, MotionInstance, Project, Scene } from '../schema/types.js';
import { newProject } from '../project/template.js';
import type { Frames } from './video.js';
import type { Hi, ShotRead } from './read.js';
import { reduceKeys, fitEase } from './analyze.js';
import { type Lab, dE, labHex, kmeans } from './color.js';
import { nodeMeasurer } from '../render/node.js';

export interface RebuildOut { project: Project; report: string; stats: { shots: number; shapes: number; artwork: number; text: number; keys: number } }

function frameFor(w: number, h: number): { aspect?: string; w: number; h: number } {
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.03) return { aspect: '16x9', w: 1920, h: 1080 };
  if (Math.abs(r - 9 / 16) < 0.03) return { aspect: '9x16', w: 1080, h: 1920 };
  if (Math.abs(r - 1) < 0.03) return { aspect: '1x1', w: 1080, h: 1080 };
  const s = 1080 / Math.min(w, h);
  return { w: Math.round((w * s) / 2) * 2, h: Math.round((h * s) / 2) * 2 };
}

export function rebuild(F: Frames, hi: Hi, reads: ShotRead[], o: { id: string; title: string; source: string }): RebuildOut {
  const fr = frameFor(F.probe.width, F.probe.height);
  const fps = F.probe.fps >= 48 ? 60 : 30;
  const p = newProject({ id: o.id, title: o.title, aspect: fr.aspect ?? '16x9', fps, mode: 'autopilot' });
  if (!fr.aspect) p.formats = [{ id: 'main', w: fr.w, h: fr.h, safe: '{layout.safe.16x9}' }];
  const PW = fr.w, PH = fr.h;
  const k = PW / hi.w; // full-res px -> project px
  const ak = PW / F.w; // analysis px -> project px
  // Palette: backdrop, text colours, shape colours.
  const bgL = kmeans(new Float32Array(reads.flatMap((r) => r.bg.corner)), 1).centers[0] ?? [10, 0, 0];
  const marks: number[] = [];
  for (const r of reads) { for (const t of r.texts) marks.push(...t.color); for (const ob of r.objects) if (ob.color) marks.push(...ob.color); }
  const km = kmeans(new Float32Array(marks), 6);
  const dark = bgL[0] < 50;
  const fg = [...km.centers].sort((a, b) => Math.abs(b[0] - bgL[0]) - Math.abs(a[0] - bgL[0]))[0] ?? (dark ? [97, 0, 0] as Lab : [10, 0, 0] as Lab);
  const accents = km.centers.filter((c) => c !== fg && Math.hypot(c[1], c[2]) > 10).slice(0, 5);
  const names: { name: string; lab: Lab }[] = [{ name: 'bg', lab: bgL }, { name: 'fg', lab: fg }, ...accents.map((lab, i) => ({ name: i ? `accent${i + 1}` : 'accent', lab }))];
  const color: Record<string, unknown> = { $type: 'color' };
  for (const n of names) color[n.name] = { $value: labHex(n.lab) };
  const lift = (c: Lab, d: number): Lab => [Math.max(0, Math.min(100, c[0] + d)), c[1], c[2]];
  color.bg2 = { $value: labHex(lift(bgL, dark ? 8 : -8)) }; color.card = { $value: labHex(lift(bgL, dark ? 5 : -5)) }; color.line = { $value: labHex(lift(bgL, dark ? 16 : -16)) };
  color.muted = { $value: labHex([(fg[0] + bgL[0]) / 2, fg[1] / 2, fg[2] / 2]) }; color.ink = { $value: labHex(dark ? lift(bgL, -4) : [12, 0, 0]) };
  for (let i = accents.length; i < 5; i++) color[i ? `accent${i + 1}` : 'accent'] = { $value: labHex(accents[i % Math.max(1, accents.length)] ?? fg) };
  p.tokens = { ...(p.tokens ?? {}), color };
  // A token when the colour is (nearly) the token's own; text keeps its exact measured colour unless identical.
  const ref = (lab: Lab, tol = 6) => { let best = '', bd = Infinity; for (const n of names) { const d = dE(lab, n.lab); if (d < bd) { bd = d; best = n.name; } } return bd < tol ? `{color.${best}}` : labHex(lab); };

  const measure = nodeMeasurer();
  const stats = { shots: reads.length, shapes: 0, artwork: 0, text: 0, keys: 0 };
  p.assets = {};
  const rows: string[] = [];
  p.scenes = reads.map((r, si): Scene => {
    const sid = `s${String(si + 1).padStart(2, '0')}`;
    const dur = Math.max(2, Math.round(((r.shot.i1 - r.shot.i0) / F.fps) * fps));
    const toF = (i: number) => Math.round(((i - r.shot.i0) / F.fps) * fps);
    const layers: Layer[] = [];
    const tracks: Record<string, Keyframe[]> = {};
    const motions: MotionInstance[] = [];
    const fade = (id: string, first: number, last: number, layer: Layer) => {
      const f0 = toF(first), f1 = toF(last);
      const ks: Keyframe[] = [];
      if (f0 > 1) ks.push({ f: Math.max(0, f0 - 3), v: 0, ease: 'linear' }, { f: f0 + 1, v: 1 });
      if (f1 < dur - 3) ks.push({ f: f1, v: 1, ease: 'linear' }, { f: Math.min(dur - 1, f1 + 2), v: 0 });
      if (ks.length) { tracks[`${id}.opacity`] = ks; if (f0 > 1) layer.props.opacity = 0; }
    };
    // The backdrop plate first (its real look); the scene background stays as a fallback colour.
    if (r.plate) { const aid = `rev_${sid}_plate`; p.assets![aid] = { path: r.plate, kind: 'image' }; layers.push({ id: `${sid}_backdrop`, type: 'image', anchor: 'center', asset: aid, name: 'Backdrop', props: { x: 0, y: 0, w: PW, h: PH } } as Layer); }
    // Objects, back to front (bigger behind).
    for (const ob of [...r.objects].sort((a, b) => b.heroArea - a.heroArea)) {
      const id = `${sid}_${ob.look === 'sprite' ? 'art' : ob.look}${ob.id}`;
      const hb = ob.boxes[ob.frames.indexOf(ob.heroAt)] ?? ob.boxes[0];
      const cxA = (b: { x0: number; x1: number }) => ((b.x0 + b.x1) / 2) * ak - PW / 2, cyA = (b: { y0: number; y1: number }) => ((b.y0 + b.y1) / 2) * ak - PH / 2;
      // Place by the full-resolution crop's centre at the hero frame; motion is relative to that.
      const x = Math.round((ob.crop.x + ob.crop.w / 2) * k - PW / 2), y = Math.round((ob.crop.y + ob.crop.h / 2) * k - PH / 2);
      const w = Math.round(ob.crop.w * k), h = Math.round(ob.crop.h * k);
      let layer: Layer;
      if (ob.look === 'sprite' && ob.sprite) {
        const aid = `rev_${sid}_${ob.id}`;
        p.assets![aid] = { path: ob.sprite, kind: 'image' };
        layer = { id, type: 'image', anchor: 'center', asset: aid, name: `Artwork ${ob.id}`, props: { x, y, w, h } } as Layer;
        stats.artwork++;
      } else if (ob.look === 'path') {
        const f = (v: number) => (Math.round(v * 10) / 10).toString();
        const pts = (ob.contour ?? []).map(([px, py]) => [(px - ob.crop.w / 2) * k, (py - ob.crop.h / 2) * k]);
        const d = pts.length > 8
          ? pts.reduce((acc, p1, i) => { const p0 = pts[(i - 1 + pts.length) % pts.length], p2 = pts[(i + 1) % pts.length], p3 = pts[(i + 2) % pts.length]; return `${acc} C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`; }, `M${f(pts[0][0])},${f(pts[0][1])}`) + ' Z'
          : `M${pts.map(([a, b]) => `${f(a)},${f(b)}`).join(' L')} Z`;
        layer = { id, type: 'path', anchor: 'center', name: `Shape ${ob.id}`, props: { x, y, d, fill: ref(ob.color!) } };
        stats.shapes++;
      } else {
        layer = { id, type: ob.look === 'ellipse' ? 'ellipse' : 'rect', anchor: 'center', name: `${ob.look === 'ellipse' ? 'Circle' : 'Box'} ${ob.id}`, props: { x, y, w, h, fill: ref(ob.color!), ...(ob.radius ? { radius: Math.round(ob.radius * k) } : {}) } };
        stats.shapes++;
      }
      // Motion: centre and size through the shot, relative to the hero frame, smoothed and reduced.
      const tt = ob.frames.map(toF);
      const ox = cxA(hb), oy = cyA(hb);
      const xs = ob.boxes.map((b) => x + (cxA(b) - ox)), ys = ob.boxes.map((b) => y + (cyA(b) - oy));
      const sc = ob.area.map((a) => Math.sqrt(a / ob.heroArea));
      const chan = (prop: string, raw: number[], eps: number, round: (v: number) => number) => {
        const m3 = raw.map((_, i) => [raw[i - 1] ?? raw[i], raw[i], raw[i + 1] ?? raw[i]].sort((a, b) => a - b)[1]);
        const v = m3.map((_, i) => (i === 0 || i === m3.length - 1 ? m3[i] : (m3[i - 1] + m3[i] + m3[i + 1]) / 3));
        if (Math.max(...v) - Math.min(...v) < eps * 1.5) return;
        const keep = reduceKeys(tt, v, eps);
        tracks[`${id}.${prop}`] = keep.map((kk, j) => ({ f: tt[kk], v: round(v[kk]), ...(j < keep.length - 1 ? { ease: fitEase(tt, v, kk, keep[j + 1], { spatial: true }) } : {}) }));
        stats.keys += keep.length;
      };
      chan('x', xs, PW * 0.006, Math.round);
      chan('y', ys, PH * 0.006, Math.round);
      chan('scale', sc, 0.03, (v) => +v.toFixed(3));
      fade(id, ob.frames[0], ob.frames[ob.frames.length - 1], layer);
      layers.push(layer);
    }
    // Text on top: the real words, at the measured place, size fitted to the measured width.
    for (const [ti, t] of r.texts.entries()) {
      const id = `${sid}_text${ti + 1}`;
      const boxW = t.box.w * k, boxH = t.box.h * k;
      let size = boxH * 1.05;
      const mw = measure.measure(t.text, { family: 'Segoe UI', weight: t.weight, italic: false, size });
      if (mw > 0) size *= Math.max(0.7, Math.min(1.4, boxW / mw));
      const layer: Layer = { id, type: 'text', anchor: 'center', name: t.text.slice(0, 40), props: { x: Math.round((t.box.x + t.box.w / 2) * k - PW / 2), y: Math.round((t.box.y + t.box.h / 2) * k - PH / 2), text: t.text, size: Math.round(size), weight: t.weight, color: ref(t.color, 2.5), font: '{type.family.display}' } };
      if (t.reveal && t.reveal.length > 1) {
        // Words revealed one by one: the measured pace becomes the per-word stagger.
        const a = t.reveal[0], b = t.reveal[t.reveal.length - 1];
        const stagger = Math.max(1, Math.round(((toF(b.i) - toF(a.i)) / Math.max(1, b.words - a.words))));
        motions.push({ id: `${id}_in`, preset: 'enter.perWord', target: id, at: Math.max(0, toF(t.first) - 1), params: { stagger, dy: 0 } });
        const f1 = toF(t.last);
        if (f1 < dur - 3) tracks[`${id}.opacity`] = [{ f: f1, v: 1, ease: 'linear' }, { f: Math.min(dur - 1, f1 + 2), v: 0 }];
      } else fade(id, t.first, t.last, layer);
      layers.push(layer);
      stats.text++;
    }
    const bgv: Scene['background'] = Math.max(dE(r.bg.center, r.bg.corner), dE(r.bg.top, r.bg.bottom)) < 5 ? ref(r.bg.center)
      : dE(r.bg.center, r.bg.corner) >= dE(r.bg.top, r.bg.bottom) ? { gradient: 'radial', stops: [[0, labHex(r.bg.center)], [1, labHex(r.bg.corner)]] } : { gradient: 'linear', angle: 180, stops: [[0, labHex(r.bg.top)], [1, labHex(r.bg.bottom)]] };
    rows.push(`| ${sid} | ${(r.shot.i0 / F.fps).toFixed(2)}–${(r.shot.i1 / F.fps).toFixed(2)} s | ${r.shot.transition} | ${r.texts.map((t) => `"${t.text}"`).join(', ') || '–'} | ${r.objects.filter((x) => x.look === 'sprite').length} artwork, ${r.objects.filter((x) => x.look !== 'sprite').length} shapes |`);
    return {
      id: sid, name: r.texts[0]?.text.slice(0, 40) || `Shot ${si + 1}`, durationFrames: dur, background: bgv,
      ...(si > 0 && r.shot.transition !== 'cut' ? { transitionIn: { preset: r.shot.transition } } : {}),
      storyboard: { keyframes: [{ id: `k_${sid}`, frame: Math.round(dur * 0.6), title: r.texts[0]?.text ?? `Shot ${si + 1}` }] },
      layers, motions, ...(Object.keys(tracks).length ? { tracks } : {}),
    } as Scene;
  });
  p.extensions = { ...(p.extensions ?? {}), reverse: { source: o.source, analysedAt: new Date().toISOString(), analysis: { width: F.w, height: F.h, fps: F.fps, hiRes: hi.w } } };
  const report = `# REVERSE.md: ${o.title}

Rebuilt from \`${o.source}\` (${F.probe.width}×${F.probe.height}, ${F.probe.fps.toFixed(2)} fps, ${F.probe.duration.toFixed(1)} s). Only use this on videos you made or have the rights to.

## How it was rebuilt
- **${stats.shots} shots → scenes.** Cuts and their kind (hard cut, dip, dissolve) are measured from the frames.
- **${stats.text} text lines → real text layers.** The words are read off the screen (Windows OCR, offline). Each is placed where it settles and sized by matching its measured width. Colour and weight come from its ink. They appear and leave when their ink does.
- **${stats.artwork} artwork pieces → image layers.** Detailed things (several colours, shading) are cut from the sharpest full-resolution frame with soft edges, so they look exactly like the original. Replace any of them with a library graphic if you like.
- **${stats.shapes} plain shapes → vector layers.** Solid boxes, circles and outlines, recoloured by the palette.
- **Motion:** position, size and visibility per frame, reduced to ${stats.keys} keyframes with fitted eases.
- **Colours:** palette tokens (restyle with \`animagen style set …\` or a brand).

| Scene | Time | In | Text | Objects |
|---|---|---|---|---|
${rows.join('\n')}

## Approximated
- **Text:** fonts are substituted (Segoe UI) at the measured size. Animated text effects (typing, per-letter moves) come back as a fade. OCR can misread stylised lettering: check the words.
- **Artwork** keeps its look but moves as one piece. Parts that animate inside it (a spinning detail, a morph) are frozen at their clearest frame.
- **Not measured:** rotation, skew and morphs.
- **Not rebuilt:** photos and footage stay as cut-outs of one frame.

## Next steps
\`animagen reverse diff\` compares rebuild and reference shot by shot. Then restyle, retime, or replace pieces in Studio.
`;
  return { project: p, report, stats };
}
