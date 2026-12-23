// The project document (specs/project-storage): everything needed to
// re-create a video. Photos and music are referenced in place, never copied.
import { z } from 'zod';
import { ANALYSIS_VERSION, type MusicAnalysis } from '../music/analyze';
import { MAX_FADE_SECONDS } from '../music/fade';
import { MAX_PHOTOS } from '../plan/limits';
import { MAX_LENGTH, MIN_LENGTH } from '../plan/timing';
import { REACTION_STYLES, type AspectRatio, type PhotoInfo, type PlanInputs } from '../plan/types';
import { isSeed } from '../random/pcg';
import type { RollState } from '../plan/reroll';

export const PROJECT_FORMAT = 1;

export const RESOLUTIONS = ['720p', '1080p', '1440p', '4K'] as const;
export const FRAME_RATES = [24, 25, 30, 50, 60] as const;
export const ASPECT_RATIOS = ['16:9', '9:16', '1:1'] as const;
/** Orders the user can choose from. */
export const PHOTO_ORDERS = ['shuffle', 'date-taken', 'date-modified'] as const;
export type Resolution = (typeof RESOLUTIONS)[number];
export type FrameRate = (typeof FRAME_RATES)[number];

/** Identifies a file's content cheaply, to recognise it after it moves. */
export const fingerprintSchema = z.strictObject({
  size: z.number().int().nonnegative(),
  modifiedMs: z.number(),
  /** Hex SHA-256 of the file's first 64 KiB. */
  headHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type Fingerprint = z.infer<typeof fingerprintSchema>;

export const projectPhotoSchema = z.strictObject({
  id: z.string().min(1),
  path: z.string().min(1),
  fingerprint: fingerprintSchema,
  /** Size after applying EXIF orientation. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  takenAt: z.number().optional(),
});
export type ProjectPhoto = z.infer<typeof projectPhotoSchema>;

const analysisSchema = z.object({
  version: z.number().int(),
  duration: z.number().positive(),
  tempo: z.number(),
  confidence: z.number(),
  beats: z.array(z.number()),
  accents: z.array(z.number()).optional(),
  beatReliable: z.boolean(),
  energy: z.array(z.number()),
  energyRate: z.number().positive(),
  levels: z.object({ rate: z.number().positive(), ranges: z.array(z.array(z.number())) }).optional(),
});

/** Fonts slides can use. The app brings them along. */
export const SLIDE_FONTS = ['inter', 'playfair', 'cinzel', 'bebas', 'fredoka', 'caveat', 'pacifico', 'courier'] as const;
export type SlideFont = (typeof SLIDE_FONTS)[number];
/** Limits of a text's size, as a share of the video's short side. */
export const MIN_TEXT_SIZE = 0.03;
export const MAX_TEXT_SIZE = 0.3;

const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
const slideTextSchema = z.strictObject({
  text: z.string().max(300),
  size: z.number().min(MIN_TEXT_SIZE).max(MAX_TEXT_SIZE),
  /** Where its middle is, as a share of the frame's width and height. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export type SlideText = z.infer<typeof slideTextSchema>;

export const slideSchema = z.strictObject({
  /** Whether it is in the video. */
  on: z.boolean(),
  title: slideTextSchema,
  subtitle: slideTextSchema,
  background: colour,
  color: colour,
  font: z.enum(SLIDE_FONTS),
});
export type Slide = z.infer<typeof slideSchema>;
export type SlideKind = 'opening' | 'closing';

/** Ids of the slides among a plan's photos. */
export const SLIDE_IDS: Record<SlideKind, string> = { opening: 'slide:opening', closing: 'slide:closing' };
export const isSlideId = (id: string) => id === SLIDE_IDS.opening || id === SLIDE_IDS.closing;

/** A new slide. */
export function defaultSlide(kind: SlideKind, projectName: string): Slide {
  return {
    on: true,
    title: { text: kind === 'opening' ? projectName.slice(0, 120) : 'The end', size: 0.14, x: 0.5, y: 0.44 },
    subtitle: { text: kind === 'opening' ? 'A film in photos' : 'Thank you for watching', size: 0.055, x: 0.5, y: 0.62 },
    background: '#14202b',
    color: '#f6efe2',
    font: 'playfair',
  };
}

/** Limits and default for the time on each photo. */
export const MIN_HOLD_SECONDS = 1;
export const MAX_HOLD_SECONDS = 10;
export const DEFAULT_HOLD_SECONDS = 3;

export const projectSchema = z.strictObject({
  format: z.literal(PROJECT_FORMAT),
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  createdAt: z.number(),
  updatedAt: z.number(),
  appVersion: z.string(),
  photos: z.array(projectPhotoSchema).max(MAX_PHOTOS),
  templateId: z.string(),
  templateVersion: z.string().optional(),
  /** SHA-256 of the template's package, for one imported from a file: tells versions with the same number apart. */
  templateHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Who made an imported template, and its name: to say which template a project needs when it is not on the device. */
  templateFrom: z.strictObject({ name: z.string().max(60), author: z.string().max(100) }).optional(),
  /** The template's own sounds: whether they play, and how loud. Absent: on without music, off with it. */
  templateSounds: z.strictObject({ on: z.boolean(), volume: z.number().min(0).max(1) }).optional(),
  roll: z.strictObject({
    seed: z.number().refine(isSeed, 'must be a 32-bit unsigned integer'),
    moveSeeds: z.record(z.string(), z.number().refine(isSeed)),
    history: z.array(z.strictObject({ seed: z.number(), moveSeeds: z.record(z.string(), z.number()) })),
  }),
  pinnedFirst: z.string().optional(),
  pinnedLast: z.string().optional(),
  /** Order of the photos. Absent: the template's own (shuffled). */
  photoOrder: z.enum(PHOTO_ORDERS).optional(),
  /** The user's settings for each template they changed, by template id. */
  templateSettings: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))).optional(),
  aspect: z.enum(ASPECT_RATIOS),
  /** Video length in seconds when the music does not set it. */
  length: z.number().min(MIN_LENGTH).max(MAX_LENGTH).optional(),
  allowShortHolds: z.boolean(),
  /** Seconds each photo is held. Absent in older projects: the template's own timing. */
  holdSeconds: z.number().min(MIN_HOLD_SECONDS).max(MAX_HOLD_SECONDS).optional(),
  music: z
    .strictObject({
      path: z.string(),
      fingerprint: fingerprintSchema,
      analysis: analysisSchema.optional(),
    })
    .optional(),
  /** Title and outro slides. */
  slides: z.strictObject({ opening: slideSchema.optional(), closing: slideSchema.optional() }).optional(),
  /** Seconds the soundtrack fades. */
  musicFade: z.strictObject({ in: z.number().min(0).max(MAX_FADE_SECONDS), out: z.number().min(0).max(MAX_FADE_SECONDS) }).optional(),
  /** Whether the music sets the pace and the length of the video. Absent: yes. Otherwise the song ends with the video or repeats. */
  fitMusic: z.boolean().optional(),
  /** Whether photos react to the music while they are shown. Absent: yes. */
  audioReactive: z.boolean().optional(),
  /** How photos react to the sound. */
  reaction: z.strictObject({ style: z.enum(REACTION_STYLES), strength: z.number().min(0).max(2) }).optional(),
  export: z.strictObject({
    resolution: z.enum(RESOLUTIONS),
    frameRate: z.union(FRAME_RATES.map((f) => z.literal(f)) as [z.ZodLiteral<24>, z.ZodLiteral<25>, z.ZodLiteral<30>, z.ZodLiteral<50>, z.ZodLiteral<60>]),
    lastFolder: z.string().optional(),
  }),
});
export type Project = z.infer<typeof projectSchema>;

export interface NewProjectOptions {
  id: string;
  name: string;
  now: number;
  seed: number;
  appVersion: string;
  templateId?: string;
}

export function createProject(o: NewProjectOptions): Project {
  return {
    format: PROJECT_FORMAT,
    id: o.id,
    name: o.name,
    createdAt: o.now,
    updatedAt: o.now,
    appVersion: o.appVersion,
    photos: [],
    templateId: o.templateId ?? 'collage-plane',
    roll: { seed: o.seed, moveSeeds: {}, history: [] },
    aspect: '16:9',
    allowShortHolds: false,
    holdSeconds: DEFAULT_HOLD_SECONDS,
    export: { resolution: '1080p', frameRate: 30 },
  };
}

export type ParseResult = { ok: true; project: Project } | { ok: false; error: string };

/** Reads a saved project, migrating older formats. */
export function parseProject(data: unknown): ParseResult {
  const format = (data as { format?: unknown } | null)?.format;
  if (typeof format === 'number' && format > PROJECT_FORMAT) {
    return { ok: false, error: `this project was saved by a newer version of Kynepix (format ${format})` };
  }
  const r = projectSchema.safeParse(data);
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  // For a short time, one switch was for both the pace and the reaction.
  const project = r.data.audioReactive === false && r.data.fitMusic === undefined ? { ...r.data, fitMusic: false } : r.data;
  return { ok: true, project };
}

/** Roll state with numeric move indices, as the planner expects. */
export function rollStateOf(project: Project): RollState {
  const toNum = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [Number(k), v]));
  return {
    seed: project.roll.seed,
    moveSeeds: toNum(project.roll.moveSeeds),
    history: project.roll.history.map((h) => ({ seed: h.seed, moveSeeds: toNum(h.moveSeeds) })),
  };
}

