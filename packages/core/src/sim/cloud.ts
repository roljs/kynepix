// The schedule of a particle cloud (specs/templates/point-cloud) and the air it
// moves in. The particles themselves are simulated where they are drawn, on the
// graphics card: there are hundreds of thousands. This says what happens when,
// and what the air does, so that it can be checked without one.
import { stream } from '../random/pcg';
import type { Flight, Move, ScenePlan } from '../plan/types';
import type { QualityTierName } from '../template/schema';

/** The simulation always advances in steps of this length, whatever the frame rate: the preview and every export see the same motion. */
export const CLOUD_STEP = 1 / 60;

/**
 * When things happen, as shares of a move. Grains come off the old photo
 * between the two `release` times, and each settles into the next photo at a
 * time of its own between the two `land` times, having been drawn there for `gather`.
 */
export const CLOUD_TIMES = { release: [0.015, 0.36], land: [0.7, 0.985], gather: 0.36 } as const;

/** Most particles at full density. */
const PARTICLES: Record<QualityTierName, number> = { high: 1_500_000, medium: 260_000, low: 60_000 };

export function cloudParticles(plan: ScenePlan): number {
  return Math.round(PARTICLES[plan.quality] * (plan.cloud?.density ?? 0));
}

/** A grid of nearly square cells over a photo of this shape (width / height), using at most `count` particles. */
export function cloudGrid(count: number, aspect: number): [columns: number, rows: number] {
  const columns = Math.max(2, Math.min(Math.floor(count / 2), Math.round(Math.sqrt(count * aspect))));
  return [columns, Math.max(2, Math.floor(count / columns))];
}

/** A cloud on its way from one photo to the next. */
export interface CloudState {
  move: number;
  /** The photos, as indices into the plan's photos. */
  from: number;
  to: number;
  /** Seconds since the move began, and how long it takes. */
  time: number;
  duration: number;
  flight: Extract<Flight, { kind: 'cloud' }>;
}

export function cloudAt(plan: ScenePlan, move: Move | undefined, t: number): CloudState | undefined {
  if (move?.flight.kind !== 'cloud') return undefined;
  return { move: move.index, from: plan.visits[move.index]!.tile, to: plan.visits[move.index + 1]!.tile, time: t - move.start, duration: move.end - move.start, flight: move.flight };
}

/** Waves that make up the turbulence. */
const WAVES = 56;
/** Largest and smallest eddies, as waves across the volume. */
const SCALES = [1, 11] as const;

/**
 * A cube of turbulent air that repeats in every direction: velocities (x, y, z
 * and an unused 0) with an average square of 1 in each direction.
 *
 * It is a sum of waves whose motion is across their direction, so the air is
 * never squeezed together or pulled apart: particles carried by it swirl but
 * do not pile up, as in real air. Larger waves are stronger, by the law
 * Kolmogorov found for turbulence (energy falls with size to the power 5/3).
 */
export function turbulence(size: number, seed: number): Float32Array {
  const rng = stream(seed, 'turbulence');
  const out = new Float32Array(size ** 3 * 4);
  const table = (k: number) => Array.from({ length: size }, (_, i): [number, number] => [Math.cos((2 * Math.PI * k * i) / size), Math.sin((2 * Math.PI * k * i) / size)]);
  for (let w = 0; w < WAVES; w++) {
    // A whole number of waves each way, in any direction, with sizes spread evenly over the octaves.
    const long = SCALES[0] * (SCALES[1] / SCALES[0]) ** ((w + rng.next()) / WAVES);
    const z = rng.range(-1, 1);
    const around = rng.range(0, 2 * Math.PI);
    const flat = Math.sqrt(1 - z * z);
    const k = [flat * Math.cos(around), flat * Math.sin(around), z].map((x) => Math.round(x * long)) as [number, number, number];
    if (k.every((x) => Math.abs(x) < 0.5)) k[w % 3] = 1;
    const length = Math.hypot(...k);
    // Motion across the wave: any vector, less its part along the wave.
    const any = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)];
    const along = (any[0]! * k[0] + any[1]! * k[1] + any[2]! * k[2]) / length ** 2;
    const side = any.map((x, i) => x - along * k[i]!);
    const strength = length ** (-1 / 3) / (Math.hypot(...side) || 1);
    const [a, b, c] = side.map((x) => x * strength) as [number, number, number];
    const phase = rng.range(0, 2 * Math.PI);
    const [X, Y, Z] = k.map(table) as [Array<[number, number]>, Array<[number, number]>, Array<[number, number]>];
    let o = 0;
    for (let iz = 0; iz < size; iz++) {
      const [pc, ps] = [Math.cos(phase), Math.sin(phase)];
      const [zc, zs] = [Z[iz]![0] * pc - Z[iz]![1] * ps, Z[iz]![0] * ps + Z[iz]![1] * pc];
      for (let iy = 0; iy < size; iy++) {
        const [yc, ys] = [Y[iy]![0] * zc - Y[iy]![1] * zs, Y[iy]![0] * zs + Y[iy]![1] * zc];
        for (let ix = 0; ix < size; ix++, o += 4) {
          const wave = X[ix]![0] * yc - X[ix]![1] * ys;
          out[o]! += a * wave;
          out[o + 1]! += b * wave;
          out[o + 2]! += c * wave;
        }
      }
    }
  }
  let sum = 0;
  for (const x of out) sum += x * x;
  const scale = 1 / Math.sqrt(sum / (size ** 3 * 3));
  for (let i = 0; i < out.length; i++) out[i]! *= scale;
  return out;
}
