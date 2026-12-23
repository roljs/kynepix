// The Kynepix template format, version 1 (specs/template-definition).
//
// A template is data. It names behaviours ("packed-plane", "ripple")
// from a fixed vocabulary that the core implements; it never names engine
// objects. A template in a package (specs/template-packages) may also name a
// scene that its own code draws (`scene` layout). Any numeric parameter may be a fixed value, a
// range or a list of choices, resolved from the project's seed.
import { z } from 'zod';
import { MAX_PHOTOS, MIN_PHOTOS } from '../plan/limits';

/** The format version this build of the app writes and fully supports. */
export const TEMPLATE_FORMAT_VERSION = '1.5.0';

const semver = z.string().regex(/^\d+\.\d+\.\d+$/, 'must be a version like 1.0.0');

/** A number fixed by the template, or randomised from the seed within a range or a set of choices. */
export const numberParam = (min = -Infinity, max = Infinity) => {
  // Only add finite bounds: an infinite bound is not valid in JSON Schema.
  const bounded = () => {
    let n = z.number();
    if (Number.isFinite(min)) n = n.min(min);
    if (Number.isFinite(max)) n = n.max(max);
    return n;
  };
  return z.union([
    bounded(),
    z
      .strictObject({ min: bounded(), max: bounded() })
      .refine((r) => r.min <= r.max, { message: 'min must not exceed max' }),
    z.strictObject({ choices: z.array(bounded()).min(1) }),
  ]);
};
export type NumberParam = number | { min: number; max: number } | { choices: number[] };

const unit = numberParam(0, 1);
const positive = numberParam(0);

// ---- Layout ---------------------------------------------------------------

/** Surfaces a collage can be laid on. The camera sees `arc` and `tunnel` from the inside, `cylinder` and `sphere` from the outside. */
export const shapeKind = z.enum(['flat', 'arc', 'cylinder', 'tunnel', 'sphere']);
export type ShapeKind = z.infer<typeof shapeKind>;
/** A shape fixed by the template, or picked from the seed. */
const shapeParam = z.union([shapeKind, z.strictObject({ choices: z.array(shapeKind).min(1) })]);

export const packedPlaneLayout = z.strictObject({
  kind: z.literal('packed-plane'),
  /** Gap between tiles, as a fraction of the average tile height. */
  margin: unit,
  /** Largest share of a photo's width or height that may be cropped to fit (spec: at most 0.25). */
  maxCrop: z.number().min(0).max(0.25),
  /** Target height of a row relative to the collage height divided by the row count; jitter varies row heights. */
  rowHeightJitter: unit,
  /** The surface the collage is laid on (default: flat). */
  shape: shapeParam.optional(),
  /** How far photos stand out from the surface at most, relative to their average height (default 0). */
  depth: z.number().min(0).max(2).optional(),
  /** Splits each photo into pieces that only line up from the spot where the camera stops. */
  fragments: z
    .strictObject({
      /** Pieces along the photo's long side. */
      pieces: z.number().int().min(2).max(12),
      /** How far apart the pieces float: 0 = together. */
      scatter: z.number().min(0).max(1),
    })
    .optional(),
});

export const mobileLayout = z.strictObject({
  kind: z.literal('mobile'),
  /** Photos hanging from each wheel, at most. */
  photosPerMobile: z.number().int().min(3).max(8),
  /** How far wheels turn in front of each other, relative to a photo's height. */
  depth: z.number().min(0).max(2),
  /** Colours of the frame, the spokes, the accents and the balls (default: all pale). */
  colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).length(4).optional(),
});

export const stairsLayout = z.strictObject({
  kind: z.literal('stairs'),
  /** Photos passed in one turn of the staircase. */
  photosPerTurn: z.number().int().min(5).max(14),
  /** Height climbed from one photo to the next, relative to a photo's height. */
  steepness: z.number().min(0.1).max(1.2),
  direction: z.enum(['up', 'down']),
  /** Turns "up" by a quarter between some photos, as in Escher's Relativity. */
  gravity: z.enum(['steady', 'turning']),
});

