// Inspector: plain-language controls for the selected element (content,
// position, look, animations) or, with nothing selected, the current scene.
import type { Layer, MotionInstance, Scene } from '../../schema/types.js';
import { PRESETS, TRANSITIONS, type ParamDef } from '../../core/presets.js';
import { S, currentScene, edit, selectedLayer, redraw, motionsOf, sceneById, uniqueMotionId } from './state.js';
import { CATEGORY, PRESET_NAMES, PARAM_LABELS, PARAM_HELP, EASE_NAMES, SPRING_NAMES, TRANSITION_NAMES, WEIGHT_NAMES, layerKindName, presetName, durationSeconds, friendlyValue } from './names.js';
import { h, icon, fmtTime } from './ui.js';
import { removeMotion, deleteLayer, duplicateLayer, reorderLayer, addScene, deleteScene, setSceneProp } from './actions.js';
import { seek, isWebLive, setWebLive } from './editor.js';
import { webBakeOf } from './engine.js';
import { openAnimate } from './panels.js';
import { clipInspector } from './clipinspector.js';
import { addMotion } from './actions.js';
import { EXPRESSION_NAMES } from '../../core/character.js';

let fontList: string[] = [];
void fetch('/fonts/list').then((r) => r.json()).then((l: { family: string }[]) => { fontList = l.map((x) => x.family); }).catch(() => {});

// ---- controls ---------------------------------------------------------------------
export function field(label: string, control: Node, help?: string) {
  const stack = control instanceof HTMLElement && (control.classList.contains('dur-ctl') || control.classList.contains('color-ctl') && control.querySelectorAll('.sw').length > 6);
  return h('div', { class: `f-row${stack ? ' stack' : ''}` }, h('label', { title: help ?? label }, label), control);
}

export function numberCtl(value: number | undefined, o: { min: number; max: number; step?: number; def?: number; unit?: string }, on: (v: number | null) => void) {
  const step = o.step ?? 1;
  const cur = value ?? o.def ?? o.min;
  const r = h('input', { type: 'range', min: o.min, max: o.max, step, value: String(Math.max(o.min, Math.min(o.max, cur))) });
  const n = h('input', { type: 'number', step, value: value === undefined ? '' : String(+(+value).toFixed(3)), placeholder: o.def !== undefined ? String(o.def) : '' });
  r.addEventListener('input', () => { n.value = r.value; on(Number(r.value)); });
  n.addEventListener('change', () => { if (n.value === '') on(null); else { r.value = n.value; on(Number(n.value)); } });
  return h('div', { class: 'num-ctl' }, r, n, o.unit ? h('span', { class: 'unit' }, o.unit) : null);
}

export function colorCtl(value: unknown, on: (v: string) => void) {
  const toks = S.prep.tokens.list().filter((t) => t.path.startsWith('color.') && typeof t.value === 'string' && /^#|^rgb/.test(String(t.value)));
  const resolved = typeof value === 'string' && value.startsWith('{') ? String(S.prep.tokens.resolve(value)) : String(value ?? '#ffffff');
  const hex = /^#[0-9a-f]{6}$/i.test(resolved) ? resolved : '#ffffff';
  const pick = h('input', { type: 'color', value: hex, title: 'Custom colour' });
  pick.addEventListener('input', () => on(pick.value));
  return h('div', { class: 'color-ctl' },
    h('div', { class: 'swatches' }, toks.map((t) => h('button', { class: `sw${value === `{${t.path}}` ? ' on' : ''}`, title: `${t.path.slice(6)} (${t.value})`, style: `background:${t.value}`, onclick: () => on(`{${t.path}}`) }))),
    pick);
}

export function selectCtl(options: { value: string; label: string }[], cur: string | undefined, on: (v: string) => void, placeholder?: string) {
  const s = h('select', null);
  if (placeholder !== undefined && !options.some((o) => o.value === cur)) s.add(new Option(placeholder, '', true, true));
  for (const o of options) s.add(new Option(o.label, o.value, false, o.value === cur));
  if (cur && !options.some((o) => o.value === cur)) s.add(new Option(cur, cur, false, true));
  s.addEventListener('change', () => on(s.value));
  return s;
}

function segCtl(options: { value: string; label: string | Node }[], cur: string, on: (v: string) => void) {
  const wrap = h('div', { class: 'seg small' });
  for (const o of options) {
    const b = h('button', { class: o.value === cur ? 'on' : '', onclick: () => { wrap.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); on(o.value); } }, o.label);
    wrap.appendChild(b);
  }
  return wrap;
}

