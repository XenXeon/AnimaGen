// Turns a reference analysis into an editable AnimaGen project: one scene per shot,
// one layer per tracked object (shape fitted once, animated by keyframes with fitted
// eases), colours as palette tokens so the whole thing can be restyled, and a
// REVERSE.md log of what was rebuilt, what was approximated, and what was left out.
import type { Keyframe, Layer, Project, Scene } from '../schema/types.js';
import { newProject } from '../project/template.js';
import type { Frames } from './video.js';
import { type ShotAnalysis, type Track, type Bg, reduceKeys, fitEase } from './analyze.js';
import { type Lab, dE, labHex, kmeans } from './color.js';

export interface BuildOut { project: Project; report: string; stats: { shots: number; objects: number; text: number; paths: number; keys: number } }

/** Nearest standard frame for the reference's shape. */
function frameFor(w: number, h: number): { aspect?: string; w: number; h: number } {
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.03) return { aspect: '16x9', w: 1920, h: 1080 };
  if (Math.abs(r - 9 / 16) < 0.03) return { aspect: '9x16', w: 1080, h: 1920 };
  if (Math.abs(r - 1) < 0.03) return { aspect: '1x1', w: 1080, h: 1080 };
  const s = 1080 / Math.min(w, h);
  return { w: Math.round((w * s) / 2) * 2, h: Math.round((h * s) / 2) * 2 };
}

/** The video's palette as tokens: background, text, accents by how much they're used. */
function paletteTokens(shots: ShotAnalysis[]): { tokens: Record<string, unknown>; names: { name: string; lab: Lab }[] } {
  const pts: number[] = [];
  for (const s of shots) for (const p of s.palette) { const n = Math.max(1, Math.round(p.weight * 40 * (s.shot.i1 - s.shot.i0) / 10)); for (let i = 0; i < n; i++) pts.push(...p.color); }
  const km = kmeans(new Float32Array(pts), 9);
  const bgs = shots.map((s) => s.bg.corner);
  const bgLab = kmeans(new Float32Array(bgs.flat()), 1).centers[0] ?? [10, 0, 0];
  const dark = bgLab[0] < 50;
  const rest = km.centers.filter((c) => dE(c, bgLab) > 8);
  const fg = [...rest].sort((a, b) => Math.abs(b[0] - bgLab[0]) - Math.abs(a[0] - bgLab[0]))[0] ?? (dark ? [97, 0, 0] : [10, 0, 0]);
  const chroma = (c: Lab) => Math.hypot(c[1], c[2]);
  const accents = rest.filter((c) => c !== fg).sort((a, b) => chroma(b) - chroma(a)).slice(0, 5);
  const lift = (c: Lab, d: number): Lab => [Math.max(0, Math.min(100, c[0] + d)), c[1], c[2]];
  const names: { name: string; lab: Lab }[] = [
    { name: 'bg', lab: bgLab }, { name: 'fg', lab: fg },
    ...accents.map((lab, i) => ({ name: i ? `accent${i + 1}` : 'accent', lab })),
  ];
  const color: Record<string, unknown> = { $type: 'color' };
  for (const n of names) color[n.name] = { $value: labHex(n.lab) };
  color.bg2 = { $value: labHex(lift(bgLab, dark ? 8 : -8)) };
  color.card = { $value: labHex(lift(bgLab, dark ? 5 : -5)) };
  color.line = { $value: labHex(lift(bgLab, dark ? 16 : -16)) };
  color.muted = { $value: labHex([(fg[0] + bgLab[0]) / 2, fg[1] / 2, fg[2] / 2]) };
  color.ink = { $value: labHex(dark ? lift(bgLab, -4) : [12, 0, 0]) };
  for (let i = accents.length; i < 5; i++) color[i ? `accent${i + 1}` : 'accent'] = { $value: labHex(accents[i % Math.max(1, accents.length)] ?? fg) };
  return { tokens: { color }, names };
}

/** A token when the colour matches one closely, so palette swaps recolour the rebuild. */
function colorRef(lab: Lab, names: { name: string; lab: Lab }[]): string {
  let best = '', bd = Infinity;
  for (const n of names) { const d = dE(lab, n.lab); if (d < bd) { bd = d; best = n.name; } }
  return bd < 9 ? `{color.${best}}` : labHex(lab);
}

function bgValue(bg: Bg, names: { name: string; lab: Lab }[]): Scene['background'] {
  const radial = dE(bg.center, bg.corner), linear = dE(bg.top, bg.bottom);
  if (Math.max(radial, linear) < 5) return colorRef(bg.center, names);
  if (radial >= linear) return { gradient: 'radial', stops: [[0, labHex(bg.center)], [1, labHex(bg.corner)]] };
  return { gradient: 'linear', angle: 180, stops: [[0, labHex(bg.top)], [1, labHex(bg.bottom)]] };
}

