// AnimaGen project file, schema v0.1.
// The JSON project file is the single source of truth. Both the review GUI and
// Claude Code (through the CLI) edit it. All times are integer frames.

export type Id = string;
/** A token alias like "{motion.ease.enter}" or a literal value. */
export type TokenRef = string;

export type EaseSpec =
  | TokenRef // "{motion.ease.enter}" or a named ease: "linear", "easeOutExpo", "hold"...
  | [number, number, number, number] // cubic-bezier
  | { spring: SpringSpec }
  /** A springy kick: value = lerp(a, b) + amp × damped ring (0 at both ends). */
  | { impulse: SpringSpec & { amp: number } };

export interface SpringSpec { ratio: number; stiffness: number }

/** One sound on the timeline: a file placed at a frame, trimmed, faded, on a lane. */
export interface AudioClip {
  id: Id; path: string; gainDb?: number; startFrame?: number;
  /** Row: "voice", "music", "sfx" or a custom lane id. Default: voice for "vo", music otherwise. */
  lane?: string; name?: string;
  /** Seconds into the file where playback starts. */
  trimStart?: number;
  /** Frames it plays for (default: to the end of the file, or forever when looping is off). */
  durationFrames?: number;
  fadeIn?: number; fadeOut?: number; loop?: boolean;
  /** Dips under the voice while words are spoken. */
  duck?: boolean; muted?: boolean;
  source?: { library?: string; id?: string; license?: string; credit?: string; url?: string };
}
export interface CharacterSpec {
  /** procedural = drawn from these parameters; peeps = Open Peeps bust (CC0) per expression; image = the user's own picture. */
  kind: 'procedural' | 'peeps' | 'image';
  name?: string;
  body?: string; species?: string; eyes?: string; hair?: string; accessories?: string[];
  arms?: boolean; legs?: boolean; outline?: number; headSize?: number;
  /** vector (default) or pixel (drawn small and scaled up crisp). */
  render?: 'vector' | 'pixel'; pixelRows?: number;
  colors?: { body?: string; belly?: string; outline?: string; cheek?: string; accent?: string; hair?: string; shoes?: string; visor?: string; iris?: string; skin?: string };
  /** peeps: asset id per Open Peeps face name. */
  faces?: Record<string, string>;
  peeps?: { head?: string; skin?: string; clothing?: string; accessories?: string; facialHair?: string; seed?: string };
  /** image: the picture's asset id, its width/height, the neck line (fraction from the top) and an optional drawn face. */
  image?: string; aspect?: number; neck?: number;
  face?: { x: number; y: number; w: number; cover?: string };
  /** Where it came from (credit and licence). */
  source?: { from: string; license?: string; credit?: string; url?: string };
}
export interface AudioLane { id: string; name?: string; muted?: boolean; solo?: boolean; gainDb?: number }

export interface Keyframe {
  /** Frame relative to the scene start. */
  f: number;
  v: number | string;
  /** Ease of the segment that starts at this key. Default "{motion.ease.enter}". */
  ease?: EaseSpec;
}

export type CueRef = number | { cue: string; offset?: number };

export interface MotionInstance {
  id: Id;
  /** Preset id, e.g. "enter.scaleSettle". */
  preset: string;
  /** Layer id, or "camera". */
  target: Id;
  /** Start frame (scene-relative) or a cue: storyboard keyframe id, marker id, or "beat:N". */
  at: CueRef;
  params?: Record<string, unknown>;
  /** Optional role tag consumed by lint ("hero", "ambient", ...). */
  role?: string;
}

export type LayerType = 'rect' | 'ellipse' | 'path' | 'text' | 'image' | 'group' | 'character' | 'web';

/** A web page shown as a layer (any HTML/CSS/JS), baked frame-exact by a headless browser. */
export interface WebSpec {
  /** Project-relative page, e.g. "web/chart/index.html". */
  src?: string;
  /** A HyperFrames registry block or component name (copied into web/<name>/ by `web add`). */
  block?: string;
  /** Page variables (registry variables or page params). */
  vars?: Record<string, string | number | boolean>;
  /** CSS pixels the page lays out in; default: the box's aspect, long side max(1280, box). */
  viewport?: [number, number];
  /** Seconds into the page at the scene's first frame. */
  offset?: number;
  /** Page seconds per video second. */
  rate?: number;
  /** Where the page came from (registry items), for the credits. */
  source?: { library: string; id: string; license?: string; author?: string; credit: string; url?: string };
  /** Capture with alpha (default true). */
  transparent?: boolean;
  /** How the page fills the layer box when shapes differ (default contain). */
  fit?: 'contain' | 'cover' | 'stretch';
}

export interface Effects {
  glow?: { color: string; blur: number; opacity?: number; passes?: number };
  shadow?: { color: string; blur: number; x?: number; y?: number };
  blur?: number;
  blend?: GlobalCompositeOperation;
}

export interface Layer {
  id: Id;
  type: LayerType;
  name?: string;
  /** Optional 6x6 grid anchor ("A1".."F6") or "center"; x/y are offsets from it. */
  anchor?: string;
  /** Base (un-animated) property values. */
  props: Record<string, number | string | boolean>;
  effects?: Effects;
  /** group only */
  children?: Layer[];
  /** group only: use the first child as a clip mask */
  clip?: boolean;
  /** image only: asset id */
  asset?: Id;
  /** web only: the page and how it plays */
  web?: WebSpec;
  /** Lint hints: "hero", "ambient", "text-body", ... */
  role?: string;
  hidden?: boolean;
}

