// Idea -> video in Studio: the generator panel on the home page, and the plan
// page where the plan is reviewed/edited before the video is built.
import type { Project } from '../../schema/types.js';
import { prepare } from '../../core/evaluate.js';
import { LAYOUTS, LAYOUT_INFO, type VideoPlan, type PlanScene, type LayoutId } from '../../gen/plan.js';
import { DIAGRAMS, DIAGRAM_INFO } from '../../gen/diagrams.js';
import { parseLength } from '../../gen/length.js';

const DIAGRAM_NAMES: Record<string, string> = { orbit: 'Orbit', angle: 'Angle / tilt', rays: 'Light rays', wave: 'Waves', forces: 'Forces', annotate: 'Labelled parts', chart: 'Chart', graph: 'Graph y = f(x)', equation: 'Equation', code: 'Code', flow: 'Flowchart', timeline: 'Timeline', counter: 'Counter', body: 'Body map', meter: 'Gauge / scale', signal: 'Signal path' };
import { paletteTokens } from '../../gen/palettes.js';
import { h, icon, toast, confirmBox } from './ui.js';
import { getJSON, postJSON } from './api.js';
import { cpuCanvas, drawAt, measurer } from './engine.js';

interface Brains {
  claude: { ready: boolean; note: string }; local: { ready: boolean; note: string }; noai: { ready: boolean; note: string };
  palettes: { id: string; name: string; dark: boolean; colors: Record<string, string>; bg: [string, string] }[];
}
const VOICES: [string, string][] = [['af_heart', 'Heart (US, warm)'], ['af_bella', 'Bella (US)'], ['am_michael', 'Michael (US)'], ['bf_emma', 'Emma (UK)'], ['bm_george', 'George (UK)'], ['am_adam', 'Adam (US)']];
const fmtLen = (s: number) => (s < 90 ? `${s} s` : s < 3600 ? `${(s / 60).toFixed(s % 60 ? 1 : 0)} min` : `${(s / 3600).toFixed(1)} h`);

