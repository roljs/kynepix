// The scene plan: a complete, engine-independent description of a video
// (specs/scene-planning). Plain serialisable data; no engine types.
import type { MusicFade } from '../music/fade';
import type { CloudLayout, CreatureKind, MotionKind, QualityTierName, ShapeKind, SwapStyle } from '../template/schema';

export type Vec3 = [number, number, number];

/** What the planner needs to know about each photo. Never pixel data. */
export interface PhotoInfo {
  id: string;
  /** Width and height after applying EXIF orientation. */
  width: number;
  height: number;
  /** Capture time in milliseconds since the epoch, if known (used by date ordering). */
  takenAt?: number;
  /** When the file was last changed, in milliseconds since the epoch. Used when there is no capture time. */
  modifiedAt?: number;
}

/** The order photos are visited in. */
export type PhotoOrder = 'shuffle' | 'date-taken' | 'date-modified' | 'sequence';

/** Music analysis results the planner uses (specs/music-sync). */
export interface MusicTiming {
  /** Track duration in seconds. */
  duration: number;
  /** Beat times in seconds, ascending. Empty when no reliable beat was found. */
  beats: number[];
  /** Whether the beat is reliable enough to sync camera moves to. */
  beatReliable: boolean;
  /** Energy sampled at `energyRate` values per second, normalised to 0..1. */
  energy: number[];
  energyRate: number;
  /** How strongly each beat stands out, 0..1. */
  accents?: number[];
  /** Loudness of ranges of the sound from bass to treble over time, 0..1. */
  levels?: SoundLevels;
}

export interface SoundLevels {
  /** Values per second. */
  rate: number;
  ranges: number[][];
}

/** How a photo shown full screen reacts to the sound. mix: another way for every photo. */
export const REACTION_STYLES = ['lean', 'pop', 'wave', 'dance', 'burst', 'levels', 'mix'] as const;
export type ReactionStyle = (typeof REACTION_STYLES)[number];

export interface Reaction {
  style: ReactionStyle;
  /** 0: none. 1: normal. 2: twice as strong. */
  strength: number;
}

export type AspectRatio = '16:9' | '9:16' | '1:1';

export interface PlanInputs {
  photos: PhotoInfo[];
  seed: number;
  /** Seed overrides for individual camera moves (re-roll one move), by move index. */
  moveSeeds?: Record<number, number>;
  aspect: AspectRatio;
  /** Video length in seconds when the music does not set it (15 s to 1 h). Defaults to the template's suggestion, or what the photos need. */
  length?: number;
  /** Seconds each photo is held for at least. Replaces the template's own hold times. Not used when the music sets the pace. */
  holdSeconds?: number;
  /** The soundtrack. It ends with the video, and starts again where the video is longer. */
  music?: MusicTiming;
  /** Whether the music sets the pace and the video is as long as the song. Defaults to true. */
  fitMusic?: boolean;
  /** Whether photos react to the music while they are shown. Defaults to true. */
  reacts?: boolean;
  /** The soundtrack's fades: where it is quiet, the picture reacts less. */
  musicFade?: MusicFade;
  /** Defaults to the camera leaning in, at normal strength. */
  reaction?: Reaction;
  /** Pictures shown once, before and after all photos (specs/title-slides). Not counted as photos. */
  slides?: { opening?: PhotoInfo; closing?: PhotoInfo };
  /** Order of the photos. Defaults to the template's. */
  order?: PhotoOrder;
  pinnedFirst?: string;
  pinnedLast?: string;
  quality?: QualityTierName;
  /** Proceed even if photos cannot each get the template's minimum hold time. */
  allowShortHolds?: boolean;
}

/**
 * The surface photos are laid on. Positions on it are "sheet" coordinates:
 * s to the right, t up, and a height above it towards the viewer.
 */
export interface WorldShape {
  kind: ShapeKind;
  /** Radius of curvature; 0 for flat. */
  radius: number;
  /** Whether going right far enough comes back to the same place. */
  closed: boolean;
}

/**
 * Where and how a photo sits in the world, in world units. A photo can appear
 * more than once, where each visit has its own place (stairs, nested).
 */
