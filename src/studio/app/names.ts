// Plain-language names for everything the engine calls by id. The engine ids
// stay visible on hover (title attributes) so Claude-speak and UI-speak meet.
import type { Tokens } from '../../core/tokens.js';

export type Category = 'entrance' | 'emphasis' | 'exit' | 'move' | 'camera' | 'text' | 'character' | 'other';

export const CATEGORY: Record<Category, { label: string; hint: string; color: string }> = {
  entrance: { label: 'Entrance', hint: 'How it appears', color: '#3ccf8e' },
  text: { label: 'Text reveals', hint: 'Line, word and letter reveals for text', color: '#56c7d8' },
  emphasis: { label: 'Emphasis', hint: 'A quick accent while it is on screen', color: '#f2b33d' },
  move: { label: 'Move & morph', hint: 'Go somewhere or turn into something else', color: '#6aa6ff' },
  exit: { label: 'Exit', hint: 'How it leaves', color: '#ff6b7f' },
  camera: { label: 'Camera', hint: 'Moves the whole scene', color: '#b38cff' },
  character: { label: 'Acting', hint: 'Gestures and reactions for characters', color: '#ff8fb1' },
  other: { label: 'Other', hint: '', color: '#9a97a4' },
};

export interface PresetName { name: string; cat: Category; blurb: string }
export const PRESET_NAMES: Record<string, PresetName> = {
  'char.wave': { name: 'Wave', cat: 'character', blurb: 'Waves hello or goodbye.' },
  'char.point': { name: 'Point', cat: 'character', blurb: 'Points at something beside it (choose the side).' },
  'char.present': { name: 'Here it is', cat: 'character', blurb: 'Opens both palms toward the content.' },
  'char.explain': { name: 'Explain', cat: 'character', blurb: 'Small hand beats while talking.' },
  'char.think': { name: 'Think', cat: 'character', blurb: 'Hand to chin, eyes up.' },
  'char.shrug': { name: 'Shrug', cat: 'character', blurb: '"Who knows?"' },
  'char.celebrate': { name: 'Celebrate', cat: 'character', blurb: 'Arms up and a happy hop.' },
  'char.jump': { name: 'Jump', cat: 'character', blurb: 'Squash, jump, land.' },
  'char.nod': { name: 'Nod', cat: 'character', blurb: 'Yes.' },
  'char.shake': { name: 'Shake head', cat: 'character', blurb: 'No.' },
  'char.surprise': { name: 'Startle', cat: 'character', blurb: 'A surprised jump back with hands up.' },
  'char.thumbsUp': { name: 'Thumbs up', cat: 'character', blurb: 'Approves.' },
  'char.clap': { name: 'Clap', cat: 'character', blurb: 'Claps a few times.' },
  'char.facepalm': { name: 'Facepalm', cat: 'character', blurb: '"Oh no."' },
  'char.bounce': { name: 'Bounce', cat: 'character', blurb: 'Bounces with energy for a while.' },
  'char.walkIn': { name: 'Walk in', cat: 'character', blurb: 'Walks in from off screen.' },
  'char.walkOut': { name: 'Walk out', cat: 'character', blurb: 'Walks off screen.' },
  'char.popIn': { name: 'Pop on', cat: 'character', blurb: 'Springs into the frame.' },
  'char.say': { name: 'Change expression', cat: 'character', blurb: 'Switches the face at this moment (a blink hides the swap).' },
  'enter.scaleSettle': { name: 'Grow & settle', cat: 'entrance', blurb: 'Grows from a little smaller and settles softly. Great for logos and hero shapes.' },
  'enter.land': { name: 'Land', cat: 'entrance', blurb: 'Arrives from slightly larger and settles onto its spot, like a pro motion designer would.' },
  'enter.blurSlide': { name: 'Rise into focus', cat: 'text', blurb: 'Words rise out of a soft blur one after another. The calm, professional default for titles.' },
  'enter.popIn': { name: 'Pop in', cat: 'entrance', blurb: 'Springs up from nothing with a lively overshoot. Icons, badges, stickers.' },
  'enter.drop': { name: 'Drop & bounce', cat: 'entrance', blurb: 'Falls in from above and lands with a bounce.' },
  'enter.snap': { name: 'Snap in', cat: 'entrance', blurb: 'A sudden fast arrival with squash and stretch. Punchy.' },
  'enter.slide': { name: 'Slide in', cat: 'entrance', blurb: 'Glides in from one side and slows to a stop.' },
  'enter.glowIn': { name: 'Glow in', cat: 'entrance', blurb: 'Its glow blooms up (needs a glow in Look).' },
  'enter.maskUp': { name: 'Rise from mask', cat: 'text', blurb: 'Each line rises from behind an invisible edge. The classy title reveal.' },
  'enter.perWord': { name: 'Word by word', cat: 'text', blurb: 'Words arrive one after another with a small rise.' },
  'enter.perLetter': { name: 'Letter by letter', cat: 'text', blurb: 'Letters arrive one by one. Best for short words.' },
  'enter.trackIn': { name: 'Letters close in', cat: 'text', blurb: 'Starts widely spaced and tightens into place while fading in.' },
  'text.speak': { name: 'Sync to voice', cat: 'text', blurb: 'Each word appears exactly when it is spoken (needs a voiceover).' },
  'accent.pop': { name: 'Pop', cat: 'emphasis', blurb: 'A springy size kick that rings and settles.' },
  'accent.wiggle': { name: 'Wiggle', cat: 'emphasis', blurb: 'A quick rotational nudge, like a notification.' },
  'move.to': { name: 'Move to', cat: 'move', blurb: 'Smoothly moves to a new position, size, angle or opacity.' },
  'move.spring': { name: 'Spring to', cat: 'move', blurb: 'Moves to new values on a spring, with natural timing.' },
  'morph.to': { name: 'Morph', cat: 'move', blurb: 'Turns into another shape, or text into new text (shared letters glide).' },
  'exit.default': { name: 'Shrink & fade out', cat: 'exit', blurb: 'Leaves faster than it arrived, shrinking slightly.' },
  'exit.text': { name: 'Words out', cat: 'exit', blurb: 'Text leaves word by word.' },
  'ambient.push': { name: 'Slow push-in', cat: 'camera', blurb: 'A slow, constant zoom that keeps a still moment alive.' },
  'ambient.float': { name: 'Gentle float', cat: 'emphasis', blurb: 'A soft idle bob and sway that keeps an illustration alive.' },
  'move.camera': { name: 'Camera move', cat: 'camera', blurb: 'Pans, zooms or rotates the camera with a smooth ease.' },
  'hold.endCard': { name: 'End-card hold', cat: 'other', blurb: 'Marks the final hold (no motion).' },
};
export const presetName = (id: string) => PRESET_NAMES[id]?.name ?? id;