function pathD(t: Track, sx: number, sy: number): string {
  const pts = t.contour ?? [];
  const cx = t.hero.w / 2, cy = t.hero.h / 2;
  const P = pts.map(([x, y]) => [(x + 0.5 - cx) * sx, (y + 0.5 - cy) * sy]);
  if (P.length < 3) return '';
  const f = (v: number) => (Math.round(v * 10) / 10).toString();
  if (P.length <= 8) return `M${P.map(([x, y]) => `${f(x)},${f(y)}`).join(' L')} Z`;
  // Organic outlines: Catmull-Rom through the simplified points, as cubic beziers.
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 0; i < P.length; i++) {
    const p0 = P[(i - 1 + P.length) % P.length], p1 = P[i], p2 = P[(i + 1) % P.length], p3 = P[(i + 2) % P.length];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d} Z`;
}

export function buildFromReference(F: Frames, shots: ShotAnalysis[], o: { id: string; title: string; source: string }): BuildOut {
  const fr = frameFor(F.probe.width, F.probe.height);
  const fps = F.probe.fps >= 48 ? 60 : 30;
  const p = newProject({ id: o.id, title: o.title, aspect: fr.aspect ?? '16x9', fps, mode: 'autopilot' });
  if (!fr.aspect) p.formats = [{ id: 'main', w: fr.w, h: fr.h, safe: '{layout.safe.16x9}' }];
  const PW = fr.w, PH = fr.h, sx = PW / F.w, sy = PH / F.h;
  const { tokens, names } = paletteTokens(shots);
  p.tokens = { ...(p.tokens ?? {}), ...tokens };
  const toProj = (i: number, s: ShotAnalysis) => Math.round(((i - s.shot.i0) / F.fps) * fps);
  const stats = { shots: shots.length, objects: 0, text: 0, paths: 0, keys: 0 };
  const lines: string[] = [];

  p.scenes = shots.map((s, si): Scene => {
    const sid = `s${String(si + 1).padStart(2, '0')}`;
    const dur = Math.max(2, Math.round(((s.shot.i1 - s.shot.i0) / F.fps) * fps));
    const layers: Layer[] = [];
    const tracks: Record<string, Keyframe[]> = {};
    // Back to front: large shapes behind, text on top.
    const order = [...s.tracks].sort((a, b) => (a.kind === 'text' ? 1 : 0) - (b.kind === 'text' ? 1 : 0) || b.heroArea - a.heroArea);
    for (const t of order) {
      const id = `${sid}_${t.kind === 'text' ? 'txt' : t.kind}${t.id}`;
      const hw = t.hero.w * sx, hh = t.hero.h * sy;
      const fill = colorRef(t.color, names);
      const cx = (b: { x0: number; x1: number }) => ((b.x0 + b.x1) / 2) * sx - PW / 2;
      const cy = (b: { y0: number; y1: number }) => ((b.y0 + b.y1) / 2) * sy - PH / 2;
      const hb = t.boxes[t.frames.indexOf(t.heroAt)] ?? t.boxes[0];
      let layer: Layer;
      if (t.kind === 'text') {
        layer = { id, type: 'text', anchor: 'center', name: `Text (${t.members} letters: type the words)`, props: { x: Math.round(cx(hb)), y: Math.round(cy(hb)), text: 'Text', size: Math.round(hh * 0.95), weight: 700, color: fill, font: '{type.family.display}', maxWidth: Math.round(hw * 1.1) } };
        stats.text++;
      } else if (t.kind === 'path') {
        const d = pathD(t, sx, sy);
        if (!d) continue;
        layer = { id, type: 'path', anchor: 'center', name: `Shape ${t.id}`, props: { x: Math.round(cx(hb)), y: Math.round(cy(hb)), d, fill } };
        stats.paths++;
      } else {
        layer = { id, type: t.kind === 'ellipse' ? 'ellipse' : 'rect', anchor: 'center', name: `${t.kind === 'ellipse' ? 'Circle' : 'Box'} ${t.id}`, props: { x: Math.round(cx(hb)), y: Math.round(cy(hb)), w: Math.round(hw), h: Math.round(hh), fill, ...(t.radius ? { radius: Math.round(t.radius * Math.min(sx, sy)) } : {}) } };
      }
      stats.objects++;
      // Motion: centre and size per analysis frame, reduced to keyframes with fitted eases.
      const tt = t.frames.map((i) => toProj(i, s));
      const xs = t.boxes.map(cx), ys = t.boxes.map(cy);
      const sc = t.area.map((a) => Math.sqrt(a / t.heroArea));
      const chan = (prop: string, raw: number[], eps: number, round: (x: number) => number) => {
        // Edge pixels flicker by one step from frame to frame: median, then mean, of three.
        const med = raw.map((_, i) => [raw[i - 1] ?? raw[i], raw[i], raw[i + 1] ?? raw[i]].sort((a, b) => a - b)[1]);
        const v = med.map((_, i) => (i === 0 || i === med.length - 1 ? med[i] : (med[i - 1] + med[i] + med[i + 1]) / 3));
        if (Math.max(...v) - Math.min(...v) < eps * 1.5) { layer.props[prop] = round(v[Math.floor(v.length / 2)]); return; }
        const keep = reduceKeys(tt, v, eps);
        tracks[`${id}.${prop}`] = keep.map((k, j) => ({ f: tt[k], v: round(v[k]), ...(j < keep.length - 1 ? { ease: fitEase(tt, v, k, keep[j + 1], { spatial: prop !== 'opacity' }) } : {}) }));
        stats.keys += keep.length;
      };
      chan('x', xs, PW * 0.008, Math.round);
      chan('y', ys, PH * 0.008, Math.round);
      if (t.kind !== 'text') chan('scale', sc, 0.03, (x) => +x.toFixed(3));
      // Comes and goes inside the shot: fade at the edges (the measured size does the rest).
      const first = tt[0], last = tt[tt.length - 1];
      const op: Keyframe[] = [];
      if (first > 1) op.push({ f: Math.max(0, first - 2), v: 0, ease: 'linear' }, { f: first + 1, v: 1 });
      if (last < dur - 3) op.push({ f: last, v: 1, ease: 'linear' }, { f: Math.min(dur - 1, last + 2), v: 0 });
      if (op.length) { if (first > 1) layer.props.opacity = 0; tracks[`${id}.opacity`] = op; }
      layers.push(layer);
    }
    lines.push(`| ${sid} | ${(s.shot.i0 / F.fps).toFixed(2)}–${(s.shot.i1 / F.fps).toFixed(2)} s | ${s.shot.transition} | ${dE(s.bg.center, s.bg.corner) < 5 && dE(s.bg.top, s.bg.bottom) < 5 ? labHex(s.bg.center) : `gradient ${labHex(s.bg.center)}→${labHex(s.bg.corner)}`} | ${s.tracks.length} (${s.tracks.filter((t) => t.kind === 'text').length} text) | ${s.motion < 0.004 ? 'still' : s.motion < 0.02 ? 'gentle' : 'busy'} |`);
    return {
      id: sid, name: `Shot ${si + 1}`, durationFrames: dur, background: bgValue(s.bg, names),
      ...(si > 0 && s.shot.transition !== 'cut' ? { transitionIn: { preset: s.shot.transition } } : {}),
      storyboard: { keyframes: [{ id: `k_${sid}`, frame: Math.round(dur * 0.6), title: `Shot ${si + 1}` }] },
      layers, motions: [], ...(Object.keys(tracks).length ? { tracks } : {}),
    } as Scene;
  });
  p.extensions = { ...(p.extensions ?? {}), reverse: { source: o.source, analysedAt: new Date().toISOString(), analysis: { width: F.w, height: F.h, fps: F.fps } } };

  const report = `# REVERSE.md: ${o.title}