/** The "Generate a video" panel on the home page. */
export function generatorPanel(): HTMLElement {
  const st = { length: '', aspect: '16x9', brain: 'claude', palette: 'auto', voice: true, captions: true, voiceName: 'af_heart', music: 'auto' as string | false, sfx: true, host: 'none', channel: '', model: 'opus', designer: false };
  const idea = h('textarea', { rows: 3, class: 'idea', placeholder: 'What should the video explain?  e.g. "How vaccines work", "Why the sky is blue", "How compound interest grows your money"' });
  const brains = h('div', { class: 'brain-row' }, h('span', { class: 'muted small' }, 'Checking what is available…'));
  const palettes = h('div', { class: 'pal-row' });
  const seg = (opts: [string | number, string][], cur: string | number, on: (v: string) => void) => {
    const w = h('div', { class: 'seg small' });
    for (const [v, l] of opts) { const b = h('button', { class: v === cur ? 'on' : '', onclick: () => { w.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); on(String(v)); } }, l); w.appendChild(b); }
    return w;
  };
  // Free-form length: "45 seconds", "3 min", "as short as possible", "as long as it needs"…
  const lengthIn = h('input', { type: 'text', placeholder: 'e.g. 45 seconds, 3 minutes, as short as possible, as long as it needs', value: '' });
  const lengthHint = h('span', { class: 'muted tiny' }, 'Any length. Leave empty for about 1 minute.');
  lengthIn.addEventListener('input', () => {
    st.length = lengthIn.value;
    const L = parseLength(lengthIn.value);
    lengthHint.textContent = !lengthIn.value.trim() ? 'Any length. Leave empty for about 1 minute.' : L.seconds ? `≈ ${fmtLen(L.seconds)} · about ${Math.max(4, Math.round(L.seconds / 6.5))} scenes` : 'The writer decides the length the topic needs';
  });
  const voiceSel = h('select', { class: 'mini' }, VOICES.map(([v, l]) => h('option', { value: v }, l)));
  voiceSel.addEventListener('change', () => { st.voiceName = voiceSel.value; });
  const voiceOn = h('input', { type: 'checkbox', checked: true });
  const capOn = h('input', { type: 'checkbox', checked: true });
  voiceOn.addEventListener('change', () => { st.voice = voiceOn.checked; voiceSel.disabled = capOn.disabled = !st.voice; });
  capOn.addEventListener('change', () => { st.captions = capOn.checked; });
  // Sound: a mood for the composed music (Auto lets the writer or the topic decide), and effects.
  const MOODS: [string, string][] = [['auto', 'Music: auto'], ['calm', 'Calm'], ['curious', 'Curious'], ['upbeat', 'Upbeat'], ['inspiring', 'Inspiring'], ['tech', 'Tech'], ['dramatic', 'Dramatic'], ['playful', 'Playful'], ['lofi', 'Lo-fi'], ['gentle', 'Gentle'], ['wonder', 'Wonder'], ['off', 'No music']];
  const moodSel = h('select', { class: 'mini', title: 'Background music, composed for this video on your computer' }, MOODS.map(([v, l]) => h('option', { value: v }, l))) as HTMLSelectElement;
  moodSel.addEventListener('change', () => { st.music = moodSel.value === 'off' ? false : moodSel.value; });
  const sfxOn = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  sfxOn.addEventListener('change', () => { st.sfx = sfxOn.checked; });
  // Which Claude writes it (when the Claude brain is chosen): Opus plans best; the plan is then reviewed once by the same model.
  const modelSel = h('select', { class: 'mini', title: 'The Claude model that writes and then reviews the plan (uses your Claude Code subscription). Opus gives the most thorough explanations; Sonnet and Haiku are faster.' },
    h('option', { value: 'opus' }, 'Opus (best explanations)'), h('option', { value: 'sonnet' }, 'Sonnet (faster)'), h('option', { value: 'haiku' }, 'Haiku (fastest)')) as HTMLSelectElement;
  modelSel.addEventListener('change', () => { st.model = modelSel.value; });
  // Claude as designer: it picks every scene's composition from the shot library (more of your Claude usage).
  const designOn = h('input', { type: 'checkbox', title: 'Claude also designs every shot, choosing from the shot library. Uses more of your Claude usage. Off: AnimaGen picks varied shots itself, for free.' }) as HTMLInputElement;
  designOn.addEventListener('change', () => { st.designer = designOn.checked; });
  // Presenter: a mascot that stands beside the content and acts out the narration.
  const hostSel = h('select', { class: 'mini', title: 'A cartoon presenter that talks, reacts and points at things (design your own in the editor’s Characters panel)' }, h('option', { value: 'none' }, 'No presenter'), h('option', { value: 'auto' }, 'Presenter: pick for the topic')) as HTMLSelectElement;
  hostSel.addEventListener('change', () => { st.host = hostSel.value; });
  void getJSON<{ id: string; spec: { name?: string; kind: string } }[]>('/api/characters').then((list) => { for (const c of list) hostSel.add(new Option(`${c.spec.name ?? c.id}${c.spec.kind === 'peeps' ? ' (person)' : c.spec.kind === 'image' ? ' (your picture)' : ''}`, c.id)); }).catch(() => {});
  // End screen: the channel's logo, handles and a subscribe button, from a saved profile.
  const chanSel = h('select', { class: 'mini', title: 'An end screen with your logo, channel name, handles and a subscribe/follow button' }) as HTMLSelectElement;
  const chanForm = h('div', { class: 'chan-form', style: 'display:none' });
  const loadChannels = (pick?: string) => void getJSON<{ id: string; profile: { name: string } }[]>('/api/channels').then((list) => {
    chanSel.innerHTML = '';
    chanSel.add(new Option('No end screen', ''));
    for (const c of list) chanSel.add(new Option(`End screen: ${c.profile.name}`, c.id));
    chanSel.add(new Option('+ New channel profile…', '__new'));
    chanSel.value = pick ?? st.channel ?? '';
  }).catch(() => {});
  loadChannels();
  chanSel.addEventListener('change', () => {
    if (chanSel.value === '__new') { chanForm.style.display = ''; chanSel.value = st.channel; renderChanForm(chanForm, (id) => { st.channel = id; chanForm.style.display = 'none'; loadChannels(id); }); return; }
    st.channel = chanSel.value;
  });
  const go = h('button', { class: 'primary big', onclick: async () => {
    if (idea.value.trim().length < 3) { toast('Describe the video first', 'err'); idea.focus(); return; }
    go.disabled = true;
    try {
      const r = await postJSON<{ id: string }>('/api/generate', { idea: idea.value.trim(), ...st });
      location.hash = `#/plan/${encodeURIComponent(r.id)}`;
    } catch (e) { toast((e as Error).message, 'err'); go.disabled = false; }
  } }, icon('sparkle', 18), 'Write the plan');
  idea.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' && (e as KeyboardEvent).ctrlKey) go.click(); });

  void getJSON<Brains>('/api/brains').then((b) => {
    brains.innerHTML = '';
    const opts: [string, string, string][] = [['claude', 'Claude', 'Best quality'], ['local', 'Built-in AI', 'Offline, private'], ['noai', 'No AI', 'Wikipedia facts']];
    if (!b.claude.ready && b.local.ready) st.brain = 'local';
    else if (!b.claude.ready && !b.local.ready) st.brain = 'noai';
    for (const [id, name, sub] of opts) {
      const info = b[id as 'claude'];
      const btn = h('button', { class: `brain${st.brain === id ? ' on' : ''}${info.ready ? '' : ' off'}`, title: info.note, disabled: !info.ready, onclick: () => { st.brain = id; brains.querySelectorAll('.brain').forEach((x) => x.classList.toggle('on', x === btn)); } },
        h('b', null, name), h('span', null, info.ready ? sub : 'Not installed'));
      if (id === 'local' && !info.ready) {
        const wrap = h('div', { class: 'brain-install' }, btn);
        const dl = h('button', { class: 'mini', title: 'Downloads the llama.cpp runtime (25 MB, github.com/ggml-org) and the Qwen 3 4B model (2.5 GB, Apache-2.0, huggingface.co/unsloth) into the AnimaGen models folder.', onclick: async () => {
          try { await postJSON('/api/brains/install-local', {}); dl.disabled = true; dl.textContent = 'Starting…'; watchInstall(dl); } catch (e) { toast((e as Error).message, 'err'); }
        } }, 'Download (2.5 GB)');
        wrap.appendChild(dl);
        brains.appendChild(wrap);
        continue;
      }
      brains.appendChild(btn);
    }
    for (const p of b.palettes) {
      const btn = h('button', { class: `pal${st.palette === p.id ? ' on' : ''}`, title: (p as { use?: string }).use ? `${p.name}: ${(p as { use?: string }).use}` : p.name, onclick: () => { st.palette = p.id; palettes.querySelectorAll('.pal').forEach((x) => x.classList.toggle('on', x === btn)); } },
        h('span', { class: 'pal-sw', style: `background:linear-gradient(135deg, ${p.bg[0]}, ${p.bg[1]})` }, ['accent', 'accent2', 'accent3'].map((k) => h('i', { style: `background:${p.colors[k]}` }))),
        h('span', null, p.name.split(' (')[0]));
      palettes.appendChild(btn);
    }
  }).catch(() => { brains.textContent = 'Could not check the brains.'; });

  return h('section', { class: 'gen-panel' },
    h('div', { class: 'gen-head' }, h('h2', null, icon('sparkle', 20), 'Generate a video from an idea'), h('span', { class: 'muted small' }, 'AnimaGen writes the script, plans the scenes, draws and animates them, and adds a voice. You review the plan first, and can edit everything after.')),
    idea,
    h('div', { class: 'gen-grid' },
      h('div', { class: 'field' }, h('span', null, 'Length'), lengthIn, lengthHint),
      h('div', { class: 'field' }, h('span', null, 'Shape'), seg([['16x9', 'Landscape'], ['9x16', 'Vertical'], ['1x1', 'Square']], st.aspect, (v) => { st.aspect = v; })),
      h('div', { class: 'field' }, h('span', null, 'Voice'), h('div', { class: 'row2' }, h('label', { class: 'check' }, voiceOn, 'Narration'), voiceSel, h('label', { class: 'check' }, capOn, 'Captions'))),
      h('div', { class: 'field' }, h('span', null, 'Sound'), h('div', { class: 'row2' }, moodSel, h('label', { class: 'check', title: 'Whooshes, pops and hits on the moments that matter (never on every move)' }, sfxOn, 'Sound effects'))),
      h('div', { class: 'field' }, h('span', null, 'Claude model'), modelSel),
      h('label', { class: 'field check', title: designOn.title }, designOn, h('span', null, 'Claude designs the shots')),
      h('div', { class: 'field' }, h('span', null, 'Presenter'), hostSel),
      h('div', { class: 'field' }, h('span', null, 'Ending'), h('div', null, chanSel, chanForm)),
      h('div', { class: 'field wide' }, h('span', null, 'Who writes it'), brains),
      h('div', { class: 'field wide' }, h('span', null, 'Look'), palettes)),
    h('div', { class: 'gen-actions' }, h('span', { class: 'muted tiny' }, 'Ctrl+Enter'), go));
}