/** Seconds + quick chips. Stores "0.60s" strings (or a token if a chip names one). */
function durationCtl(value: unknown, def: unknown, on: (v: unknown) => void) {
  const fps = S.prep.fps;
  const resolve = (v: unknown) => durationSeconds(typeof v === 'string' && v.startsWith('{') ? S.prep.tokens.resolve(v) : v, fps);
  const curS = resolve(value ?? def) ?? 0.6;
  const defS = resolve(def) ?? curS;
  const n = h('input', { type: 'number', step: 0.05, min: 0, value: curS.toFixed(2) });
  n.addEventListener('change', () => on(n.value === '' ? null : `${Math.max(0, Number(n.value)).toFixed(2)}s`));
  const chip = (label: string, mult: number) => h('button', { class: `chip${Math.abs(curS - defS * mult) < 0.02 ? ' on' : ''}`, onclick: () => on(mult === 1 ? null : `${(defS * mult).toFixed(2)}s`) }, label);
  return h('div', { class: 'dur-ctl' }, h('div', { class: 'chips' }, chip('Faster', 0.6), chip('Default', 1), chip('Slower', 1.6)), h('div', { class: 'num-ctl' }, n, h('span', { class: 'unit' }, 's')));
}

function easeOptions() {
  const toks = S.prep.tokens.list().filter((t) => t.path.startsWith('motion.ease.')).map((t) => ({ value: `{${t.path}}`, label: EASE_NAMES[t.path] ?? t.path.split('.').pop()! }));
  return [...toks, { value: 'linear', label: EASE_NAMES.linear }, { value: 'easeInOutExpo', label: EASE_NAMES.easeInOutExpo }];
}
function springOptions() {
  return S.prep.tokens.list().filter((t) => t.path.startsWith('motion.spring.')).map((t) => ({ value: `{${t.path}}`, label: SPRING_NAMES[t.path] ?? t.path.split('.').pop()! }));
}

function paramCtl(key: string, pd: ParamDef, value: unknown, on: (v: unknown) => void): Node {
  switch (pd.type) {
    case 'duration': return durationCtl(value, pd.default, on);
    case 'ease': return selectCtl(easeOptions(), typeof value === 'string' ? value : JSON.stringify(value), (v) => on(v));
    case 'spring': return selectCtl(springOptions(), typeof value === 'string' ? value : JSON.stringify(value), (v) => on(v));
    case 'enum': return selectCtl((pd.options ?? []).map((o) => ({ value: o, label: o[0].toUpperCase() + o.slice(1) })), String(value ?? pd.default ?? ''), on);
    case 'color': return colorCtl(value ?? pd.default, on);
    case 'boolean': { const c = h('input', { type: 'checkbox', checked: !!(value ?? pd.default) }); c.addEventListener('change', () => on(c.checked)); return c; }
    case 'number': {
      const d = Number(pd.default ?? 0);
      const mn = pd.min ?? (key.includes('scale') || key === 'zoom' || key === 'zoomTo' ? 0 : Math.min(0, -Math.abs(d) * 3 - 100));
      const mx = pd.max ?? (key === 'zoomTo' || key === 'zoom' ? 2 : key.includes('scale') || key === 'toScale' ? 3 : Math.max(10, Math.abs(d) * 3 + 100));
      const step = mx - mn <= 4 ? 0.01 : 1;
      return numberCtl(value === undefined ? undefined : Number(value), { min: mn, max: mx, step, def: d }, (v) => on(v));
    }
    default: {
      const big = key === 'to' || key === 'text';
      const t = big ? h('textarea', { rows: 2, value: String(value ?? '') }) : h('input', { type: 'text', value: value === undefined ? '' : String(value) });
      t.addEventListener('change', () => on((t as HTMLInputElement).value === '' ? null : (t as HTMLInputElement).value));
      return t;
    }
  }
}

// ---- main ----------------------------------------------------------------------------
export function renderInspector(el: HTMLElement) {
  if (el.contains(document.activeElement) && document.activeElement !== el && (document.activeElement as HTMLElement).tagName !== 'BUTTON') return; // don't yank inputs from under the cursor
  el.innerHTML = '';
  if (!S.prep) return;
  const clip = S.selClip ? (S.project.audio?.tracks ?? []).find((c) => c.id === S.selClip) : undefined;
  if (clip) { clipInspector(el, clip); return; }
  const sl = selectedLayer();
  if (sl && S.sel) layerInspector(el, sl.layer, sl.path, sceneById(S.sel.sceneId)!);
  else sceneInspector(el, currentScene().scene);
}