export interface StoryboardKeyframe {
  id: Id;
  frame: number;
  title: string;
  /** What the viewer must read/understand at this moment. */
  reads?: string;
  sound?: string;
  layout?: { elId: Id; anchor?: string; box?: [number, number, number, number] }[];
  status?: 'draft' | 'approved' | 'rejected';
}

export interface Transition { preset: string; params?: Record<string, unknown> }

export interface Comment {
  id: Id;
  author: string;
  frame?: number;
  box?: [number, number, number, number];
  text: string;
  status: 'open' | 'resolved';
  at?: string;
  resolvedBy?: string;
}

export interface Waiver { rule: string; range?: [number, number]; target?: Id; why: string }

export interface Scene {
  id: Id;
  name?: string;
  beatIds?: Id[];
  durationFrames: number;
  background?: string | { gradient: 'linear' | 'radial'; stops: [number, string][]; angle?: number };
  transitionIn?: Transition;
  storyboard?: { keyframes: StoryboardKeyframe[] };
  layers: Layer[];
  motions?: MotionInstance[];
  /** "layerId.prop" or "camera.prop" -> keyframes (scene-relative frames). */
  tracks?: Record<string, Keyframe[]>;
  camera?: { x?: number; y?: number; zoom?: number; rotation?: number };
  waivers?: Waiver[];
  comments?: Comment[];
  /** Overrides the project style for this scene. */
  style?: StyleRef;
}

/** A style kit applied to finished frames (pixel, riso, ascii, blueprint, ink, flat). */
export interface StyleRef { kit: string; params?: Record<string, unknown> }

export type StageName = 'brief' | 'story' | 'look' | 'storyboard' | 'animatic' | 'build' | 'review' | 'export';
export type StageStatus = 'not_started' | 'in_progress' | 'in_review' | 'changes_requested' | 'approved';

export interface Stage {
  status: StageStatus;
  /** ID-path globs that become read-only once this stage is approved. */
  locks?: string[];
  approvals?: Id[];
  rounds?: { max: number; current: number };
}

export interface Approval {
  id: Id;
  stage: StageName;
  /** ID path of the approved content, e.g. "/brief" or "/scenes/s01/storyboard". */
  target: string;
  by: string; // must be "human:*"
  at: string;
  contentHash: string;
  via: 'review-page' | 'tty';
  note?: string;
}

export interface Brief {
  oneTrueThing?: string;
  audience?: string;
  durationTargetSec?: number;
  wpm?: number;
  voice?: 'none' | 'music-only' | 'tts' | 'user-vo';
  tone?: string[];
  mandatoryCopy?: { id: Id; text: string }[];
  cta?: { text: string; holdSec?: number };
  references?: { id: Id; path: string; note?: string }[];
  assumptions?: string;
  openQuestions?: string[];
}

export interface Beat { id: Id; role?: string; intent: string; vo?: string; estFrames?: number }

export interface Story {
  storylines?: { id: Id; name: string; first2s?: string; beats?: string; look?: string; sound?: string }[];
  chosen?: Id;
  format?: string;
  bpm?: number;
  beats?: Beat[];
}

export interface Format { id: Id; w: number; h: number; safe?: TokenRef }

export interface Word { text: string; f0: number; f1: number; p?: number }

export interface Project {
  schemaVersion: string;
  id: Id;
  meta: { title: string; rev: number; updatedBy?: string; updatedAt?: string };
  timebase: { fps: number };
  formats: Format[];
  pipeline: {
    mode: 'gated' | 'autopilot';
    order: StageName[];
    stages: Partial<Record<StageName, Stage>>;
  };
  brief?: Brief;
  story?: Story;
  lookframes?: { id: Id; sceneId: Id; frame: number; note?: string }[];
  scenes: Scene[];
  assets?: Record<Id, { path: string; sha256?: string; kind?: 'image' | 'audio' | 'font' }>;
  cues?: {
    markers?: { id: Id; frame: number; label?: string }[];
    /** Spoken words with global frame times (from `audio voiceover|align`). Cue as "word:N", "word:N.end" or "word:text". */
    words?: Word[];
    /** Mouth shapes (Rhubarb A-H, X) with global frame times. */
    visemes?: { f0: number; f1: number; v: string }[];
    /** A music track's beat map in global frames (from `audio beats`): cut on these. */
    beats?: { track?: Id; bpm: number; frames: number[]; downbeats: number[]; hits?: number[] };
  };
  /** Rigged presenters by id; a character layer names one in props.character (src/core/character.ts). */
  characters?: Record<string, CharacterSpec>;
  audio?: { tracks: AudioClip[]; lanes?: AudioLane[]; duckDb?: number; target?: { lufs: number; truePeakDb: number } };
  tokens?: Record<string, unknown> & { $extends?: string };
  /** Style kit for the whole video (scenes may override). */
  style?: StyleRef;
  presets?: Record<string, { params?: Record<string, { default?: unknown }> }>;
  review?: { banned?: string[]; styleLifts?: string[] };
  approvals?: Approval[];
  extensions?: Record<string, unknown>;
}