export const TRANSITION_NAMES: Record<string, { name: string; blurb: string }> = {
  cut: { name: 'Cut', blurb: 'Straight cut.' },
  'cut.crossfade': { name: 'Crossfade', blurb: 'A short dissolve.' },
  'cut.dip': { name: 'Dip to black', blurb: 'Briefly darkens through the cut.' },
  'cut.whip': { name: 'Whip pan', blurb: 'A fast blurred swipe.' },
  'cut.flood': { name: 'Colour wipe', blurb: 'A colour sweeps across, then reveals the next scene.' },
  'cut.blurSwap': { name: 'Blur swap', blurb: 'One scene blurs away as the next sharpens.' },
  'cut.zoomThrough': { name: 'Zoom through', blurb: 'Punches through into the next scene.' },
};

export const PARAM_LABELS: Record<string, string> = {
  dur: 'Length', fade: 'Fade length', from: 'From', distance: 'Distance', ease: 'Speed curve', stagger: 'Gap between', dy: 'Rise (px)',
  fromWord: 'From word #', lead: 'Lead-in', fromEm: 'Start spacing', fromBlur: 'Start blur', to: 'Turn into', mode: 'Mode', toScale: 'Size at peak',
  unit: 'Split by', peak: 'Strength', degrees: 'Angle', stretch: 'Squash & stretch', settle: 'Settle feel', x: 'Move X', y: 'Move Y', scale: 'Size',
  zoom: 'Zoom', zoomTo: 'Push amount', dx: 'Drift X', spring: 'Bounce feel', fromScale: 'Start size', rotation: 'Angle', opacity: 'Opacity',
  direction: 'Direction', color: 'Colour', words: 'Words',
};
export const PARAM_HELP: Record<string, string> = {
  dur: 'How long the move takes.', stagger: 'Delay between each word or letter.', spring: 'How springy the motion feels.',
  ease: 'How speed changes over the move.', zoomTo: 'Zoom at the end of the scene (1.05 = 5% closer).', fromScale: 'Size it starts from (1 = full size).',
  stretch: 'How much it squashes and stretches on impact.', peak: 'How big the kick is.', distance: 'How far it travels, in pixels.',
};

export const EASE_NAMES: Record<string, string> = {
  'motion.ease.enter': 'Fast start, soft landing', 'motion.ease.enterSoft': 'Gentle landing', 'motion.ease.exit': 'Speeds away',
  'motion.ease.exitEmphasized': 'Quick exit', 'motion.ease.move': 'Smooth in & out', 'motion.ease.expressive': 'Expressive',
  'motion.ease.pop': 'Overshoot', 'motion.ease.fade': 'Even (linear)', linear: 'Even (linear)', easeOutBack: 'Overshoot (classic)', easeInOutExpo: 'Dramatic in & out',
};
export const SPRING_NAMES: Record<string, string> = {
  'motion.spring.smooth': 'Smooth (no bounce)', 'motion.spring.snappy': 'Snappy', 'motion.spring.premium': 'Premium (light bounce)',
  'motion.spring.heavy': 'Heavy (slow, weighty)', 'motion.spring.playful': 'Playful (bouncy)', 'motion.spring.pop': 'Ringing',
};
export const DURATION_NAMES: Record<string, string> = {
  'motion.duration.fastMove': 'Quick', 'motion.duration.entryMax': 'Long', 'motion.duration.textIn': 'Normal', 'motion.duration.heroReveal': 'Slow',
  'motion.duration.fade': 'Fade', 'motion.stagger.letter': 'Letter gap', 'motion.stagger.word': 'Word gap', 'motion.stagger.line': 'Line gap', 'pace.endCard': 'End-card',
};