function section(title: string, ...kids: (Node | null)[]) {
  return h('section', { class: 'i-sec' }, h('h4', null, title), ...kids);
}

function layerInspector(el: HTMLElement, layer: Layer, path: string, scene: Scene) {
  const p = layer.props;
  const setProp = (k: string, ms = 250) => (v: unknown) => edit(() => [v === null || v === undefined ? { op: 'remove', path: `${path}/props/${k}` } : { op: 'add', path: `${path}/props/${k}`, value: v }], {
    key: `${path}/props/${k}`, ms, local: () => { if (v === null || v === undefined) delete p[k]; else p[k] = v as never; }, parts: ['canvas'],
  });
  const name = h('input', { type: 'text', class: 'name-input', value: layer.name ?? '', placeholder: layer.id, title: 'Name (only for you; Claude refers to it by its id)' });
  name.addEventListener('change', () => edit([name.value ? { op: 'add', path: `${path}/name`, value: name.value } : { op: 'remove', path: `${path}/name` }], { local: () => { if (name.value) layer.name = name.value; else delete layer.name; }, parts: ['timeline'] }));
  el.append(h('div', { class: 'i-head' },
    h('span', { class: 'kind-pill' }, layerKindName(layer.type, layer.role)), name,
    h('div', { class: 'i-actions' },
      h('button', { class: 'icon-btn', title: 'Bring forward', onclick: () => reorderLayer(1) }, icon('up', 15)),
      h('button', { class: 'icon-btn', title: 'Send backward', onclick: () => reorderLayer(-1) }, icon('down', 15)),
      h('button', { class: 'icon-btn', title: 'Duplicate (Ctrl+D)', onclick: duplicateLayer }, icon('copy', 15)),
      h('button', { class: 'icon-btn danger', title: 'Delete (Del)', onclick: deleteLayer }, icon('trash', 15)))),
    h('p', { class: 'muted tiny id-line' }, `id: ${layer.id}${layer.anchor ? ` · anchored ${layer.anchor === 'center' ? 'to the centre' : `at grid cell ${layer.anchor}`}` : ''}`));

  if (layer.type === 'text') {
    const ta = h('textarea', { rows: 3, value: String(p.text ?? ''), 'data-k': 'text' });
    ta.addEventListener('input', () => setProp('text', 400)(ta.value));
    const fam = String(p.font ?? '{type.family.display}');
    const famOptions = [
      ...S.prep.tokens.list().filter((t) => t.path.startsWith('type.family.')).map((t) => ({ value: `{${t.path}}`, label: `${t.path.split('.').pop()} (${String(t.value).split(',')[0]})` })),
      ...fontList.map((f) => ({ value: f, label: f })),
    ];
    el.append(section('Text',
      ta,
      field('Font', selectCtl(famOptions, fam, setProp('font'))),
      field('Size', numberCtl(p.size as number | undefined, { min: 8, max: 400, def: 64, unit: 'px' }, setProp('size', 120))),
      field('Weight', selectCtl(Object.entries(WEIGHT_NAMES).map(([w, n]) => ({ value: w, label: n })), String(p.weight ?? 600), (v) => setProp('weight')(Number(v)))),
      field('Colour', colorCtl(p.color ?? '#ffffff', setProp('color', 120))),
      field('Align', segCtl([{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }], String(p.align ?? 'center'), setProp('align'))),
      field('Letter spacing', numberCtl(p.letterSpacing as number | undefined, { min: -20, max: 120, step: 0.5, def: 0, unit: 'px' }, setProp('letterSpacing', 120))),
      field('Line height', numberCtl(p.lineHeight as number | undefined, { min: 0.7, max: 2.5, step: 0.01, def: 1.15 }, setProp('lineHeight', 120))),
      field('Wrap width', numberCtl(p.maxWidth as number | undefined, { min: 0, max: S.prep.format.w, def: 0, unit: 'px' }, setProp('maxWidth', 150)), 'Lines wrap at this width (empty = never wrap)')));
  } else if (layer.type === 'web') {
    // A web page captured frame by frame. Settings live in layer.web; the box is props.w/h.
    const web = layer.web ?? {};
    const setWeb = (k: string, ms = 250) => (v: unknown) => edit(() => [v === null || v === undefined || v === '' ? { op: 'remove', path: `${path}/web/${k}` } : { op: 'add', path: `${path}/web/${k}`, value: v }], {
      key: `${path}/web/${k}`, ms, local: () => { const w = (layer.web ??= {}) as Record<string, unknown>; if (v === null || v === undefined || v === '') delete w[k]; else w[k] = v; }, parts: ['canvas'],
    });
    const bake = webBakeOf(layer.id);
    const live = h('input', { type: 'checkbox', checked: isWebLive() });
    live.addEventListener('change', () => setWebLive(live.checked));
    el.append(section('Web page',
      h('p', { class: 'hint' }, web.src ? `Page: ${web.src}` : 'Inline page'),
      h('p', { class: 'hint' }, bake ? `Captured: ${bake.frames.length} frames (${bake.duration.toFixed(1)} s of page)` : 'Not captured yet. Bake it to see it here and in exports.'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'mini', onclick: () => void S.client.post('web-bake', { layer: layer.id }) }, bake ? 'Bake again' : 'Bake'),
        h('label', { class: 'mini', title: 'Shows the real page over the canvas while you scrub. Layers above it are not drawn on top.' }, live, ' Live page (stacking approximate)')),
      field('Width', numberCtl(p.w as number | undefined, { min: 0, max: S.prep.format.w * 2, def: 100, unit: 'px' }, setProp('w', 120))),
      field('Height', numberCtl(p.h as number | undefined, { min: 0, max: S.prep.format.h * 2, def: 100, unit: 'px' }, setProp('h', 120))),
      field('Fit', segCtl([{ value: 'contain', label: 'Fit' }, { value: 'cover', label: 'Fill' }, { value: 'stretch', label: 'Stretch' }], String(web.fit ?? 'contain'), setWeb('fit')), 'How the page sits in the box'),
      field('Starts at', numberCtl(web.offset, { min: 0, max: 600, step: 0.1, def: 0, unit: 's' }, setWeb('offset', 200)), 'Page time when the scene starts'),
      field('Speed', numberCtl(web.rate, { min: 0.05, max: 8, step: 0.05, def: 1, unit: '×' }, setWeb('rate', 200)), 'Page seconds per video second'),
      field('See-through', segCtl([{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }], web.transparent === false ? '0' : '1', (v) => setWeb('transparent')(v === '1' ? undefined : false)), 'Keep the page background transparent')));
  } else if (layer.type !== 'group' && layer.type !== 'image' && layer.type !== 'character') {
    el.append(section('Shape',
      layer.type !== 'path' ? field('Width', numberCtl(p.w as number | undefined, { min: 0, max: S.prep.format.w, def: 100, unit: 'px' }, setProp('w', 120))) : null,
      layer.type !== 'path' ? field('Height', numberCtl(p.h as number | undefined, { min: 0, max: S.prep.format.h, def: 100, unit: 'px' }, setProp('h', 120))) : null,
      layer.type === 'rect' ? field('Corners', numberCtl(p.radius as number | undefined, { min: 0, max: 300, def: 0, unit: 'px' }, setProp('radius', 120))) : null,
      field('Fill', colorCtl(p.fill ?? '#ffffff', setProp('fill', 120))),
      field('Outline', colorCtl(p.stroke ?? '#ffffff', setProp('stroke', 120))),
      field('Outline width', numberCtl(p.strokeWidth as number | undefined, { min: 0, max: 40, step: 0.5, def: 0, unit: 'px' }, setProp('strokeWidth', 120)))));
  } else if (layer.type === 'character') {
    // Expression is the face at rest (scene start); "Change expression" adds a switch at the playhead.
    const spec = S.project.characters?.[String(p.character ?? '')];
    const chars = Object.entries(S.project.characters ?? {}).map(([id, c]) => ({ value: id, label: c.name ?? id }));
    const gestures = Object.keys(PRESETS).filter((k) => PRESETS[k].targets === 'character' && !['char.say', 'char.walkOut'].includes(k));
    const exprSel = selectCtl(EXPRESSION_NAMES.map((e) => ({ value: e, label: e.charAt(0).toUpperCase() + e.slice(1) })), String(p.expression ?? 'neutral'), setProp('expression'));
    const sayAt = selectCtl(EXPRESSION_NAMES.map((e) => ({ value: e, label: e })), undefined, (v) => { if (v) addMotion('char.say', layer.id, { expression: v }); }, 'Switch face at the playhead…');
    el.append(section('Character',
      spec ? null : h('p', { class: 'hint warn' }, 'This character is missing from the project. Pick one below or add one from the Characters panel.'),
      field('Who', selectCtl(chars, String(p.character ?? ''), setProp('character'), 'Choose…')),
      field('Expression', exprSel, 'The face at the start of the scene'),
      field('', sayAt),
      field('Height', numberCtl(p.h as number | undefined, { min: 40, max: S.prep.format.h * 1.5, def: 400, unit: 'px' }, setProp('h', 120))),
      field('Talks with the voice', segCtl([{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }], String(Number(p.talk ?? 1) > 0.5 ? 1 : 0), (v) => setProp('talk')(Number(v))), 'The mouth moves with the narration'),
      field('Looks', numberCtl(p.lookX as number | undefined, { min: -1, max: 1, step: 0.05, def: 0 }, setProp('lookX', 120)), 'Where the eyes look: left (−1) to right (+1)'),
      field('Facing', segCtl([{ value: '1', label: 'Right' }, { value: '-1', label: 'Left' }], String(Number(p.facing ?? 1) < 0 ? -1 : 1), (v) => setProp('facing')(Number(v)))),
      h('div', { class: 'gesture-grid' }, gestures.map((g) => h('button', { class: 'mini', title: PRESET_NAMES[g]?.blurb ?? g, onclick: () => addMotion(g, layer.id) }, PRESET_NAMES[g]?.name ?? g))),
      h('p', { class: 'hint' }, 'Gestures are added at the playhead. Blinking, breathing and lip-sync happen on their own.')));
  } else if (layer.type === 'image') {
    el.append(section('Image',
      field('Width', numberCtl(p.w as number | undefined, { min: 0, max: S.prep.format.w * 2, unit: 'px' }, setProp('w', 120))),
      field('Height', numberCtl(p.h as number | undefined, { min: 0, max: S.prep.format.h * 2, unit: 'px' }, setProp('h', 120)))));
  }

  el.append(section('Position',
    h('p', { class: 'hint' }, 'Tip: drag it on the canvas, or use the arrow keys (Shift = 10 px).'),
    field('Left / right', numberCtl(p.x as number | undefined, { min: -S.prep.format.w, max: S.prep.format.w, def: 0, unit: 'px' }, setProp('x', 120))),
    field('Up / down', numberCtl(p.y as number | undefined, { min: -S.prep.format.h, max: S.prep.format.h, def: 0, unit: 'px' }, setProp('y', 120))),
    field('Scale', numberCtl(p.scale as number | undefined, { min: 0, max: 3, step: 0.01, def: 1 }, setProp('scale', 120))),
    field('Rotation', numberCtl(p.rotation as number | undefined, { min: -180, max: 180, step: 0.5, def: 0, unit: '°' }, setProp('rotation', 120))),
    field('Opacity', numberCtl(p.opacity as number | undefined, { min: 0, max: 1, step: 0.01, def: 1 }, setProp('opacity', 120)))));

  // Look: glow, shadow, blur.
  const fx = layer.effects ?? {};
  const setFx = (k: 'glow' | 'shadow', v: unknown) => {
    const next = { ...(layer.effects ?? {}) } as Record<string, unknown>;
    if (v === null) delete next[k]; else next[k] = v;
    edit(() => [Object.keys(next).length ? { op: 'add', path: `${path}/effects`, value: next } : { op: 'remove', path: `${path}/effects` }], { key: `${path}/effects`, ms: 200, local: () => { if (Object.keys(next).length) layer.effects = next as Layer['effects']; else delete layer.effects; }, parts: ['canvas'] });
  };
  const glow = fx.glow as { color: string; blur: number; opacity?: number; passes?: number } | undefined;
  const shadow = fx.shadow as { color: string; blur: number; x?: number; y?: number } | undefined;
  const glowOn = h('input', { type: 'checkbox', checked: !!glow });
  glowOn.addEventListener('change', () => { setFx('glow', glowOn.checked ? { color: String(p.fill ?? p.color ?? '{color.accent}'), blur: 40, opacity: 0.8, passes: 2 } : null); setTimeout(() => redraw('inspector'), 50); });
  const shOn = h('input', { type: 'checkbox', checked: !!shadow });
  shOn.addEventListener('change', () => { setFx('shadow', shOn.checked ? { color: 'rgba(0,0,0,0.5)', blur: 24, x: 0, y: 10 } : null); setTimeout(() => redraw('inspector'), 50); });
  el.append(section('Look',
    field('Glow', glowOn),
    glow ? field('Glow colour', colorCtl(glow.color, (v) => setFx('glow', { ...glow, color: v }))) : null,
    glow ? field('Glow size', numberCtl(glow.blur, { min: 0, max: 200, def: 40, unit: 'px' }, (v) => setFx('glow', { ...glow, blur: v ?? 40 }))) : null,
    glow ? field('Glow strength', numberCtl(glow.opacity ?? 1, { min: 0, max: 1, step: 0.01, def: 1 }, (v) => setFx('glow', { ...glow, opacity: v ?? 1 }))) : null,
    field('Shadow', shOn),
    shadow ? field('Shadow softness', numberCtl(shadow.blur, { min: 0, max: 120, def: 24, unit: 'px' }, (v) => setFx('shadow', { ...shadow, blur: v ?? 24 }))) : null,
    shadow ? field('Shadow drop', numberCtl(shadow.y ?? 0, { min: -100, max: 100, def: 10, unit: 'px' }, (v) => setFx('shadow', { ...shadow, y: v ?? 0 }))) : null,
    field('Blur', numberCtl(p.blur as number | undefined, { min: 0, max: 60, step: 0.5, def: 0, unit: 'px' }, setProp('blur', 120)))));

  // Animations
  const ms = motionsOf(scene, layer.id);
  const anim = section('Animations',
    ms.length ? null : h('p', { class: 'hint' }, 'No animation yet: it just sits there. Add an entrance so it arrives with style.'),
    ...ms.map((m) => motionCard(m, scene)),
    h('button', { class: 'add-anim', onclick: () => openAnimate() }, icon('plus', 15), 'Add animation'));
  el.append(anim);
  if (S.selMotion) requestAnimationFrame(() => el.querySelector(`[data-m="${S.selMotion}"]`)?.scrollIntoView({ block: 'nearest' }));
}