export const nestedLayout = z.strictObject({
  kind: z.literal('nested'),
  /** Size of each photo inside the one that contains it. "pixel": it starts as one pixel of that photo and grows as the camera nears. */
  scale: z.union([numberParam(0.05, 0.5), z.literal('pixel')]),
  /** in: each photo is found inside the one before. out: each photo turns out to be inside the next. */
  direction: z.enum(['in', 'out']),
  /** Most degrees a photo is turned inside the one that contains it. */
  twist: z.number().min(0).max(180),
});

/** Animals whose shapes fit together without gaps. */
export const creatureKind = z.enum(['birds', 'fish']);
export type CreatureKind = z.infer<typeof creatureKind>;

export const flockLayout = z.strictObject({
  kind: z.literal('flock'),
  creature: creatureKind,
  /** How far apart the planes the creatures fly on are, relative to a photo's height (0 = all on one). */
  depth: z.number().min(0).max(3),
  /** Colour schemes the creatures are painted in, in turn: back, belly, markings, and wingtips or tail. */
  schemes: z.array(z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).length(4)).min(1),
  /** How much the main colours of its photo tint a creature: 0 = not at all, 1 = they replace the scheme. */
  photoColors: z.number().min(0).max(1),
});
export type FlockLayout = z.infer<typeof flockLayout>;

/** Ways for a photo to turn into the next one. */
export const swapStyle = z.enum(['flip', 'swirl', 'burst', 'ribbon']);
export type SwapStyle = z.infer<typeof swapStyle>;

export const stageLayout = z.strictObject({
  kind: z.literal('stage'),
  /** Pieces along the frame's long side. */
  pieces: z.number().int().min(3).max(30),
  /** How the pieces move: always the same way, or picked anew for every move. */
  style: z.union([swapStyle, z.strictObject({ choices: z.array(swapStyle).min(1) })]),
  /** Degrees the camera swings to the side on the way. */
  orbit: z.number().min(0).max(45),
});
export type StageLayout = z.infer<typeof stageLayout>;

export const cloudLayout = z.strictObject({
  kind: z.literal('cloud'),
  /** Share of the most particles the device draws. */
  density: z.number().min(0.02).max(1),
  /** Seconds a particle drifts for before it fades and is born again elsewhere, on average. */
  lifetime: z.number().min(0.3).max(12),
  /** How much lifetimes differ: 0 = not at all, 1 = from nothing to twice as long. */
  lifetimeVariance: z.number().min(0).max(1),
  /** Size of a drifting grain: 1 = as large as the bit of photo it came from. */
  grain: z.number().min(0.2).max(2),
  forces: z.strictObject({
    /** Speed of the eddies in the air. */
    turbulence: z.number().min(0).max(3),
    /** Size of the largest eddies, relative to half the photo. */
    eddies: z.number().min(0.3).max(3),
    /** Speed of the steady wind, whose direction is picked for each move. */
    wind: z.number().min(0).max(3),
    /** Speed of a vortex around the middle. */
    vortex: z.number().min(0).max(3),
    /** Pull of gravity: above 0 grains sink, below 0 they rise like embers. */
    gravity: z.number().min(-2).max(2),
    /** Mass of a grain: light ones go wherever the air goes, heavy ones are thrown wide of its turns. */
    mass: z.number().min(0.1).max(8),
  }),
  /** How far grains before and behind the photo are out of focus. */
  blur: z.number().min(0).max(2),
  /** Degrees the camera swings to the side on the way. */
  orbit: z.number().min(0).max(45),
});
export type CloudLayout = z.infer<typeof cloudLayout>;

/** A kind named by a package: its author's name, the package's, and the behaviour's, as in `alice.aurora/drift`. */
export const PACKAGE_KIND = /^[a-z0-9]+(-[a-z0-9]+)*\.[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/;

/** One photo at a time; the template's own code draws every move from one photo to the next (specs/template-runtime). */
export const sceneLayout = z.strictObject({
  kind: z.literal('scene'),
  /** The scene that the package's code registers. */
  scene: z.string().regex(PACKAGE_KIND, 'must be a package kind like alice.aurora/drift'),
  /** Values handed to the scene as they are, which settings can change. */
  params: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/), z.union([z.number(), z.string().max(200), z.boolean()])).default({}),
});
export type SceneLayout = z.infer<typeof sceneLayout>;