export interface PlacedPhoto {
  photoId: string;
  /** Centre of the tile. */
  center: Vec3;
  /** The photo's own right and up directions (unit vectors). It faces right x up. */
  right: Vec3;
  up: Vec3;
  /** The tile's centre on the sheet, and its height above it. */
  sheet: [number, number];
  lift: number;
  /** Curvature across and along the tile (1 / radius; positive bulges towards the viewer; 0 = flat). */
  bend: [number, number];
  /** Tile size in world units. */
  width: number;
  height: number;
  /** Visible part of the photo in normalised photo coordinates (centre-weighted crop). */
  crop: { x: number; y: number; width: number; height: number };
}

export type VisitPlace = Pick<PlacedPhoto, 'center' | 'sheet' | 'lift'>;

export interface Visit {
  photoId: string;
  /** Index into the plan's photos. */
  tile: number;
  /** Distance from which the camera sees the photo full screen. */
  distance: number;
  /** Where the photo is at this visit, if that differs from the plan's place for it. */
  place?: VisitPlace;
  holdStart: number;
  holdEnd: number;
  /** A title or outro slide, not a photo. */
  slide?: true;
}

export interface Box {
  center: Vec3;
  right: Vec3;
  up: Vec3;
  /** Size along right, up and right x up. */
  size: Vec3;
  /** Brightness, 0..1. */
  shade: number;
  /** Default: a box. rod: a cylinder along up. ring and hoop: lie across right and up; their size is their radius, and a hoop is thinner. */
  shape?: 'box' | 'rod' | 'ball' | 'ring' | 'hoop';
  /** As #rrggbb. Default: cream. */
  color?: string;
}

/** A wheel of a machine: photos hang from cranks on its rim. */
export interface MachineWheel {
  /** Its centre, at rest. */
  hub: Vec3;
  radius: number;
  /** Radius of the cranks. */
  crank: number;
  /** Radians for each unit of the machine's phase. The sign is its direction. */
  speed: number;
  /** Where it is turned to at phase 0. */
  angle: number;
  /** How far it rocks up and down. */
  rock: number;
  /** Photos around the rim: indices into the plan's photos. */
  tiles: number[];
}

/** A tree of turning wheels that photos hang from. */
export interface Machine {
  wheels: MachineWheel[];
  trunk: { top: number; bottom: number; z: number };
  /** Depth at which a photo is held: in front of everything that moves. */
  front: number;
  /** Frame, spokes, accents and balls, as #rrggbb. */
  colors: string[];
  /** How far the machine has run at each visit. */
  phases: number[];
}

/** Creatures that fit together like tiles, one photo in each. */
export interface Flock {
  creature: CreatureKind;
  /** World units for one unit of the creature's outline. */
  scale: number;
  /** The height each creature flies at, by tile. */
  planes: number[];
  /** Colour schemes (four colours each, as #rrggbb), and which one each creature has, by tile. */
  schemes: string[][];
  scheme: number[];
  /** How much a photo's main colours tint its creatures, 0..1. */
  photoColors: number;
}

export interface MotionEvent {
  kind: MotionKind;
  /** Final strength after music energy scaling, 0..~2. */
  strength: number;
  /** Waves across the collage, for ripple and warp. */
  frequency: number;
  /** Direction of travel across the plane (unit vector in the plane), for tilt, bend and ripple. */
  direction: [number, number];
  /** Centre of the effect in world units, for warp. */
  origin: [number, number];
  /** Bulge (+1) or pinch (-1), for warp. */
  polarity: 1 | -1;
}