/** A small form for a channel profile (name, logo, tagline, handles, call to action). */
function renderChanForm(el: HTMLElement, saved: (id: string) => void) {
  el.innerHTML = '';
  const PLAT: [string, string][] = [['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['x', 'X'], ['facebook', 'Facebook'], ['linkedin', 'LinkedIn'], ['twitch', 'Twitch'], ['website', 'Website']];
  const name = h('input', { type: 'text', placeholder: 'Channel or company name' });
  const tagline = h('input', { type: 'text', placeholder: 'Tagline (optional), e.g. "Science in 3 minutes"' });
  const cta = h('input', { type: 'text', placeholder: 'Button text: Subscribe / Follow / Visit…' });
  const logo = h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.svg' });
  const handles = PLAT.map(([p, l]) => [p, h('input', { type: 'text', placeholder: l === 'Website' ? 'example.com' : `${l} handle, e.g. @name` })] as const);
  const save = h('button', { class: 'primary', onclick: async () => {
    if (!name.value.trim()) { toast('Give the channel a name', 'err'); return; }
    let logoUpload: string | undefined;
    const f = logo.files?.[0];
    if (f) { const r = await fetch(`/api/channels/logo?file=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }).then((x) => x.json()); if (!r.ok) { toast(r.error ?? 'Logo upload failed', 'err'); return; } logoUpload = r.file; }
    const profile = { name: name.value.trim(), tagline: tagline.value.trim() || undefined, cta: cta.value.trim() || undefined, links: handles.filter(([, i]) => i.value.trim()).map(([p, i]) => ({ platform: p, handle: i.value.trim() })) };
    const r = await postJSON<{ ok: boolean; id: string }>('/api/channels/save', { profile, logoUpload });
    toast('Channel saved: it is used for this and future videos', 'ok');
    saved(r.id);
  } }, 'Save channel');
  el.append(name, tagline, h('label', { class: 'c-field' }, h('span', null, 'Logo'), logo), cta, ...handles.map(([, i]) => i), h('div', { class: 'row2' }, save, h('button', { onclick: () => { el.style.display = 'none'; } }, 'Cancel')));
}

let installEvents: EventSource | null = null;
function watchInstall(btn: HTMLButtonElement) {
  installEvents?.close();
  installEvents = new EventSource('/api/events');
  installEvents.addEventListener('job', (e) => {
    const j = JSON.parse((e as MessageEvent).data);
    if (j.kind !== 'install') return;
    if (!btn.isConnected) { installEvents?.close(); return; }
    btn.textContent = j.status === 'running' ? `${Math.round((j.done / Math.max(1, j.total)) * 100)}%` : j.status === 'done' ? 'Installed' : 'Failed';
    btn.title = j.message;
    if (j.status !== 'running') { installEvents?.close(); toast(j.message, j.status === 'done' ? 'ok' : 'err', 6000); if (j.status === 'done') location.reload(); }
  });
}

// ---- plan page ------------------------------------------------------------------------------
type Gen = { idea: string; options: { seconds: number; brain: string; palette: string; voice: boolean; captions: boolean; aspect: string }; plan?: VideoPlan; status: string; error?: string };
let events: EventSource | null = null;

export async function showPlan(root: HTMLElement, id: string) {
  events?.close();
  root.innerHTML = '';
  const page = h('div', { class: 'plan-page' });
  root.appendChild(page);
  let project: Project, gen: Gen;
  let job: { status: string; message: string; done: number; total: number; kind: string } | null = null;
  let dirty = false;
  let saveTimer = 0;
  let brain = 'claude';
  let model = 'opus';

  const load = async () => {
    const j = await getJSON<{ project: Project; jobs: typeof job[] }>(`/api/p/${encodeURIComponent(id)}/project`);
    project = j.project;
    gen = (project.extensions as { generator?: Gen })?.generator as Gen;
    brain = gen?.options?.brain ?? brain;
    job = (j.jobs ?? []).filter((x) => x && (x.kind === 'plan' || x.kind === 'build')).pop() ?? null;
    if (!gen) { location.hash = `#/p/${encodeURIComponent(id)}`; return; }
    render();
  };
  const save = () => {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(async () => {
      try { await postJSON(`/api/p/${encodeURIComponent(id)}/plan`, { plan: gen.plan }); dirty = false; } catch (e) { toast((e as Error).message, 'err'); }
    }, 500);
  };

  const render = () => {
    page.innerHTML = '';
    const busy = gen.status === 'planning' || gen.status === 'building' || job?.status === 'running';
    page.append(h('header', { class: 'home-top' },
      h('a', { class: 'icon-btn', href: '#/', title: 'All videos' }, icon('back')),
      h('div', { class: 'plan-title' }, h('b', null, gen.plan?.title ?? project.meta.title), h('span', { class: 'muted small' }, `“${gen.idea}”`)),
      h('div', { class: 'grow' }),
      gen.status === 'built' ? h('a', { class: 'btn', href: `#/p/${encodeURIComponent(id)}` }, 'Open the video') : null,
      h('select', { class: 'mini', title: 'Who rewrites the plan', disabled: busy, onchange: (e: Event) => { brain = (e.target as HTMLSelectElement).value; } },
        [['claude', 'Claude'], ['local', 'Built-in AI'], ['noai', 'No AI']].map(([v, l]) => h('option', { value: v, selected: v === brain }, l))),
      h('select', { class: 'mini', title: 'Which Claude model rewrites it', disabled: busy, onchange: (e: Event) => { model = (e.target as HTMLSelectElement).value; } },
        [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']].map(([v, l]) => h('option', { value: v, selected: v === model }, l))),
      h('button', { class: 'ghost', disabled: busy, onclick: () => void rewrite() }, icon('sparkle'), 'Rewrite plan'),
      h('button', { class: 'primary', disabled: busy || !gen.plan, onclick: () => void build() }, icon('film'), gen.status === 'built' ? 'Rebuild video' : 'Build video')));
    const main = h('main', { class: 'plan-main' });
    page.appendChild(main);
    if (busy) {
      const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
      main.appendChild(h('div', { class: 'gen-progress' },
        h('div', { class: 'spinner big' }),
        h('h2', null, gen.status === 'building' || job?.kind === 'build' ? 'Building your video' : 'Writing the plan'),
        h('p', { class: 'muted' }, job?.message ?? 'Starting…'),
        h('div', { class: 'progress' }, h('div', { class: 'bar', style: `width:${Math.max(3, pct)}%` })),
        h('p', { class: 'hint' }, gen.status === 'building' || job?.kind === 'build' ? 'Everything runs on your computer. You can leave this page; the video keeps building and appears on the home page.' : 'You will be able to change any of it before anything is built.')));
      return;
    }
    if (gen.status === 'error' && !gen.plan) {
      main.appendChild(h('div', { class: 'gen-progress' }, h('h2', null, 'That did not work'), h('p', null, gen.error ?? 'Unknown error'), h('button', { class: 'primary', onclick: () => void rewrite() }, 'Try again')));
      return;
    }
    if (gen.status === 'error' && gen.error) main.appendChild(h('div', { class: 'blocked' }, h('b', null, 'The last build failed: '), gen.error));
    const plan = gen.plan!;
    main.append(h('div', { class: 'plan-intro' },
      h('div', null, h('h2', null, `${plan.scenes.length} scenes`), h('p', { class: 'muted' }, plan.summary ?? '')),
      h('p', { class: 'hint' }, 'Read it like a storyboard. Edit the narration, the on-screen caption, the layout and what appears. Then press Build video. Things the built-in library can draw show a preview; others are fetched from open-source illustration sets or drawn by the tool.')));
    const list = h('div', { class: 'plan-scenes' });
    plan.scenes.forEach((s, i) => list.appendChild(sceneCard(s, i)));
    main.appendChild(list);
    main.appendChild(h('button', { class: 'add-anim', onclick: () => { plan.scenes.splice(plan.scenes.length - 1, 0, { narration: 'New scene narration.', caption: 'New scene', layout: 'hero', items: [{ visual: 'idea', label: 'Idea' }], action: 'none' }); save(); render(); } }, icon('plus', 15), 'Add a scene'));
    if (plan.sources?.length) main.appendChild(h('p', { class: 'hint' }, `Sources: ${plan.sources.join(', ')}`));
  };

  const sceneCard = (s: PlanScene, i: number) => {
    const plan = gen.plan!;
    const narr = h('textarea', { rows: 2, value: s.narration });
    narr.addEventListener('input', () => { s.narration = narr.value; save(); words.textContent = `${narr.value.split(/\s+/).filter(Boolean).length} words · ~${Math.round(narr.value.split(/\s+/).filter(Boolean).length / 2.5)} s`; });
    const words = h('span', { class: 'muted tiny' }, `${s.narration.split(/\s+/).length} words · ~${Math.round(s.narration.split(/\s+/).length / 2.5)} s`);
    const cap = h('input', { type: 'text', value: s.caption ?? '', placeholder: 'On-screen headline' });
    cap.addEventListener('input', () => { s.caption = cap.value; save(); });
    const lay = h('select', { class: 'mini' }, LAYOUTS.map((l) => h('option', { value: l, selected: l === s.layout }, LAYOUT_INFO[l].name)));
    lay.title = LAYOUT_INFO[s.layout].use;
    lay.addEventListener('change', () => {
      s.layout = lay.value as LayoutId;
      if (s.layout === 'diagram' && !s.diagram) s.diagram = JSON.parse(DIAGRAM_INFO.chart.example);
      if (s.layout !== 'diagram') delete s.diagram;
      const [mn] = LAYOUT_INFO[s.layout].items; while (s.items.length < mn) s.items.push({ visual: 'idea', label: 'Idea' }); save(); render();
    });
    // Diagram: type + its fields as editable JSON (each type starts from a working example).
    const diag = s.diagram ? (() => {
      const typeSel = h('select', { class: 'mini', title: 'Diagram type' }, DIAGRAMS.map((t) => h('option', { value: t, selected: t === s.diagram!.type }, DIAGRAM_NAMES[t] ?? t)));
      const { type: _t, ...rest } = s.diagram!;
      const ta = h('textarea', { rows: Math.min(8, 2 + JSON.stringify(rest).length / 70), class: 'mono', value: JSON.stringify(rest) });
      const err = h('span', { class: 'muted tiny' }, DIAGRAM_INFO[s.diagram!.type].use);
      typeSel.addEventListener('change', () => { s.diagram = JSON.parse(DIAGRAM_INFO[typeSel.value as keyof typeof DIAGRAM_INFO].example); save(); render(); });
      ta.addEventListener('input', () => {
        try { const v = JSON.parse(ta.value); s.diagram = { ...v, type: s.diagram!.type }; err.textContent = DIAGRAM_INFO[s.diagram!.type].use; err.classList.remove('bad'); save(); }
        catch { err.textContent = 'Not valid JSON yet: keep editing'; err.classList.add('bad'); }
      });
      return h('div', { class: 'pc-diagram' }, h('div', { class: 'row2' }, h('span', { class: 'muted small' }, 'Diagram'), typeSel, err), ta);
    })() : null;
    const items = h('div', { class: 'items' });
    s.items.forEach((it, k) => {
      const c = cpuCanvas(72, 72);
      void previewGraphic(c, it.visual);
      const vis = h('input', { type: 'text', value: it.visual, title: 'What to draw (a concrete thing)' });
      vis.addEventListener('change', () => { it.visual = vis.value; save(); void previewGraphic(c, it.visual); });
      const lab = h('input', { type: 'text', value: it.label ?? '', placeholder: 'label', title: 'On-screen label' });
      lab.addEventListener('input', () => { it.label = lab.value; save(); });
      items.appendChild(h('div', { class: 'item' }, c, h('div', { class: 'item-f' }, vis, lab),
        s.items.length > LAYOUT_INFO[s.layout].items[0] ? h('button', { class: 'icon-btn danger', title: 'Remove', onclick: () => { s.items.splice(k, 1); save(); render(); } }, icon('close', 13)) : null));
    });
    if (s.items.length < LAYOUT_INFO[s.layout].items[1]) items.appendChild(h('button', { class: 'item add', title: 'Add something to show', onclick: () => { s.items.push({ visual: 'star', label: '' }); save(); render(); } }, icon('plus', 16)));
    const action = s.layout === 'interaction' ? h('select', { class: 'mini', title: 'What thing 1 does to thing 2' }, ['attack', 'enter', 'bind', 'destroy', 'protect', 'produce', 'recognize', 'transform', 'none'].map((a) => h('option', { value: a, selected: a === s.action }, a))) : null;
    action?.addEventListener('change', () => { s.action = (action as HTMLSelectElement).value as PlanScene['action']; save(); });
    const num = s.layout === 'stat' ? h('input', { type: 'text', class: 'mini-input', value: s.number ?? '', placeholder: 'e.g. 37 trillion' }) : null;
    num?.addEventListener('input', () => { s.number = (num as HTMLInputElement).value; save(); });
    return h('div', { class: 'plan-card' },
      h('div', { class: 'pc-num' }, String(i + 1)),
      h('div', { class: 'pc-body' },
        h('div', { class: 'pc-top' }, lay, action, num, cap,
          h('div', { class: 'pc-actions' },
            h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0, onclick: () => { [plan.scenes[i - 1], plan.scenes[i]] = [plan.scenes[i], plan.scenes[i - 1]]; save(); render(); } }, icon('up', 14)),
            h('button', { class: 'icon-btn', title: 'Move down', disabled: i === plan.scenes.length - 1, onclick: () => { [plan.scenes[i + 1], plan.scenes[i]] = [plan.scenes[i], plan.scenes[i + 1]]; save(); render(); } }, icon('down', 14)),
            h('button', { class: 'icon-btn danger', title: 'Delete scene', disabled: plan.scenes.length <= 2, onclick: () => { plan.scenes.splice(i, 1); save(); render(); } }, icon('trash', 14)))),
        h('label', { class: 'pc-narr' }, h('span', null, 'Narration ', words), narr),
        diag,
        h('div', { class: 'pc-items' }, h('span', { class: 'muted small' }, 'Shows'), items)));
  };

  const rewrite = async () => {
    if (gen.plan && !(await confirmBox('Rewrite the plan?', 'This replaces the current plan (including your edits) with a fresh one from the same idea.', 'Rewrite'))) return;
    try { await postJSON(`/api/p/${encodeURIComponent(id)}/replan`, { brain, model }); } catch (e) { toast((e as Error).message, 'err'); return; }
    gen.status = 'planning'; job = { status: 'running', message: 'Writing the plan…', done: 0, total: 0, kind: 'plan' };
    render();
  };
  const build = async () => {
    if (dirty) { clearTimeout(saveTimer); await postJSON(`/api/p/${encodeURIComponent(id)}/plan`, { plan: gen.plan }); dirty = false; }
    if (gen.status === 'built' && !(await confirmBox('Rebuild the video?', 'This rebuilds every scene from the plan. Edits you made in the editor since the last build will be replaced (Ctrl+Z in the editor can bring them back).', 'Rebuild'))) return;
    await postJSON(`/api/p/${encodeURIComponent(id)}/build`, {});
    gen.status = 'building'; job = { status: 'running', message: 'Building the video…', done: 0, total: 0, kind: 'build' };
    render();
  };

  events = new EventSource(`/api/p/${encodeURIComponent(id)}/events`);
  events.addEventListener('job', (e) => {
    const j = JSON.parse((e as MessageEvent).data);
    if (j.project !== id) return;
    job = j;
    if (j.status === 'running') {
      const bar = page.querySelector<HTMLElement>('.gen-progress .bar');
      const msg = page.querySelector<HTMLElement>('.gen-progress p.muted');
      if (bar && msg) { bar.style.width = `${Math.max(3, j.total ? (j.done / j.total) * 100 : 3)}%`; msg.textContent = j.message; return; }
      render();
      return;
    }
    if (j.kind === 'build' && j.status === 'done') { toast(j.message, 'ok', 5000); location.hash = `#/p/${encodeURIComponent(id)}`; return; }
    if (j.status === 'error') toast(j.message, 'err', 7000);
    void load();
  });
  events.addEventListener('changed', () => { if (!dirty && job?.status !== 'running') void load(); });
  await load();
}

// Graphic previews: the server resolves (library / online / generated), we draw with the real engine.
const previewCache = new Map<string, unknown>();
async function previewGraphic(c: HTMLCanvasElement, visual: string) {
  try {
    let layer = previewCache.get(visual);
    if (!layer) { layer = (await getJSON<{ layer: unknown }>(`/api/graphic?q=${encodeURIComponent(visual)}`)).layer; previewCache.set(visual, layer); }
    const l = JSON.parse(JSON.stringify(layer));
    l.anchor = 'center';
    l.props = { ...(l.props ?? {}), x: 0, y: 0, scale: 0.8 };
    const p = {
      schemaVersion: '0.1.0', id: 'pv', meta: { title: 'pv', rev: 1 }, timebase: { fps: 30 }, formats: [{ id: 'main', w: 200, h: 200 }],
      pipeline: { mode: 'autopilot', order: [], stages: {} }, tokens: paletteTokens('vivid'),
      scenes: [{ id: 's', durationFrames: 2, background: '#16235a', layers: [l], motions: [] }],
    } as unknown as Project;
    drawAt(c, prepare(p, { measurer }), 0, { style: false });
  } catch { /* leave blank */ }
}