const tokenKey = (v: unknown) => (typeof v === 'string' && /^\{.+\}$/.test(v) ? v.slice(1, -1) : null);

/** "Fast start, soft landing" for '{motion.ease.enter}', "Quick · 0.4 s" for duration tokens, etc. */
export function friendlyValue(v: unknown, tokens: Tokens, fps: number): string {
  const k = tokenKey(v);
  if (k) {
    const val = tokens.resolve(v as string) as unknown;
    if (EASE_NAMES[k]) return EASE_NAMES[k];
    if (SPRING_NAMES[k]) return SPRING_NAMES[k];
    const d = durationSeconds(val, fps);
    if (d !== null) return `${DURATION_NAMES[k] ?? k.split('.').pop()} · ${d.toFixed(2).replace(/0$/, '')} s`;
    if (k.startsWith('color.')) return `${k.slice(6)} colour`;
    return k.split('.').pop()!;
  }
  if (typeof v === 'string' && EASE_NAMES[v]) return EASE_NAMES[v];
  return String(v);
}

/** Seconds for a duration value (frames number, "400ms", "1.2s", {value,unit}); null if not a duration. */
export function durationSeconds(v: unknown, fps: number): number | null {
  if (typeof v === 'number') return v / fps;
  if (typeof v === 'string') {
    const m = /^(-?[\d.]+)\s*(ms|s|f)?$/.exec(v.trim());
    if (!m) return null;
    const n = Number(m[1]);
    return m[2] === 'ms' ? n / 1000 : m[2] === 's' ? n : n / fps;
  }
  if (v && typeof v === 'object' && 'value' in v) {
    const o = v as { value: number; unit?: string };
    return o.unit === 'ms' ? o.value / 1000 : o.unit === 's' ? o.value : o.value / fps;
  }
  return null;
}

export const STAGE_INFO: Record<string, { name: string; what: string }> = {
  brief: { name: 'Brief', what: 'What the video is about: the one idea, audience, length and tone.' },
  story: { name: 'Story', what: 'The beats: what happens in what order (and the narration lines).' },
  look: { name: 'Look', what: 'Colours, fonts and a few sample frames that set the visual style.' },
  storyboard: { name: 'Storyboard', what: 'Key still frames for every beat, before anything moves.' },
  animatic: { name: 'Timing', what: 'How long each scene lasts (locked to the voiceover or music).' },
  build: { name: 'Animation', what: 'All the motion, transitions and polish.' },
  review: { name: 'Review', what: 'Final checks before rendering.' },
  export: { name: 'Final video', what: 'The finished render.' },
};
export const STATUS_INFO: Record<string, { label: string; tone: string }> = {
  not_started: { label: 'Not started', tone: 'muted' },
  in_progress: { label: 'Claude is working on it', tone: 'info' },
  in_review: { label: 'Waiting for your OK', tone: 'warn' },
  approved: { label: 'Approved · locked', tone: 'ok' },
  changes_requested: { label: 'You asked for changes', tone: 'err' },
};

export const PROP_LABELS: Record<string, string> = {
  text: 'Text', size: 'Size', weight: 'Weight', color: 'Colour', font: 'Font', letterSpacing: 'Letter spacing', lineHeight: 'Line height', maxWidth: 'Wrap width',
  align: 'Align', italic: 'Italic', x: 'X', y: 'Y', scale: 'Scale', rotation: 'Rotation', opacity: 'Opacity', w: 'Width', h: 'Height', radius: 'Corner radius',
  fill: 'Fill', stroke: 'Outline', strokeWidth: 'Outline width', d: 'Shape path', blur: 'Blur',
};
export const WEIGHT_NAMES: Record<number, string> = { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 650: 'Semibold+', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

export const KIT_NAMES: Record<string, string> = { none: 'Original', flat: 'Original + finish', pixel: '16-bit pixel', riso: 'Risograph print', ascii: 'ASCII terminal', blueprint: 'Blueprint', ink: 'Ink silhouette' };

export const layerKindName = (type: string, role?: string) => role === 'caption' ? 'Caption' : role === 'illustration' ? 'Illustration' : ({ text: 'Text', rect: 'Rectangle', ellipse: 'Circle', path: 'Shape', image: 'Image', group: 'Group', character: 'Character', web: 'Web page' } as Record<string, string>)[type] ?? type;
