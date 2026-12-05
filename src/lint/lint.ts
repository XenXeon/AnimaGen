// Static lint: pipeline, timing, layout and look rules computed from the JSON
// timeline (geometry via the evaluator, no rasterizing). Severity: error blocks
// stage submission and final render; warn/info are advisory. Any rule can be
// waived per scene via scene.waivers[].
import { paintValid } from '../core/gradient.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Layer, Project, Scene } from '../schema/types.js';
import { evaluateScene, prepare, type Prepared, type PreparedScene } from '../core/evaluate.js';
import { resolveEase } from '../core/easing.js';
import { screenBoxes, boxesOverlap, type PlacedBox } from '../core/geometry.js';
import { contrastRatio, luminance, parseColor } from '../core/color.js';
import { toFrames } from '../core/tokens.js';
import type { Measurer } from '../core/text.js';
import { specOf, type GlyphText } from '../core/fonts.js';
import { PRESETS } from '../core/presets.js';
import { validateIds, validateSchema, type Finding } from '../project/validate.js';
import { targetHash } from '../project/store.js';

export type { Finding };

const SPATIAL = new Set(['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'zoom']);
const EFFECT_PROPS = new Set(['opacity', 'color', 'fill', 'stroke', 'glowOpacity']);

interface Ctx { prep: Prepared; out: Finding[]; W: number; H: number; m: Measurer; dir?: string; imageSize?: (a: string) => [number, number] | undefined }

function add(c: Ctx, f: Finding, scene?: Scene) {
  if (scene?.waivers?.some((w) => w.rule === f.code && (!w.target || w.target === f.target) &&
    (!w.range || f.frame === undefined || (f.frame - sceneStart(c, scene) >= w.range[0] && f.frame - sceneStart(c, scene) <= w.range[1])))) return;
  c.out.push(f);
}
const sceneStart = (c: Ctx, s: Scene) => c.prep.scenes.find((x) => x.scene === s)!.start;

function safeRect(c: Ctx): [number, number, number, number] {
  const f = c.prep.format;
  const key = f.safe?.replace(/[{}]/g, '') ?? (f.w > f.h * 1.2 ? 'layout.safe.16x9' : f.h > f.w * 1.2 ? 'layout.safe.9x16' : 'layout.safe.1x1');
  const v = c.prep.tokens.get(key) as { inset?: number[] } | undefined;
  const [t, r, b, l] = v?.inset ?? [0.05, 0.05, 0.05, 0.05];
  return [l * c.W, t * c.H, c.W * (1 - l - r), c.H * (1 - t - b)];
}

// ---- pipeline rules ----------------------------------------------------------

function pipelineRules(c: Ctx) {
  const p = c.prep.project;
  for (const a of p.approvals ?? []) {
    if (!a.by.startsWith('human:') || !['review-page', 'tty'].includes(a.via)) {
      add(c, { code: 'approval-not-human', severity: 'error', category: 'pipeline', message: `approval ${a.id} was not made by a human through the review page or a terminal`, path: `/approvals/${a.id}` });
    }
    try {
      if (targetHash(p, a.target) !== a.contentHash) {
        add(c, { code: 'approval-stale', severity: 'warn', category: 'pipeline', message: `approved content at ${a.target} changed after approval ${a.id} (${a.stage})`, path: a.target, fix: 'Ask the user to re-approve, or revert the change.' });
      }
    } catch {
      add(c, { code: 'approval-stale', severity: 'warn', category: 'pipeline', message: `approved target ${a.target} no longer exists`, path: `/approvals/${a.id}` });
    }
  }
  if (p.pipeline.mode === 'gated') {
    const order = p.pipeline.order;
    order.forEach((st, i) => {
      const s = p.pipeline.stages[st];
      if (!s || s.status === 'not_started') return;
      const prev = order.slice(0, i).find((q) => p.pipeline.stages[q] && p.pipeline.stages[q]!.status !== 'approved');
      if (prev) add(c, { code: 'stage-order', severity: 'warn', category: 'pipeline', message: `stage "${st}" is ${s.status} but earlier stage "${prev}" is not approved`, path: `/pipeline/stages/${st}` });
    });
  }
  if ((p.lookframes?.length ?? 0) > 5) add(c, { code: 'lookframe-count', severity: 'info', category: 'pipeline', message: `${p.lookframes!.length} look frames; more than 5 usually means the art direction is unsettled`, path: '/lookframes' });
  for (const b of p.story?.beats ?? []) if (!b.intent?.trim()) add(c, { code: 'beat-intent', severity: 'warn', category: 'pipeline', message: `beat ${b.id} has no intent sentence`, path: `/story/beats/${b.id}` });
  const wpm = Number(c.prep.tokens.resolve(p.brief?.wpm ?? '{pace.wpm}'));
  for (const s of p.scenes) {
    for (const k of s.storyboard?.keyframes ?? []) if (!k.reads?.trim()) add(c, { code: 'beat-intent', severity: 'warn', category: 'pipeline', message: `storyboard keyframe ${k.id} has no "reads"`, scene: s.id, path: `/scenes/${s.id}/storyboard/keyframes/${k.id}` }, s);
    if (p.cues?.words?.length) continue; // real word timings: checked by vo-cut below
    const words = (s.beatIds ?? []).map((id) => p.story?.beats?.find((b) => b.id === id)?.vo ?? '').join(' ').split(/\s+/).filter(Boolean).length;
    const need = (words / wpm) * 60, have = s.durationFrames / c.prep.fps;
    if (words && need > have) add(c, { code: 'vo-overrun', severity: 'warn', category: 'timing', scene: s.id, message: `scene ${s.id}: ${words} VO words need ~${need.toFixed(1)}s at ${wpm} wpm but the scene is ${have.toFixed(1)}s`, path: `/scenes/${s.id}/durationFrames`, fix: `durationFrames >= ${Math.ceil(need * c.prep.fps)}` }, s);
  }
  // With real word timings: a cut in the middle of a spoken word feels like a stumble.
  const words = p.cues?.words ?? [];
  for (const ps of c.prep.scenes.slice(1)) {
    const cut = ps.start;
    const w = words.find((x) => x.f0 < cut - 1 && x.f1 > cut + 1);
    if (w) add(c, { code: 'vo-cut', severity: 'warn', category: 'timing', scene: ps.scene.id, frame: cut, path: `/scenes/${c.prep.scenes[ps.index - 1].scene.id}/durationFrames`,
      message: `the cut into ${ps.scene.id} (f${cut}) lands inside the spoken word "${w.text}" (f${w.f0.toFixed(0)}-${w.f1.toFixed(0)})`, fix: `Move the cut to a pause, e.g. after f${Math.ceil(w.f1)} (audio voiceover --fit does this).` }, ps.scene);
  }
  const end = c.prep.total;
  const late = words.filter((x) => x.f1 > end);
  if (late.length) add(c, { code: 'vo-overrun', severity: 'warn', category: 'timing', message: `${late.length} spoken word(s) run past the end of the video (last ends f${late[late.length - 1].f1.toFixed(0)}, video ends f${end})`, fix: 'Lengthen the last scene.' });
}

// ---- motion rules (from expansions) -----------------------------------------

function motionRules(c: Ctx, ps: PreparedScene) {
  const { tokens, fps } = c.prep;
  const s = ps.scene;
  const labels = new Set<string>();
  const exps = [...ps.expansions.values()];
  for (const { motion, exp } of exps) {
    const preset = PRESETS[motion.preset];
    const ambient = preset?.kind === 'ambient' || motion.role === 'ambient';
    const target = ps.layers.get(motion.target)?.layer;
    const path = `/scenes/${s.id}/motions/${motion.id}`;
    const frame = ps.start + exp.span[0];
    for (const e of exp.eases) {
      const r = resolveEase(e.ease, tokens);
      const prop = e.prop.split('.')[0];
      // Style consistency is about spatial eases; fades, ambient drift and the caption track don't count.
      if (e.dir !== 'ambient' && !EFFECT_PROPS.has(prop) && target?.role !== 'caption') labels.add(r.label);
      if (r.kind === 'linear' && !ambient && e.dir !== 'ambient' && (SPATIAL.has(prop) || e.prop.startsWith('reveal'))) {
        add(c, { code: 'linear-spatial', severity: 'error', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: linear ease on ${e.prop} reads mechanical`, fix: 'Use {motion.ease.enter} for arrivals, {motion.ease.move} for moves, or tag role "ambient".' }, s);
      }
      if (r.kind === 'bezier') {
        const y30 = r.fn(0.3);
        if (e.dir === 'in' && y30 < 0.2) add(c, { code: 'ease-direction', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: entrance uses an ease-in (accelerating) curve`, fix: 'Entrances decelerate: {motion.ease.enter}.' }, s);
        if (e.dir === 'out' && y30 > 0.5) add(c, { code: 'ease-direction', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: exit uses an ease-out (decelerating) curve`, fix: 'Exits accelerate: {motion.ease.exit}.' }, s);
      }
      const overshoot = r.kind === 'impulse' || (r.kind === 'spring' && r.spring!.ratio < 1) || (r.kind === 'bezier' && passesTarget(r.fn));
      if (overshoot && EFFECT_PROPS.has(prop)) add(c, { code: 'bounce-on-effects', severity: 'error', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: ${e.prop} overshoots; opacity and colour must never bounce`, fix: 'Use a spring with ratio 1 or {motion.ease.fade}.' }, s);
      if (target?.type === 'text' && String(target.props.text ?? '').split(/\s+/).filter(Boolean).length > 3) {
        const bouncy = r.kind === 'impulse' || (r.kind === 'spring' && r.spring!.ratio < 0.7) || (r.kind === 'bezier' && passesTarget(r.fn));
        if (bouncy) add(c, { code: 'bounce-on-text', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: bouncy ease on a ${String(target.props.text).split(/\s+/).length}-word text`, fix: 'Keep body text calm: {motion.ease.enter} or spring ratio >= 0.7.' }, s);
      }
    }
    // Raw channel keys inside expansions (springs on opacity etc.)
    for (const ch of exp.channels) for (const k of ch.keys) {
      if (!k.ease) continue;
      const r = resolveEase(k.ease, tokens);
      if (EFFECT_PROPS.has(ch.prop) && r.kind === 'spring' && r.spring!.ratio < 1) add(c, { code: 'bounce-on-effects', severity: 'error', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: spring with ratio ${r.spring!.ratio} on ${ch.prop}` }, s);
    }
    if (exp.reveal) {
      const n = String(target?.props.text ?? '').replace(/\s/g, '').length;
      if (exp.reveal.unit === 'letter' && n > 12) add(c, { code: 'per-letter-long', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: per-letter reveal on ${n} characters is hard to read`, fix: 'Use enter.perWord or enter.maskUp for sentences.' }, s);
      if (exp.reveal.unit === 'letter' && exp.reveal.stagger === 0) add(c, { code: 'stagger-bounds', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: zero stagger defeats a per-letter reveal` }, s);
      const total = (exp.reveal.unit === 'letter' ? n - 1 : 0) * exp.reveal.stagger;
      const max = toFrames(tokens.get('motion.stagger.groupMax'), fps);
      if (exp.reveal.unit === 'letter' && total > max * 2) add(c, { code: 'stagger-bounds', severity: 'warn', category: 'motion', scene: s.id, target: motion.target, frame, path, message: `${motion.id}: letter stagger totals ${(total / fps).toFixed(2)}s` }, s);
    }
    if (motion.preset === 'hold.endCard' && exp.span[1] - exp.span[0] < toFrames(tokens.get('pace.lastLineMin'), fps)) {
      add(c, { code: 'end-card-hold', severity: 'warn', category: 'timing', scene: s.id, frame, path, message: `end card holds ${((exp.span[1] - exp.span[0]) / fps).toFixed(1)}s (< 2s)` }, s);
    }
  }
  // Raw tracks: linear spatial, bouncy effects, animated weight.
  for (const [key, keys] of Object.entries(s.tracks ?? {})) {
    const prop = key.slice(key.lastIndexOf('.') + 1);
    if (prop === 'weight') add(c, { code: 'animated-font-weight', severity: 'info', category: 'look', scene: s.id, path: `/scenes/${s.id}/tracks/${key}`, message: `${key}: Chrome's preview snaps variable-font weights; export is smooth` }, s);
    for (const k of keys.slice(0, -1)) {
      const r = resolveEase(k.ease, tokens);
      labels.add(r.label);
      if (r.kind === 'linear' && SPATIAL.has(prop)) add(c, { code: 'linear-spatial', severity: 'error', category: 'motion', scene: s.id, frame: ps.start + k.f, path: `/scenes/${s.id}/tracks/${key}`, message: `${key}: linear ease on a spatial property`, fix: 'Use a token ease, or waive with role "ambient".' }, s);
      if (EFFECT_PROPS.has(prop) && r.kind === 'spring' && r.spring!.ratio < 1) add(c, { code: 'bounce-on-effects', severity: 'error', category: 'motion', scene: s.id, frame: ps.start + k.f, path: `/scenes/${s.id}/tracks/${key}`, message: `${key}: bouncing spring on ${prop}` }, s);
    }
  }
  if (labels.size > 3) add(c, { code: 'easing-zoo', severity: 'info', category: 'motion', scene: s.id, path: `/scenes/${s.id}`, message: `scene ${s.id} uses ${labels.size} different eases; 2-3 reads as one hand` }, s);

  // Uniform timing: >= 3 motions with identical start, duration and preset.
  const groups = new Map<string, string[]>();
  for (const { motion, exp } of exps) {
    if (PRESETS[motion.preset]?.kind === 'hold') continue;
    const k = `${exp.span[0]}|${exp.span[1] - exp.span[0]}|${motion.preset}`;
    groups.set(k, [...(groups.get(k) ?? []), motion.id]);
  }
  for (const ids of groups.values()) if (ids.length >= 3) add(c, { code: 'uniform-timing', severity: 'warn', category: 'motion', scene: s.id, frame: ps.start + ps.expansions.get(ids[0])!.exp.span[0], message: `${ids.join(', ')} start together with identical timing; stagger or vary them`, fix: 'Offset starts by {motion.stagger.item} or chain with cues "mX.end".' }, s);

  // Exit vs entry ratio per target; hero count overlap.
  const byTarget = new Map<string, { enter?: number; exit?: number }>();
  for (const { motion, exp } of exps) {
    const kind = PRESETS[motion.preset]?.kind;
    const d = exp.span[1] - exp.span[0];
    const rec = byTarget.get(motion.target) ?? {};
    if (kind === 'enter') rec.enter = d;
    if (kind === 'exit') rec.exit = d;
    byTarget.set(motion.target, rec);
  }
  for (const [t, r] of byTarget) if (r.enter && r.exit && r.exit > r.enter * 0.8) add(c, { code: 'exit-ratio', severity: 'info', category: 'motion', scene: s.id, target: t, message: `${t}: exit (${r.exit}f) is not faster than its entrance (${r.enter}f); aim for 0.5-0.75x` }, s);
  const heroes = exps.filter(({ motion }) => motion.role === 'hero' || motion.preset === 'enter.scaleSettle' || motion.preset === 'move.camera');
  for (let i = 0; i < heroes.length; i++) for (let j = i + 1; j < heroes.length; j++) {
    const a = heroes[i].exp.span, b = heroes[j].exp.span;
    if (a[0] < b[1] && b[0] < a[1] && heroes[i].motion.target !== heroes[j].motion.target) {
      add(c, { code: 'hero-count', severity: 'warn', category: 'motion', scene: s.id, frame: ps.start + Math.max(a[0], b[0]), message: `${heroes[i].motion.id} and ${heroes[j].motion.id} are both hero moves at the same time; one hero motion at a time` }, s);
    }
  }
}

// ---- frame-sampled rules (geometry over time) -------------------------------

/** Content signature: what the viewer reads. Camera position is excluded so an
 *  ambient push doesn't count as "change" for holds; layer geometry is taken
 *  in layer space (pre-camera) for the same reason. */
function signature(sf: ReturnType<typeof evaluateScene>): string {
  // Captions are an overlay track; their comings and goings don't make a scene "alive".
  const walk = (ns: typeof sf.nodes): unknown[] => ns.filter((n) => n.layer.role !== 'caption').map((n) => [n.id, Object.values(n.props).map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)), n.reveal ? Math.max(0, Math.min(1, (n.reveal.t - n.reveal.spec.start) / Math.max(1, n.reveal.spec.end - n.reveal.spec.start))) : 0, n.children ? walk(n.children) : 0]);
  return JSON.stringify(walk(sf.nodes));
}

function frameRules(c: Ctx, ps: PreparedScene, isLast: boolean) {
  const s = ps.scene;
  const { fps, tokens } = c.prep;
  const safe = safeRect(c);
  const floor = Number(tokens.get('type.floor')) * Math.min(c.W, c.H);
  const readable = new Map<string, number[]>(); // text id -> frames readable
  const reported = new Set<string>();
  let staticRun = 0, longestStatic = 0, longestStaticAt = 0, prevSig = '';
  const ambientIds = new Set<string>();
  const outSince = new Map<string, number>();
  const walkAmb = (ls: Layer[]) => ls.forEach((l) => { if (l.role === 'ambient') ambientIds.add(l.id); if (l.children) walkAmb(l.children); });
  walkAmb(s.layers);
  const sampleOverlap = new Set<number>([0]);
  const firstOverlap = new Map<string, number>();
  for (const k of s.storyboard?.keyframes ?? []) sampleOverlap.add(k.frame);
  for (const { exp } of ps.expansions.values()) {
    const [a, b] = exp.span;
    for (const u of [0.25, 0.5, 0.75, 1]) sampleOverlap.add(Math.round(a + (b - a) * u));
  }

  for (let t = 0; t < s.durationFrames; t++) {
    const sf = evaluateScene(c.prep, ps, t);
    const boxes = screenBoxes(sf, c.W, c.H, c.m, c.imageSize);
    const sig = signature(sf);
    if (sig === prevSig) { staticRun++; if (staticRun > longestStatic) { longestStatic = staticRun; longestStaticAt = t - staticRun; } } else staticRun = 0;
    prevSig = sig;

    const shown = (b: PlacedBox) => {
      if (b.opacity <= 0.05 || b.type === 'group') return false;
      const rv = findNode(sf.nodes, b.id)?.reveal; // text whose "in" reveal hasn't started is invisible
      return !(rv && rv.spec.mode === 'in' && t <= rv.spec.start && ((rv.spec.from.opacity ?? 1) === 0 || rv.spec.mask));
    };
    // Thumbnail/hook check: something must be visible within 0.2 s (a short fade from black is fine).
    if (ps.index === 0 && t === Math.min(s.durationFrames - 1, Math.round(0.2 * fps)) && !boxes.some(shown)) {
      add(c, { code: 'first-frame-empty', severity: 'warn', category: 'timing', scene: s.id, frame: t, message: `nothing is visible in the first ${(t / fps).toFixed(1)}s; the opening frames are the thumbnail and the hook`, fix: 'Start the first entrance at frame 0, or have an element already on screen.' }, s);
    }
    for (const b of boxes) {
      if (b.type !== 'text') continue;
      // Decorative type (a giant outline numeral bleeding off the frame) is backdrop, not reading text.
      if (ambientIds.has(b.id)) continue;
      const node = findNode(sf.nodes, b.id);
      const rv = node?.reveal;
      // Voice-synced text (explicit word starts) is read as it's spoken: readable from the first word.
      const done = !rv || (rv.spec.mode === 'in' ? (rv.spec.starts ? t >= rv.spec.start : t >= rv.spec.end) : t < rv.spec.start);
      if (b.opacity >= 0.9 && done) {
        const list = readable.get(b.id) ?? [];
        list.push(t);
        readable.set(b.id, list);
        const [x, y, w, h] = b.box;
        const outside = x < safe[0] - 1 || y < safe[1] - 1 || x + w > safe[0] + safe[2] + 1 || y + h > safe[1] + safe[3] + 1;
        // Landing from oversize (enter.land) crosses the edge for a few frames by design: only text that
        // stays outside for 6+ frames, or is still outside when the scene ends, is reported.
        if (!outside) outSince.delete(b.id); else if (!outSince.has(b.id)) outSince.set(b.id, t);
        if (outside && !reported.has('safe:' + b.id) && (t - outSince.get(b.id)! >= 6 || t === s.durationFrames - 1)) {
          reported.add('safe:' + b.id);
          add(c, { code: 'safe-area', severity: 'error', category: 'layout', scene: s.id, target: b.id, frame: ps.start + t, path: `/scenes/${s.id}/layers/${b.id}`, message: `${b.id} is outside the safe area at frame ${ps.start + t}`, fix: 'Move it inward, reduce size or set maxWidth.' }, s);
        }
        const eff = Number(b.props.size ?? 64) * (b.box[3] / Math.max(1, nodeHeight(c, b)));
        if (!reported.has('floor:' + b.id) && eff < floor) {
          reported.add('floor:' + b.id);
          add(c, { code: 'text-below-floor', severity: 'warn', category: 'layout', scene: s.id, target: b.id, frame: ps.start + t, path: `/scenes/${s.id}/layers/${b.id}/props/size`, message: `${b.id} renders at ~${eff.toFixed(0)}px, below the ${floor.toFixed(0)}px floor (2.6% of short side)` }, s);
        }
        if (!reported.has('contrast:' + b.id)) {
          const bg = colorBehind(sf, boxes, b);
          const fg = String(b.props.color ?? '#ffffff');
          let ratio = bg ? contrastRatio(fg, bg) : null;
          // A soft dark (or light) shadow behind the glyphs is a backing: judge against it too.
          const sh = (ps.effects.get(b.id) as { shadow?: { color: string; blur: number } } | undefined)?.shadow;
          if (ratio !== null && sh && sh.blur >= 8) {
            const m = /rgba?\(([^)]+)\)/.exec(sh.color);
            const a = m ? Number(m[1].split(',')[3] ?? 1) : 1;
            if (a >= 0.5) { const backed = contrastRatio(fg, sh.color.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)')); if (backed !== null) ratio = Math.max(ratio, Math.min(backed, ratio + 2.5)); }
          }
          const large = eff >= 0.05 * c.H;
          if (ratio !== null && ratio < (large ? 3 : 4.5)) {
            reported.add('contrast:' + b.id);
            const suggestion = (luminance(bg!) ?? 0) > 0.4 ? '#111111' : '#ffffff';
            add(c, { code: 'contrast', severity: 'warn', category: 'look', scene: s.id, target: b.id, frame: ps.start + t, path: `/scenes/${s.id}/layers/${b.id}/props/color`, message: `${b.id}: contrast ${ratio.toFixed(2)}:1 against ${bg} (needs ${large ? 3 : 4.5}:1)`, fix: `color ${suggestion}` }, s);
          }
        }
      }
    }
    if (sampleOverlap.has(t)) {
      const vis = boxes.filter((b) => b.opacity > 0.3 && shown(b) && (b.type === 'text' || b.type === 'image'));
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        if (a.type !== 'text' && b.type !== 'text') continue;
        const key = 'ov:' + [a.id, b.id].sort().join('|');
        if (reported.has(key) || !boxesOverlap(a.box, b.box, 2)) continue;
        // Things landing from oversize cross for a few frames by design (docs/CRAFT.md);
        // only an overlap that is still there 8 frames later is reported.
        const seen = firstOverlap.get(key);
        if (seen === undefined) { firstOverlap.set(key, t); if (t + 8 < s.durationFrames) sampleOverlap.add(t + 8); continue; }
        if (t - seen < 8) continue;
        reported.add(key);
        add(c, { code: 'overlap-midtransition', severity: 'warn', category: 'layout', scene: s.id, target: a.id, frame: ps.start + t, message: `${a.id} overlaps ${b.id} at frame ${ps.start + t}`, fix: 'Separate their boxes or sequence them so they are not on screen together.' }, s);
      }
    }
  }

  const deadMax = toFrames(tokens.get('pace.deadStretchMax'), fps);
  // A web page plays on its own clock (lint can't see its pixels): the scene isn't dead.
  const webPlays = [...ps.layers.values()].some((pl) => pl.layer.type === 'web' && (pl.layer.web?.rate ?? 1) > 0);
  if (!webPlays && longestStatic > deadMax && !(isLast && longestStaticAt + longestStatic >= s.durationFrames - 2)) {
    add(c, { code: 'dead-stretch', severity: 'warn', category: 'timing', scene: s.id, frame: ps.start + longestStaticAt, message: `nothing moves for ${(longestStatic / fps).toFixed(1)}s in ${s.id}`, fix: 'Add a reveal, an accent, or an ambient push; or waive if the hold is intentional.' }, s);
  }
  if (isLast) {
    const need = toFrames(tokens.get('pace.lastLineMin'), fps);
    if (staticRun + 1 < need) add(c, { code: 'end-card-hold', severity: 'warn', category: 'timing', scene: s.id, frame: ps.start + s.durationFrames - 1, message: `the final frame holds only ${((staticRun + 1) / fps).toFixed(1)}s (< 2s)` }, s);
  }

  const base = toFrames(tokens.get('pace.readHoldBase'), fps), per = toFrames(tokens.get('pace.readHoldPerWord'), fps);
  for (const [id, frames] of readable) {
    const node = ps.layers.get(id)?.layer;
    const words = String(node?.props.text ?? '').split(/\s+/).filter(Boolean).length;
    let best = 0, run = 0;
    for (let i = 0; i < frames.length; i++) { run = i && frames[i] === frames[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); }
    const continues = isLast ? false : frames.includes(s.durationFrames - 1);
    // Captions are heard while read: they can only stay as long as their words are spoken, so flag flashes only.
    const need = node?.role === 'caption' ? Math.round(0.4 * fps) : words <= 2 ? Math.round(0.4 * fps) : Math.round(0.75 * (base + per * words));
    if (best < need && !continues) add(c, { code: 'line-unread', severity: 'warn', category: 'timing', scene: s.id, target: id, path: `/scenes/${s.id}/layers/${id}`, message: `${id} (${words} words) is readable for ${(best / fps).toFixed(2)}s; needs ~${(need / fps).toFixed(2)}s`, fix: node?.role === 'caption' ? 'Merge this caption with its neighbour (captions --max-words 5).' : 'Hold longer before it exits, or cut words.' }, s);
    if (node && words > Number(tokens.get('type.titleMaxWords')) && node.role !== 'body') {
      const longest = Math.max(...String(node.props.text).split('\n').map((l) => l.split(/\s+/).filter(Boolean).length));
      if (longest > 6) add(c, { code: 'title-length', severity: 'info', category: 'layout', scene: s.id, target: id, message: `${id}: a line has ${longest} words (titles read best at 6 or fewer)` }, s);
    }
  }
}

function nodeHeight(c: Ctx, b: PlacedBox) {
  // Unscaled text block height, to derive the effective on-screen font size from the box.
  const lines = String(b.props.text ?? '').split('\n').length;
  return Number(b.props.size ?? 64) * Number(b.props.lineHeight ?? 1.15) * Math.max(1, lines);
}

function findNode(nodes: ReturnType<typeof evaluateScene>['nodes'], id: string): ReturnType<typeof evaluateScene>['nodes'][number] | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const f = n.children && findNode(n.children, id);
    if (f) return f;
  }
}

