// The scene plan: a complete, engine-independent description of a video
// (specs/scene-planning). Plain serialisable data; no engine types.
import type { MotionKind, QualityTierName } from '../template/schema';

export type Vec3 = [number, number, number];

/** What the planner needs to know about each photo. Never pixel data. */
export interface PhotoInfo {
  id: string;
  /** Width and height after applying EXIF orientation. */
  width: number;
  height: number;
  /** Capture time in milliseconds since the epoch, if known (used by date ordering). */
  takenAt?: number;
}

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
}

export type AspectRatio = '16:9' | '9:16' | '1:1';

export interface PlanInputs {
  photos: PhotoInfo[];
  seed: number;
  /** Seed overrides for individual camera moves (re-roll one move), by move index. */
  moveSeeds?: Record<number, number>;
  aspect: AspectRatio;
  /** Video length in seconds when there is no music (15 s to 10 min). Defaults to the template's suggestion. */
  length?: number;
  music?: MusicTiming;
  pinnedFirst?: string;
  pinnedLast?: string;
  quality?: QualityTierName;
  /** Proceed even if photos cannot each get the template's minimum hold time. */
  allowShortHolds?: boolean;
}

/** Where and how a photo sits in the world. Units are world units; the collage plane is z = 0. */
export interface PlacedPhoto {
  photoId: string;
  /** Centre of the tile. */
  center: Vec3;
  /** Tile size in world units. */
  width: number;
  height: number;
  /** Visible part of the photo in normalised photo coordinates (centre-weighted crop). */
  crop: { x: number; y: number; width: number; height: number };
}

export interface Visit {
  photoId: string;
  holdStart: number;
  holdEnd: number;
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

export interface CameraKey {
  t: number;
  position: Vec3;
  target: Vec3;
  /** Roll around the view direction, in degrees. */
  roll: number;
}

export interface Move {
  index: number;
  fromPhotoId: string;
  toPhotoId: string;
  start: number;
  end: number;
  /** Arrival overshoot fraction for the camera spring (0 = none). */
  overshoot: number;
  motion: MotionEvent;
  /** Whether this move starts on a music beat. */
  onBeat: boolean;
}

export interface ScenePlan {
  planFormat: 1;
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
  world: { kind: 'plane'; width: number; height: number };
  photos: PlacedPhoto[];
  visits: Visit[];
  moves: Move[];
  cameraKeys: CameraKey[];
  music: { used: boolean; beatSynced: boolean };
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
