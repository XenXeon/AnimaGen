// The shot catalogue: every composition a scene can use, with what it is for. Browser-safe
// metadata only (the plan schema, the writer prompt and Studio read it); shots.ts draws them.
//
// A scene's `layout` is its intent (list, compare, stat…); its `shot` is the composition that
// shows it. A shot can be a sequence of beats: "statement.flash > list.cards" cuts from kinetic
// type to cards part-way through the scene, so one scene can use two layouts without overlap.

import type { LayoutId } from './plan.js';

/** Where the weight of the frame sits: the director avoids the same shape twice in a row. */
export type ShotShape = 'center' | 'left' | 'right' | 'row' | 'column' | 'grid' | 'split' | 'type' | 'ring' | 'diagonal';

export interface ShotInfo {
  id: string;
  family: LayoutId[];
  name: string;
  use: string;
  items: [number, number];
  shape: ShotShape;
  needsNumber?: boolean;
  /** Works in vertical (9:16) frames. */
  portrait?: boolean;
  /** The original layouts: still chosen, just less often than the newer shots. */
  classic?: boolean;
}

const S = (id: string, family: LayoutId[], name: string, use: string, items: [number, number], shape: ShotShape, o: Partial<ShotInfo> = {}): ShotInfo => ({ id, family, name, use, items, shape, portrait: true, ...o });