function colorBehind(sf: ReturnType<typeof evaluateScene>, boxes: PlacedBox[], text: PlacedBox): string | null {
  const cx = text.box[0] + text.box[2] / 2, cy = text.box[1] + text.box[3] / 2;
  const idx = boxes.indexOf(text);
  for (let i = idx - 1; i >= 0; i--) {
    const b = boxes[i];
    if ((b.type === 'rect' || b.type === 'ellipse') && b.opacity > 0.8 && typeof b.props.fill === 'string' && parseColor(b.props.fill) &&
      cx >= b.box[0] && cx <= b.box[0] + b.box[2] && cy >= b.box[1] && cy <= b.box[1] + b.box[3]) return b.props.fill;
  }
  const bg = sf.background;
  if (typeof bg === 'string') return bg;
  if (bg && 'stops' in bg) return bg.stops[Math.floor(bg.stops.length / 2)][1];
  return '#000000';
}

function lookRules(c: Ctx) {
  const p = c.prep.project;
  for (const s of p.scenes) {
    const bg = s.background;
    if (bg && typeof bg === 'object' && bg.gradient === 'linear') {
      const darkest = Math.min(...bg.stops.map(([, col]) => luminance(String(c.prep.tokens.resolve(col))) ?? 1));
      if (darkest < 0.03) add(c, { code: 'banding-risk', severity: 'info', category: 'look', scene: s.id, path: `/scenes/${s.id}/background`, message: `full-frame linear gradient on a dark ground can band in H.264; add grain (Phase 5) or use a radial gradient` }, s);
    }
    const walk = (ls: Scene['layers']) => ls.forEach((l) => {
      if ((l.role === 'accent' || l.role === 'atmosphere') && Number(l.props.opacity ?? 1) < 0.15) add(c, { code: 'accent-too-faint', severity: 'info', category: 'look', scene: s.id, target: l.id, message: `${l.id}: atmospheric accent below 15% opacity is invisible after compression` }, s);
      if (l.children) walk(l.children);
    });
    walk(s.layers);
    for (const m of s.motions ?? []) if (m.preset === 'enter.slide') { /* counted below */ }
    if (c.dir) {
      const check = (ls: Scene['layers']) => ls.forEach((l) => {
        if (l.type === 'image' && l.asset) {
          const a = p.assets?.[l.asset];
          if (!a) add(c, { code: 'missing-asset', severity: 'error', category: 'assets', scene: s.id, target: l.id, message: `${l.id} references unknown asset "${l.asset}"`, path: `/scenes/${s.id}/layers/${l.id}/asset` }, s);
          else if (!existsSync(join(c.dir!, a.path))) add(c, { code: 'missing-asset', severity: 'error', category: 'assets', scene: s.id, target: l.id, message: `asset file not found: ${a.path}`, path: `/assets/${l.asset}` }, s);
        }
        if (l.children) check(l.children);
      });
      check(s.layers);
    }
  }
  const banned = new Set(p.review?.banned ?? []);
  const lifted = new Set(p.review?.styleLifts ?? []);
  if (banned.has('fade-slide-up-everywhere') && !lifted.has('fade-slide-up-everywhere')) {
    const ups = p.scenes.flatMap((s) => (s.motions ?? []).filter((m) => m.preset === 'enter.slide' && (m.params?.from ?? 'left') === 'down').map((m) => m.id));
    if (ups.length >= 3) add(c, { code: 'banned-default', severity: 'info', category: 'look', message: `fade-and-slide-up used ${ups.length} times (${ups.slice(0, 4).join(', ')}): reads as a generated default` });
  }
  if (banned.has('everything-centred') && !lifted.has('everything-centred')) {
    const texts = p.scenes.flatMap((s) => s.layers.filter((l) => l.type === 'text' && l.role !== 'caption'));
    if (texts.length >= 4 && texts.every((l) => (l.anchor ?? 'center') === 'center' || l.anchor === 'C3' || l.anchor === 'D3' || l.anchor === 'C4' || l.anchor === 'D4')) {
      add(c, { code: 'banned-default', severity: 'info', category: 'look', message: 'every text block is centred; vary composition with the anchor grid' });
    }
  }
}