export const layoutSchema = z.discriminatedUnion('kind', [packedPlaneLayout, mobileLayout, stairsLayout, nestedLayout, flockLayout, stageLayout, cloudLayout, sceneLayout]);

// ---- Choreography ---------------------------------------------------------

export const flightSchema = z.strictObject({
  /** How far the camera pulls back mid-flight, as a multiple of the hold distance. */
  pullBack: numberParam(1),
  /** Height of the flight arc above the straight line between photos, relative to the flight length. */
  arcHeight: numberParam(0, 2),
  /** Overshoot of the arrival spring, as a fraction of the final approach (0 = none). */
  overshoot: numberParam(0, 0.5),
  /** Sideways camera roll during the flight, in degrees. */
  roll: numberParam(-45, 45),
  /** Multiplies how high flights rise above their holds (default 1). */
  height: z.number().min(0).max(3).optional(),
  /** Degrees the camera looks ahead in the direction of travel (default 0). */
  tilt: numberParam(0, 45).optional(),
  /** Share of flights that loop around and under the collage, or the long way round a closed shape (default 0). */
  loops: z.number().min(0).max(1).optional(),
});

export const shuffledTourChoreography = z.strictObject({
  kind: z.literal('shuffled-tour'),
  /** How the visit order is chosen. */
  order: z.enum(['shuffle', 'date-taken', 'date-modified', 'sequence']),
  /** Largest share of consecutive visits that may go to a neighbouring tile. */
  maxAdjacentFraction: z.number().min(0).max(1),
  /** Share of the frame's width or height the featured photo covers during a hold. */
  holdFill: z.number().min(0.5).max(1),
  flight: flightSchema,
});

export const choreographySchema = z.discriminatedUnion('kind', [shuffledTourChoreography]);

// ---- World motion (physics) -----------------------------------------------

export const motionKind = z.enum(['tilt', 'bend', 'ripple', 'warp', 'sway', 'fly', 'none']);
export type MotionKind = z.infer<typeof motionKind>;

export const motionEntry = z.strictObject({
  kind: motionKind,
  /** Relative chance this motion is picked for a move. */
  weight: z.number().positive(),
  /** Strength at average music energy, in template units (0..1 of the motion's full range). */
  strength: unit,
  /** Spatial frequency for ripple and warp, in waves across the collage. */
  frequency: positive.optional(),
});

export const motionSchema = z.strictObject({
  /** Motions picked from for each camera move. */
  palette: z.array(motionEntry).min(1),
  /** Multiplies every motion's strength (default 1). */
  intensity: z.number().min(0).max(2).optional(),
  /** Strength multiplier range applied from music energy: quietest .. loudest. */
  energyResponse: z
    .strictObject({ min: z.number().min(0), max: z.number().min(0) })
    .refine((r) => r.min <= r.max, { message: 'min must not exceed max' }),
  /** Stiffness of the surface: higher settles faster (1 = default). */
  stiffness: numberParam(0.1, 10),
  /** Damping of the surface: higher calms faster (1 = default). */
  damping: numberParam(0.1, 10),
});

// ---- Timing ---------------------------------------------------------------

export const timingSchema = z.strictObject({
  /** Shortest time a featured photo stays on screen, in seconds. */
  minHold: z.number().positive(),
  /** Preferred hold, in seconds, when there is time to spare. */
  hold: numberParam(0),
  /** Duration of a camera move between photos, in seconds. */
  move: numberParam(0),
  /** Suggested video length without music, in seconds (15 s to 10 min). */
  suggestedLength: z.number().min(15).max(600),
});

// ---- Quality scaling ------------------------------------------------------

export const qualityTier = z.strictObject({
  /** Subdivisions along the collage's long side for the deforming surface. */
  surfaceResolution: z.number().int().min(4).max(512),
  /** Whether surfaces cast and receive shadows. */
  shadows: z.boolean(),
});

export const qualitySchema = z.strictObject({
  high: qualityTier,
  medium: qualityTier,
  low: qualityTier,
});