export const SHOTS: ShotInfo[] = [
  // ── the original layouts ──
  S('title.center', ['title'], 'Title', 'one hero visual with the title under it', [1, 1], 'center', { classic: true }),
  S('hero.spotlight', ['hero'], 'Spotlight', 'one thing in the middle on a soft plate, small related things around it', [1, 3], 'center', { classic: true }),
  S('steps.arrows', ['steps'], 'Steps with arrows', 'a process left to right with arrows', [2, 4], 'row', { classic: true }),
  S('compare.side', ['compare'], 'Side by side', 'two things side by side', [2, 2], 'split', { classic: true }),
  S('interaction.act', ['interaction'], 'Interaction', 'thing 1 does something to thing 2', [2, 2], 'split', { classic: true }),
  S('multiply.spread', ['multiply'], 'Multiply', 'one thing becomes many', [1, 1], 'grid', { classic: true }),
  S('stat.spike', ['stat'], 'Number spike', 'the number crashes in and counts up', [0, 1], 'center', { classic: true, needsNumber: true }),
  S('statement.stack', ['statement', 'title'], 'Word stack', 'words land one by one, payoff last', [0, 0], 'type', { classic: true }),
  S('list.column', ['list'], 'Column', 'icons in a column with labels', [2, 4], 'column', { classic: true }),
  S('cycle.loop', ['cycle'], 'Cycle', 'a loop of stages with arrows', [3, 4], 'ring', { classic: true }),
  S('zoom.inside', ['zoom'], 'Zoom inside', 'zoom into thing 1 to reveal thing 2', [2, 2], 'center', { classic: true }),
  S('ending.center', ['ending'], 'End card', 'closing takeaway with one visual', [1, 1], 'center', { classic: true }),

  // ── hero / title ──
  S('hero.poster', ['hero', 'title', 'ending'], 'Poster', 'giant headline type on one side, the object overlapping it on the other: bold openings and key ideas', [1, 2], 'left'),
  S('hero.split', ['hero', 'title'], 'Colour split', 'a colour panel slides in with the object on it; big text on the other half', [1, 1], 'split'),
  S('hero.frame', ['hero', 'title', 'ending'], 'Framed card', 'the object in a tilted card like a photo, extra items fanned behind', [1, 3], 'center'),
  S('hero.ring', ['hero'], 'Orbit ring', 'the object circled by a drawn ring with orbiting dots, a leader line to its label', [1, 1], 'ring'),
  S('hero.iris', ['hero', 'title'], 'Iris reveal', 'a circle opens on a colour field to reveal the object', [1, 1], 'center'),
  S('hero.callouts', ['hero'], 'Callouts', 'the object with labelled lines pointing at it (and up to two small related things)', [1, 3], 'left'),
  // ── list ──
  S('list.cards', ['list', 'steps'], 'Cards', 'a row of cards, each with an icon and a label', [2, 4], 'row'),
  S('list.bento', ['list'], 'Bento grid', 'tiles of different sizes, the first one biggest', [2, 4], 'grid'),
  S('list.numbered', ['list', 'steps'], 'Big numbers', 'rows with giant numerals; each new row takes focus', [2, 4], 'column'),
  S('list.stack', ['list', 'steps'], 'Card deck', 'cards land on a pile one at a time, the last on top', [2, 4], 'center'),
  S('list.spotlight', ['list'], 'One at a time', 'each item takes the centre in turn; small thumbnails track progress', [2, 4], 'center'),
  S('list.radial', ['list', 'cycle'], 'Hub and spokes', 'items around a central idea, joined by spokes', [3, 4], 'ring'),
  S('list.checklist', ['list'], 'Checklist', 'rows that tick off as they are said', [2, 4], 'column'),
  // ── steps ──
  S('steps.path', ['steps', 'cycle'], 'Winding path', 'a dashed path winds through the steps, reaching each as it is said', [2, 4], 'diagonal'),
  S('steps.stairs', ['steps'], 'Staircase', 'each step a stair higher, climbing to the result', [2, 4], 'diagonal', { portrait: false }),
  S('steps.timeline', ['steps'], 'Timeline', 'a line with nodes, labels above and below, progress running along it', [2, 4], 'row'),
  // ── compare ──
  S('compare.split', ['compare', 'interaction'], 'Split screen', 'two colour halves with a dividing line and a VS stamp', [2, 2], 'split'),
  S('compare.wipe', ['compare', 'zoom'], 'Before / after wipe', 'the first thing, then a wipe sweeps across to reveal the second', [2, 2], 'center'),
  S('compare.scale', ['compare'], 'Balance', 'a balance beam tips toward the heavier side', [2, 2], 'center', { portrait: false }),
  S('compare.versus', ['compare', 'interaction'], 'Versus slam', 'both slam in from the sides, VS crashes in the middle', [2, 2], 'split'),
  // ── stat ──
  S('stat.dots', ['stat'], 'Dot grid', 'a 10×10 grid that fills to the percentage (or fills up as the number counts)', [0, 1], 'grid', { needsNumber: true }),
  S('stat.bar', ['stat'], 'Number and bar', 'the number with a long bar filling beside it', [0, 1], 'row', { needsNumber: true }),
  S('stat.ring', ['stat'], 'Progress ring', 'a ring draws to the percentage around the counting number', [0, 1], 'ring', { needsNumber: true }),
  S('stat.poster', ['stat'], 'Number poster', 'the number as huge as the frame allows, a small label above', [0, 1], 'type', { needsNumber: true }),
  // ── statement ──
  S('statement.flash', ['statement', 'title'], 'Word flash', 'one word at a time in the centre, each replacing the last: fast hooks', [0, 0], 'type'),
  S('statement.marker', ['statement', 'title', 'ending'], 'Highlighter', 'the sentence set in lines, a marker sweeps behind the payoff word', [0, 0], 'left'),
  S('statement.split', ['statement', 'ending'], 'Setup and payoff', 'the setup small top-left, the payoff huge bottom-right', [0, 0], 'diagonal'),
  // ── ending ──
  S('ending.frame', ['ending'], 'Framed takeaway', 'the takeaway in a drawn frame with the visual above', [1, 1], 'center'),
];

export const SHOT_IDS = SHOTS.map((s) => s.id);
export const shotInfo = (id: string) => SHOTS.find((s) => s.id === id);

/** Splits "a > b" into valid shot ids (unknown ids dropped). */
export function parseShot(v: unknown): string[] {
  if (typeof v !== 'string') return [];
  return v.split('>').map((x) => x.trim()).filter((x) => !!shotInfo(x)).slice(0, 2);
}