export interface LintOptions {
  formatId?: string; measurer: Measurer; dir?: string; imageSize?: (a: string) => [number, number] | undefined; rules?: string[];
  /** Vector glyph engine, to report text that falls back to (stepping) canvas text. */
  glyphs?: GlyphText;
  /** The newest bake of a web layer (Node only; without it the web rules are skipped). */
  webBake?: (layer: Layer, fps: number) => { duration: number; fps: number; network: string[]; stale?: boolean; webgpuMissing?: boolean } | null;
}

export function lint(project: Project, o: LintOptions): Finding[] {
  const schemaErrs = validateSchema(project);
  if (schemaErrs.length) return schemaErrs;
  const out: Finding[] = [...validateIds(project)];
  const prep = prepare(project, { formatId: o.formatId, measurer: o.measurer });
  for (const e of prep.errors) out.push({ code: 'motion-invalid', severity: 'error', category: 'motion', message: e });
  const c: Ctx = { prep, out, W: prep.format.w, H: prep.format.h, m: o.measurer, dir: o.dir, imageSize: o.imageSize };
  pipelineRules(c);
  // Colours that don't parse are silently ignored by canvas: make them loud.
  for (const ps of prep.scenes) {
    for (const [id, props] of ps.base) for (const k of ['fill', 'stroke', 'color']) {
      const v = props[k];
      if (typeof v === 'string' && v !== 'none' && !paintValid(v, (x) => !!parseColor(x))) add(c, { code: 'bad-color', severity: 'error', category: 'look', scene: ps.scene.id, target: id, path: `/scenes/${ps.scene.id}/layers/${id}/props/${k}`, message: `${id}.${k} = "${v}" is not a colour` }, ps.scene);
    }
    for (const [id, fx] of ps.effects) for (const [k, v] of [['glow', fx?.glow?.color], ['shadow', fx?.shadow?.color]] as const) {
      if (typeof v === 'string' && !parseColor(v)) add(c, { code: 'bad-color', severity: 'error', category: 'look', scene: ps.scene.id, target: id, path: `/scenes/${ps.scene.id}/layers/${id}/effects/${k}/color`, message: `${id} ${k} colour "${v}" is not a colour` }, ps.scene);
    }
  }
  if (o.glyphs) for (const ps of prep.scenes) for (const [id, props] of ps.base) {
    if (ps.layers.get(id)?.layer.type !== 'text') continue;
    const spec = specOf(props);
    const face = o.glyphs.face(spec);
    const text = String(props.text ?? '');
    if (!face) add(c, { code: 'text-fallback', severity: 'warn', category: 'look', scene: ps.scene.id, target: id, path: `/scenes/${ps.scene.id}/layers/${id}/props/font`, message: `font "${spec.family}" not found; ${id} uses canvas text, which steps when it moves or scales`, fix: 'Install the font, add it as a font asset, or use an available family.' }, ps.scene);
    else if (!o.glyphs.covers(face, text)) add(c, { code: 'text-fallback', severity: 'info', category: 'look', scene: ps.scene.id, target: id, message: `${id} has characters "${face.family}" lacks (emoji/symbols); those lines use canvas text and may step under slow motion` }, ps.scene);
  }
  if (o.webBake) for (const ps of prep.scenes) for (const [id, pl] of ps.layers) {
    const ly = pl.layer;
    if (ly.type !== 'web' || !ly.web) continue;
    const at = { scene: ps.scene.id, target: id, path: `/scenes/${ps.scene.id}/layers/${id}/web` };
    const b = o.webBake(ly, prep.fps);
    if (!b) { add(c, { code: 'web-not-baked', severity: 'info', category: 'pipeline', ...at, message: `web layer ${id} has no captured frames yet`, fix: 'Render or still bakes it, or run `web bake`.' }, ps.scene); continue; }
    if (b.stale) { add(c, { code: 'web-stale', severity: 'info', category: 'pipeline', ...at, message: `the page or settings of ${id} changed since its frames were captured`, fix: 'Render or still bakes it again, or run `web bake`.' }, ps.scene); continue; }
    if (b.webgpuMissing) add(c, { code: 'web-webgpu', severity: 'warn', category: 'pipeline', ...at, message: `the page in ${id} asked for WebGPU and got none (no GPU); its frames may be blank`, fix: 'Bake on a machine with a GPU (`web gpu` shows what the browser gets).' }, ps.scene);
    const rate = ly.web.rate ?? 1, end = (ly.web.offset ?? 0) + rate * (ps.scene.durationFrames / prep.fps);
    if (b.duration > 0 && end > b.duration + 1 / prep.fps) add(c, { code: 'web-duration', severity: 'warn', category: 'timing', ...at, message: `the page in ${id} ends at ${b.duration.toFixed(2)} s but the layer runs to ${end.toFixed(2)} s; its last frame holds`, fix: 'Lengthen the page (data-duration), raise the speed, or shorten the scene.' }, ps.scene);
    if (b.network.length) add(c, { code: 'web-network', severity: 'warn', category: 'pipeline', ...at, message: `the page in ${id} loaded ${b.network.length} file(s) from the internet (${new URL(b.network[0]).host}…); renders then depend on the network`, fix: 'Save those files in the page folder and point the page at them.' }, ps.scene);
  }
  prep.scenes.forEach((ps, i) => {
    motionRules(c, ps);
    frameRules(c, ps, i === prep.scenes.length - 1);
  });
  lookRules(c);
  const filtered = o.rules?.length ? out.filter((f) => o.rules!.includes(f.code)) : out;
  const rank = { error: 0, warn: 1, info: 2 } as const;
  return filtered.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.frame ?? 0) - (b.frame ?? 0));
}

/** True when an ease actually travels past its target (a control point above 1 alone is not
 *  overshoot: the measured softLand curve has y1 = 1.089 yet never passes 1). */
function passesTarget(fn: (t: number) => number): boolean {
  for (let i = 1; i < 40; i++) if (fn(i / 40) > 1.004) return true;
  return false;
}