export function withRollState(project: Project, roll: RollState): Project {
  const toStr = (m: Record<number, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [String(k), v]));
  return {
    ...project,
    roll: { seed: roll.seed, moveSeeds: toStr(roll.moveSeeds), history: roll.history.map((h) => ({ seed: h.seed, moveSeeds: toStr(h.moveSeeds) })) },
  };
}

/** The music analysis stored in the project, if it is current. */
export function cachedAnalysis(project: Project): MusicAnalysis | undefined {
  const a = project.music?.analysis;
  return a && a.version === ANALYSIS_VERSION ? a : undefined;
}

/** A slide that is in the video, as the planner sees it: a picture in the video's shape. */
function slideInfo(project: Project, kind: SlideKind): PhotoInfo | undefined {
  return project.slides?.[kind]?.on ? { id: SLIDE_IDS[kind], ...outputSize('1080p', project.aspect) } : undefined;
}

/** Whether the project's music sets the pace and the length of the video. */
export const fitsMusic = (project: Project): boolean => project.music !== undefined && project.fitMusic !== false;
/** Whether photos react to the project's music while they are shown. */
export const reactsToMusic = (project: Project): boolean => project.music !== undefined && project.audioReactive !== false;

/** Planner inputs for a project. `music` must be the project's current analysis when it has music. */
export function planInputsFor(project: Project, music: MusicAnalysis | undefined, quality: PlanInputs['quality'] = 'high'): PlanInputs {
  const roll = rollStateOf(project);
  return {
    photos: project.photos.map((p) => ({ id: p.id, width: p.width, height: p.height, takenAt: p.takenAt, modifiedAt: p.fingerprint.modifiedMs })),
    seed: roll.seed,
    moveSeeds: roll.moveSeeds,
    aspect: project.aspect as AspectRatio,
    length: project.length,
    holdSeconds: project.holdSeconds,
    // Music that only plays along leaves no trace in the plan.
    music: fitsMusic(project) || reactsToMusic(project) ? music : undefined,
    fitMusic: fitsMusic(project),
    reacts: reactsToMusic(project),
    musicFade: project.musicFade,
    reaction: project.reaction,
    slides: { opening: slideInfo(project, 'opening'), closing: slideInfo(project, 'closing') },
    order: project.photoOrder,
    pinnedFirst: project.pinnedFirst,
    pinnedLast: project.pinnedLast,
    allowShortHolds: project.allowShortHolds,
    quality,
  };
}

/** Output frame size for a resolution preset and aspect ratio: the preset sets the short side. */
export function outputSize(resolution: Resolution, aspect: AspectRatio): { width: number; height: number } {
  const short = { '720p': 720, '1080p': 1080, '1440p': 1440, '4K': 2160 }[resolution];
  const long = Math.round((short * 16) / 9);
  if (aspect === '16:9') return { width: long, height: short };
  if (aspect === '9:16') return { width: short, height: long };
  return { width: short, height: short };
}