// ---- Settings the user can change -----------------------------------------

const settingId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be kebab-case');

export const choiceSetting = z.strictObject({
  kind: z.literal('choice'),
  id: settingId,
  label: z.string().min(1).max(40),
  default: z.string(),
  options: z
    .array(
      z.strictObject({
        value: z.string().min(1),
        label: z.string().min(1).max(40),
        /** Template fields this option replaces, by dotted path, e.g. "layout.shape". */
        set: z.record(z.string(), z.json()),
      }),
    )
    .min(2),
});

export const sliderSetting = z.strictObject({
  kind: z.literal('slider'),
  id: settingId,
  label: z.string().min(1).max(40),
  /** Words shown at the two ends. */
  ends: z.tuple([z.string(), z.string()]),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  default: z.number(),
  /** The template field the slider's value replaces, by dotted path. */
  path: z.string().min(1),
});

export const switchSetting = z.strictObject({
  kind: z.literal('switch'),
  id: settingId,
  label: z.string().min(1).max(40),
  default: z.boolean(),
  path: z.string().min(1),
});

export const colorSetting = z.strictObject({
  kind: z.literal('color'),
  id: settingId,
  label: z.string().min(1).max(40),
  default: z.string().regex(/^#[0-9a-f]{6}$/, 'must be a colour like #1a2b3c'),
  path: z.string().min(1),
});

/** Settings with the same group are shown together, under its name, in a section that folds. */
const group = { group: z.string().min(1).max(30).optional() };

export const settingSchema = z.discriminatedUnion('kind', [choiceSetting.extend(group), sliderSetting.extend(group), switchSetting.extend(group), colorSetting.extend(group)]);
export type TemplateSetting = z.infer<typeof settingSchema>;

// ---- Sounds of the template ------------------------------------------------

/** A sound that plays at moments of the video. The app mixes it with the music, in the preview and the export alike. */
export const soundRule = z.strictObject({
  /** A sound in the package, such as assets/whoosh.wav. */
  file: z.string().regex(/^assets\/[A-Za-z0-9._/-]+$/, 'must be a file in assets/'),
  /** When it plays. */
  on: z.enum(['video-start', 'move-start', 'move-end', 'hold-start', 'beat']),
  /** Seconds after (or, below 0, before) the moment. */
  offset: z.number().min(-3).max(3).default(0),
  /** Loudness, 0 to 1, before the user's own volume for template sounds. */
  gain: z.number().min(0).max(1).default(0.6),
  /** Only every n-th such moment. */
  every: z.number().int().min(1).max(64).default(1),
});
export type SoundRule = z.infer<typeof soundRule>;

// ---- Template -------------------------------------------------------------

export const templateSchema = z
  .strictObject({
    $schema: z.string().optional(),
    formatVersion: semver,
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be kebab-case'),
    version: semver,
    name: z.string().min(1).max(60),
    description: z.string().min(1).max(400),
    photoCount: z
      .strictObject({ min: z.number().int().min(MIN_PHOTOS).max(MAX_PHOTOS), max: z.number().int().min(MIN_PHOTOS).max(MAX_PHOTOS) })
      .refine((r) => r.min <= r.max, { message: 'min must not exceed max' }),
    layout: layoutSchema,
    choreography: choreographySchema,
    motion: motionSchema,
    timing: timingSchema,
    quality: qualitySchema,
    /** What the user can vary. Each setting replaces fields of this template. */
    settings: z.array(settingSchema).optional(),
    /** Sounds of its own (format 1.5). */
    sounds: z.array(soundRule).max(32).optional(),
  })
  .refine((t) => typeof t.timing.hold !== 'number' || t.timing.hold >= t.timing.minHold, {
    message: 'hold must not be shorter than minHold',
    path: ['timing', 'hold'],
  });

export type Template = z.infer<typeof templateSchema>;
export type QualityTierName = keyof Template['quality'];

/** JSON Schema for template files, for editor autocompletion and external validation. */
export function templateJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(templateSchema, { target: 'draft-2020-12', unrepresentable: 'any' }) as Record<string, unknown>;
}