function startLabel(m: MotionInstance, scene: Scene): string {
  if (typeof m.at === 'number') return `at ${(m.at / S.prep.fps).toFixed(2)} s`;
  const cue = m.at.cue;
  const off = (m.at.offset ?? 0) / S.prep.fps;
  const offTxt = off ? ` ${off > 0 ? '+' : '−'} ${Math.abs(off).toFixed(2)} s` : '';
  const endM = /^(.+)\.end$/.exec(cue);
  const ref = (scene.motions ?? []).find((x) => x.id === (endM ? endM[1] : cue));
  const refName = ref ? `“${presetName(ref.preset)}” on ${ref.target}` : cue;
  if (cue === 'scene.start') return `when the scene starts${offTxt}`;
  if (cue === 'scene.end') return `at the scene end${offTxt}`;
  if (cue.startsWith('word:')) return `when the word ${cue.slice(5)} is spoken${offTxt}`;
  return `${endM ? 'when' : 'with'} ${refName} ${endM ? 'ends' : 'starts'}${offTxt}`;
}

function motionCard(m: MotionInstance, scene: Scene): HTMLElement {
  const def = PRESETS[m.preset];
  const nm = PRESET_NAMES[m.preset];
  const ps = S.prep.scenes.find((x) => x.scene.id === scene.id)!;
  const exp = ps.expansions.get(m.id);
  const span = exp?.exp.span ?? [0, 0];
  const mpath = `/scenes/${scene.id}/motions/${m.id}`;
  const setParam = (k: string) => (v: unknown) => {
    const params = { ...(m.params ?? {}) };
    if (v === null || v === undefined || v === '') delete params[k]; else params[k] = v;
    edit(() => [{ op: 'add', path: `${mpath}/params`, value: params }], { key: `${mpath}/params`, ms: 250, local: () => { m.params = params; }, parts: ['canvas', 'timeline'] });
  };
  const open = S.selMotion === m.id;
  const card = h('div', { class: `m-card${open ? ' open' : ''}`, 'data-m': m.id, style: `--c:${CATEGORY[nm?.cat ?? 'other'].color}` });
  const headBtn = h('button', { class: 'm-head', title: `${nm?.blurb ?? def?.description ?? ''}\nEngine id: ${m.preset} · ${m.id}`, onclick: () => { S.selMotion = open ? null : m.id; redraw('inspector', 'timeline'); } },
    h('span', { class: 'm-cat' }, CATEGORY[nm?.cat ?? 'other'].label),
    h('b', null, presetName(m.preset)),
    h('span', { class: 'muted tiny' }, `${fmtTime(span[0] / S.prep.fps)}–${fmtTime(span[1] / S.prep.fps)}`));
  card.append(h('div', { class: 'm-top' }, headBtn,
    h('button', { class: 'icon-btn', title: 'Play this animation', onclick: () => { seek(ps.start + Math.max(0, span[0] - 6)); import('./editor.js').then((e) => e.setPlaying(true)); } }, icon('play', 14)),
    h('button', { class: 'icon-btn danger', title: 'Remove this animation', onclick: () => removeMotion(scene, m.id) }, icon('trash', 14))));
  if (!open) return card;

  const body = h('div', { class: 'm-body' });
  if (nm?.blurb) body.appendChild(h('p', { class: 'hint' }, nm.blurb));
  // Start
  const startRow = h('div', { class: 'start-ctl' });
  startRow.appendChild(h('span', null, `Starts ${startLabel(m, scene)}`));
  if (typeof m.at === 'number') {
    const n = h('input', { type: 'number', step: 0.05, min: 0, value: (m.at / S.prep.fps).toFixed(2) });
    n.addEventListener('change', () => { const at = Math.max(0, Math.round(Number(n.value) * S.prep.fps)); edit([{ op: 'replace', path: `${mpath}/at`, value: at }], { local: () => { m.at = at; }, parts: ['canvas', 'timeline', 'inspector'] }); });
    startRow.append(h('div', { class: 'num-ctl' }, n, h('span', { class: 'unit' }, 's')),
      h('button', { class: 'mini', title: 'Start it at the playhead', onclick: () => { const at = Math.max(0, Math.round(S.time - ps.start)); edit([{ op: 'replace', path: `${mpath}/at`, value: at }], { local: () => { m.at = at; }, parts: ['canvas', 'timeline', 'inspector'] }); } }, 'At playhead'));
  } else {
    const n = h('input', { type: 'number', step: 0.05, value: ((m.at.offset ?? 0) / S.prep.fps).toFixed(2), title: 'Offset in seconds (negative = overlap)' });
    const cue = m.at.cue;
    n.addEventListener('change', () => { const at = { cue, offset: Math.round(Number(n.value) * S.prep.fps) }; edit([{ op: 'replace', path: `${mpath}/at`, value: at }], { local: () => { m.at = at; }, parts: ['canvas', 'timeline', 'inspector'] }); });
    startRow.append(h('div', { class: 'num-ctl' }, h('span', { class: 'unit' }, 'shift'), n, h('span', { class: 'unit' }, 's')),
      h('button', { class: 'mini', title: 'Unlink: start at a fixed time instead', onclick: () => { const at = span[0]; edit([{ op: 'replace', path: `${mpath}/at`, value: at }], { local: () => { m.at = at; }, parts: ['canvas', 'timeline', 'inspector'] }); } }, 'Unlink'));
  }
  body.appendChild(startRow);
  // Params: the common ones first, the rest under "More".
  const entries = Object.entries(def?.params ?? {});
  const primary = new Set(['dur', 'spring', 'from', 'distance', 'to', 'zoomTo', 'fromScale', 'stagger', 'peak', 'degrees', 'stretch', 'x', 'y', 'scale', 'zoom']);
  const more = h('div', { class: 'more' });
  let moreCount = 0;
  for (const [k, pd] of entries) {
    const cur = m.params?.[k] ?? S.project.presets?.[m.preset]?.params?.[k]?.default;
    const ctl = field(PARAM_LABELS[k] ?? k, paramCtl(k, pd, cur, setParam(k)), `${PARAM_HELP[k] ?? pd.description ?? ''}${cur === undefined ? ` Default: ${friendlyValue(pd.default, S.prep.tokens, S.prep.fps)}` : ''}`.trim());
    if (primary.has(k)) body.appendChild(ctl); else { more.appendChild(ctl); moreCount++; }
  }
  if (moreCount) body.appendChild(h('details', null, h('summary', null, `More settings (${moreCount})`), more));
  card.appendChild(body);
  return card;
}