Rebuilt from \`${o.source}\` (${F.probe.width}×${F.probe.height}, ${F.probe.fps.toFixed(2)} fps, ${F.probe.duration.toFixed(1)} s).
Analysed at ${F.w}×${F.h}, ${F.fps} fps. Only use this on videos you made or have the rights to.

## What was rebuilt
- **${stats.shots} shots** become scenes. Cut types are measured (hard cut, dip to black, cross-dissolve).
- **${stats.objects} objects** become editable layers. Each shape is fitted once:
  - ${stats.objects - stats.paths - stats.text} boxes or circles
  - ${stats.paths} traced outlines
  - ${stats.text} text blocks
- Motion is measured per frame (position, size, appear and disappear), then reduced to **${stats.keys} keyframes**. Each segment's easing is fitted from the samples (linear, in, out, in-out, sine, soft, back).
- **Colours** become palette tokens. Swap the palette or apply a style kit to restyle everything (\`animagen style set riso\`).

| Scene | Time | In | Background | Objects | Motion |
|---|---|---|---|---|---|
${lines.join('\n')}

## Approximated
- **Text:** the words aren't read. Each text block is a "Text" layer at the measured size, colour and place, with its letter count in its name. Type the real words in the inspector.
- **Gradients and textures** inside objects are flattened to their main colour. Background gradients are kept (top to bottom).
- **Rotation, skew and shape morphs** are not measured: only position, size and visibility.
- **Overlap:** objects that touch in the same colour can merge into one shape, and layer order is a guess (bigger shapes behind).
- **Photos, footage and 3D** don't fit the flat-shape model. They come back as rough outlines or are dropped.

## Next steps
1. \`animagen board\` and \`animagen reverse diff\`: compare the rebuild with the reference, shot by shot.
2. Name the layers. Replace outlines with library graphics where they're the same thing, and type the text.
3. Restyle: \`animagen style set <kit>\`, or change the palette tokens.
`;
  return { project: p, report, stats };
}