/** How the camera gets from one photo to the next. */
export type Flight =
  /** Above the sheet, following its shape. */
  | {
      kind: 'sheet';
      /** Height above the sheet midway. */
      height: number;
      /** Sideways camera roll midway, in degrees. */
      roll: number;
      /** Degrees the camera looks ahead midway. */
      tilt: number;
      /** Goes the long way round a closed shape. */
      longWay: boolean;
    }
  /** All the way around the collage, passing under it. */
  | { kind: 'loop'; side: 'up' | 'down' | 'left' | 'right'; radius: number }
  /** Into (or out of) a photo nested inside another. */
  | { kind: 'dive'; direction: 'in' | 'out'; /** Centre of the inner photo in the outer one's units. */ center: [number, number]; scale: number; /** Degrees. */ twist: number;
      /** The inner photo starts as small as one pixel of the outer one: its size then, and the outer photo's size in pixels. */
      pixel?: { scale: number; columns: number; rows: number } }
  /** In front of a photo that turns into the next one piece by piece. */
  | { kind: 'swap'; style: SwapStyle; /** Direction the change travels in. */ direction: [number, number]; /** Distance midway, as a multiple of the hold distance. */ pullBack: number; /** Degrees the camera swings to the side and up. */ orbit: [number, number]; roll: number; seed: number }
  /** In front of a photo that comes apart into particles, which drift and settle as the next one. */
  /** Drawn by the template's own code (specs/template-runtime); the camera stays in front of the photos. */
  | { kind: 'scene'; seed: number }
  | { kind: 'cloud'; /** As for a swap. */ pullBack: number; orbit: [number, number]; roll: number; /** The way the wind blows (unit vector). */ wind: Vec3; /** Which way round the vortex turns, and how its axis leans. */ turn: 1 | -1; axis: Vec3; seed: number };

export interface Move {
  index: number;
  fromPhotoId: string;
  toPhotoId: string;
  start: number;
  end: number;
  /** Arrival overshoot fraction for the camera spring (0 = none). */
  overshoot: number;
  flight: Flight;
  motion: MotionEvent;
  /** Whether this move starts on a music beat. */
  onBeat: boolean;
}

export interface ScenePlan {
  planFormat: 2;
  templateId: string;
  templateVersion: string;
  seed: number;
  moveSeeds: Record<number, number>;
  aspect: AspectRatio;
  /** Video duration in seconds. */
  duration: number;
  quality: QualityTierName;
  surface: { resolution: number; shadows: boolean; stiffness: number; damping: number };
  camera: { verticalFovDeg: number };
  world: {
    /** sheet: photos lie on one surface. nested: photos lie inside each other. stage: photos take turns in one place. */
    kind: 'sheet' | 'nested' | 'stage';
    /** Size of the sheet, unrolled. */
    width: number;
    height: number;
    shape: WorldShape;
    /** Greatest lift of any photo. */
    maxLift: number;
  };
  /** Set when photos are split into pieces: pieces along the long side, and how far apart they float. */
  fragments?: { pieces: number; scatter: number; seed: number };
  /** Set when photos turn into each other: the pieces of every photo. */
  pieces?: { columns: number; rows: number };
  flock?: Flock;
  /** Set when photos turn into each other as clouds of particles: what they are like and the forces on them. */
  cloud?: Omit<CloudLayout, 'kind' | 'orbit'>;
  /** Set when the template's own code draws the moves: which scene, and what it is given. */
  scene?: { name: string; params: Record<string, number | string | boolean> };
  /** Sounds of the template, when they play and how loud (before the user's volume). */
  sounds?: SoundEvent[];
  /** Solid parts of the scene: steps of a staircase. */
  boxes: Box[];
  /** The machine the photos hang from. */
  machine?: Machine;
  photos: PlacedPhoto[];
  visits: Visit[];
  moves: Move[];
  /** pulses: every beat photos react to, as [seconds, strength 0..1]. */
  music: { used: boolean; beatSynced: boolean; pulses?: Array<[number, number]>; reaction?: Reaction; levels?: SoundLevels };
}

/** Why a plan could not be generated without the user's say-so. */
export interface TimingWarning {
  kind: 'too-short-for-photos';
  /** Seconds needed to give every photo the template's minimum hold. */
  needed: number;
  /** Seconds available. */
  available: number;
  /** What the user can do. */
  options: Array<'remove-photos' | 'longer-length' | 'different-music' | 'shorter-holds'>;
}

export type PlanResult = { ok: true; plan: ScenePlan } | { ok: false; warning: TimingWarning };

export interface SoundEvent {
  /** Seconds into the video. */
  t: number;
  /** The sound, as a file of the template's package. */
  file: string;
  gain: number;
}