// ---- scene --------------------------------------------------------------------------
function sceneInspector(el: HTMLElement, scene: Scene) {
  const fps = S.prep.fps;
  const idx = S.project.scenes.indexOf(scene);
  const name = h('input', { type: 'text', class: 'name-input', value: scene.name ?? '', placeholder: scene.id });
  name.addEventListener('change', () => setSceneProp(scene, 'name', name.value || null));
  const len = h('input', { type: 'number', step: 0.1, min: 0.3, value: (scene.durationFrames / fps).toFixed(2) });
  len.addEventListener('change', () => { const d = Math.max(Math.round(fps * 0.3), Math.round(Number(len.value) * fps)); edit([{ op: 'replace', path: `/scenes/${scene.id}/durationFrames`, value: d }], { local: () => { scene.durationFrames = d; }, parts: ['canvas', 'timeline', 'inspector'] }); });
  el.append(h('div', { class: 'i-head' }, h('span', { class: 'kind-pill' }, `Scene ${idx + 1}`), name,
    h('div', { class: 'i-actions' },
      h('button', { class: 'icon-btn', title: 'Duplicate scene', onclick: () => addScene(idx, scene) }, icon('copy', 15)),
      h('button', { class: 'icon-btn danger', title: 'Delete scene', onclick: () => deleteScene(scene.id) }, icon('trash', 15)))),
    h('p', { class: 'hint' }, 'Nothing selected: these are the scene settings. Click something in the frame to edit it.'));
  el.append(section('Scene',
    field('Length', h('div', { class: 'num-ctl' }, len, h('span', { class: 'unit' }, 's'))),
    field('Background', colorCtl(typeof scene.background === 'string' ? scene.background : '#000000', (v) => setSceneProp(scene, 'background', v, `/scenes/${scene.id}/background`)))));
  if (idx > 0) {
    const tr = scene.transitionIn?.preset ?? 'cut';
    const tdef = TRANSITIONS[tr];
    const setTr = (preset: string, params?: Record<string, unknown>) => setSceneProp(scene, 'transitionIn', preset === 'cut' ? null : { preset, ...(params && Object.keys(params).length ? { params } : {}) });
    el.append(section('Transition into this scene',
      selectCtl(Object.keys(TRANSITIONS).map((k) => ({ value: k, label: `${TRANSITION_NAMES[k]?.name ?? k}: ${TRANSITION_NAMES[k]?.blurb ?? ''}` })), tr, (v) => setTr(v)),
      ...Object.entries(tdef?.params ?? {}).map(([k, pd]) => field(PARAM_LABELS[k] ?? k, paramCtl(k, pd as ParamDef, scene.transitionIn?.params?.[k], (v) => {
        const params = { ...(scene.transitionIn?.params ?? {}) };
        if (v === null) delete params[k]; else params[k] = v;
        setTr(tr, params);
      }))),
      h('button', { class: 'mini', onclick: () => { seek(S.prep.scenes[idx].start - Math.round(fps * 0.4)); import('./editor.js').then((e) => e.setPlaying(true)); } }, icon('play', 12), 'Preview the cut')));
  }
  const push = (scene.motions ?? []).find((m) => m.preset === 'ambient.push' && m.target === 'camera');
  const pushOn = h('input', { type: 'checkbox', checked: !!push });
  pushOn.addEventListener('change', () => {
    if (pushOn.checked) {
      const m = { id: uniqueMotionId(scene, `m_push_${scene.id}`), preset: 'ambient.push', target: 'camera', at: 0, params: { zoomTo: 1.04 } } as MotionInstance;
      edit([scene.motions ? { op: 'add', path: `/scenes/${scene.id}/motions/-`, value: m } : { op: 'add', path: `/scenes/${scene.id}/motions`, value: [m] }], { local: () => { (scene.motions ??= []).push(m); }, parts: ['all'] });
    } else if (push) removeMotion(scene, push.id);
  });
  el.append(section('Camera',
    field('Slow push-in', pushOn, 'A slow constant zoom keeps still moments alive.'),
    push ? field('Push amount', numberCtl(Number(push.params?.zoomTo ?? 1.04), { min: 0.9, max: 1.3, step: 0.005, def: 1.04 }, (v) => {
      const params = { ...(push.params ?? {}), zoomTo: v ?? 1.04 };
      edit(() => [{ op: 'add', path: `/scenes/${scene.id}/motions/${push.id}/params`, value: params }], { key: `${scene.id}/push`, local: () => { push.params = params; }, parts: ['canvas'] });
    })) : null));
  const layers = scene.layers.filter((l) => l.role !== 'caption' && l.role !== 'ambient');
  const nCaps = scene.layers.filter((l) => l.role === 'caption').length;
  el.append(section('In this scene',
    nCaps ? h('p', { class: 'hint' }, `${nCaps} caption${nCaps > 1 ? 's' : ''} (Sound panel to change or remove)`) : null,
    ...layers.slice().reverse().map((l) => h('button', { class: 'layer-item', onclick: () => import('./editor.js').then((e) => e.select(scene.id, l.id)) },
      h('span', { class: 'kind' }, layerKindName(l.type, l.role)), h('span', null, l.name ?? (l.type === 'text' ? String(l.props.text ?? l.id).slice(0, 30) : l.id)),
      h('span', { class: 'muted tiny' }, `${motionsOf(scene, l.id).length} anim.`)))));
}
