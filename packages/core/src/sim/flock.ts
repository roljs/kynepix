// A flock in flight (specs/templates/flock): wings beating, ripples passing
// through the formation, and creatures gliding on planes of their own. The
// one being visited holds still as it opens into its photo.
import type { Box, Flock, Move, ScenePlan, Vec3 } from '../plan/types';
import type { TileState } from './tiles';

/** Wing beats a second without music. */
const PACE = 1.05;
/** Gap between neighbours, as a share of their size. */
const GAP = 0.03;
/** Streaks of wind that show how fast the flock flies. */
const STREAKS = 46;

/** Counts beats, with fractions in between, so that wings can follow the music. */
export function beatCount(plan: ScenePlan, t: number): number {
  const pulses = plan.music.pulses;
  if (!pulses || pulses.length < 2) return t * PACE;
  let lo = 0;
  let hi = pulses.length - 1;
  if (t <= pulses[0]![0]) return (t - pulses[0]![0]) / (pulses[1]![0] - pulses[0]![0]);
  if (t >= pulses[hi]![0]) return hi + (t - pulses[hi]![0]) / (pulses[hi]![0] - pulses[hi - 1]![0]);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pulses[mid]![0] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - pulses[lo]![0]) / (pulses[hi]![0] - pulses[lo]![0]);
}

/** flat: how much each photo has opened, by tile. u: phase of the current move, 0 or 1 in a hold. */
export function flockAt(plan: ScenePlan, flock: Flock, t: number, move: Move | undefined, u: number, flat: ReadonlyMap<number, number>): { tiles: TileState[]; boxes: Box[] } {
  const strength = move?.motion.strength ?? 0;
  const beats = beatCount(plan, t);
  const midway = Math.sin(Math.PI * u) ** 2;
  // The planes close up around a photo, where the pattern fits together, and drift apart in between.
  const open = 0.3 + 0.7 * midway;
  const drift: Vec3 = [1.3 * midway * strength, 0.5 * Math.sin(t * 0.9) * midway * strength, 0];
  const tiles = plan.photos.map((p, i): TileState => {
    const held = flat.get(i) ?? 0;
    const [x, y] = p.sheet;
    const phase = 2 * Math.PI * (beats - 0.045 * x - 0.02 * Math.abs(y) + 0.06 * Math.sin(i * 2.4));
    const free = 1 - held;
    const wave = 0.4 * strength * Math.sin(1.7 * t - 0.45 * x + 0.2 * y);
    const front = p.lift;
    const bob = flock.creature === 'birds' ? -0.1 * strength * Math.sin(phase) : 0;
    const center: Vec3 = [
      p.center[0] + free * (drift[0] + 0.16 * strength * Math.sin(0.8 * t + i * 1.9)),
      p.center[1] + free * (drift[1] + 0.12 * strength * Math.sin(1.1 * t + i * 2.7)),
      p.center[2] + free * (flock.planes[i]! * open + wave + bob - front),
    ];
    const roll = free * 0.1 * strength * Math.sin(0.9 * t + i * 1.3 - 0.3 * x);
    const pose: [number, number] =
      flock.creature === 'birds' ? [free * strength * (0.12 + 0.62 * Math.sin(phase)), free * strength * 0.5 * Math.sin(phase - 1.1)] : [free * strength * 0.2, -phase];
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    return { center, right: [c, s, 0], up: [-s, c, 0], scale: 1 - GAP * free, visible: true, pose };
  });
  return { tiles, boxes: streaks(plan, t, strength) };
}

function streaks(plan: ScenePlan, t: number, strength: number): Box[] {
  const { width, height, maxLift } = plan.world;
  const long = width * 1.7;
  return Array.from({ length: STREAKS }, (_, i): Box => {
    const r = (k: number) => (((i + 1) * k) % 1 + 1) % 1;
    const speed = 5 + 7 * r(0.7548);
    const x = long * ((((r(0.618) - (t * speed) / long) % 1) + 1) % 1) - long / 2;
    return {
      center: [x, (r(0.5698) - 0.5) * height * 1.5, -maxLift - 5 * r(0.3247)],
      right: [1, 0, 0],
      up: [0, 1, 0],
      size: [0.8 + 1.6 * r(0.8191) + strength, 0.018, 0.018],
      shade: 0.55,
    };
  });
}
