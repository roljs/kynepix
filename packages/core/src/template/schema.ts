// The Kynepix template format, version 1 (specs/template-definition).
//
// A template is pure data. It names behaviours ("packed-plane", "ripple")
// from a fixed vocabulary that the core implements; it never names engine
// objects or contains code. Any numeric parameter may be a fixed value, a
// range or a list of choices, resolved from the project's seed.
import { z } from 'zod';

/** The format version this build of the app writes and fully supports. */
export const TEMPLATE_FORMAT_VERSION = '1.0.0';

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

export const packedPlaneLayout = z.strictObject({
  kind: z.literal('packed-plane'),
  /** Gap between tiles, as a fraction of the average tile height. */
  margin: unit,
  /** Largest share of a photo's width or height that may be cropped to fit (spec: at most 0.25). */
  maxCrop: z.number().min(0).max(0.25),
  /** Target height of a row relative to the collage height divided by the row count; jitter varies row heights. */
  rowHeightJitter: unit,
});

export const layoutSchema = z.discriminatedUnion('kind', [packedPlaneLayout]);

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
});

export const shuffledTourChoreography = z.strictObject({
  kind: z.literal('shuffled-tour'),
  /** How the visit order is chosen. */
  order: z.enum(['shuffle', 'date', 'sequence']),
  /** Largest share of consecutive visits that may go to a neighbouring tile. */
  maxAdjacentFraction: z.number().min(0).max(1),
  /** Share of the frame's width or height the featured photo covers during a hold. */
  holdFill: z.number().min(0.5).max(1),
  flight: flightSchema,
});

export const choreographySchema = z.discriminatedUnion('kind', [shuffledTourChoreography]);

// ---- World motion (physics) -----------------------------------------------

export const motionKind = z.enum(['tilt', 'bend', 'ripple', 'warp']);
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
      .strictObject({ min: z.number().int().min(5).max(100), max: z.number().int().min(5).max(100) })
      .refine((r) => r.min <= r.max, { message: 'min must not exceed max' }),
    layout: layoutSchema,
    choreography: choreographySchema,
    motion: motionSchema,
    timing: timingSchema,
    quality: qualitySchema,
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
