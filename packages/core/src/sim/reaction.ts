// How photos and camera react to the sound (specs/music-sync: Photos react to
// the sound). A held photo never moves: there the camera reacts instead.
import { stream } from '../random/pcg';
import type { ReactionStyle, ScenePlan, Vec3 } from '../plan/types';
import type { TileState } from './tiles';

/** A pulse swells and fades around its beat: seconds before it, and its time constant for the camera and for photos. */
const PULSE_LEAD = 0.05;
const CAMERA_TIME = 0.07;
const PHOTO_TIME = 0.1;
/** Seconds after which a pulse is over. */
const PULSE_END = 1.2;

/** How much the beats push at time t: 1 on a strong beat, 0 between beats. The sign of `side` changes with every beat. */
export function pulseAt(plan: ScenePlan, t: number, time = CAMERA_TIME): { push: number; side: number } {
  const pulses = plan.music.pulses ?? [];
  // The first pulse that is not over yet.
  let lo = 0;
  let hi = pulses.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t - pulses[mid]![0] + PULSE_LEAD > PULSE_END) lo = mid + 1;
    else hi = mid;
  }
  let push = 0;
  let side = 0;
  for (let i = lo; i < pulses.length; i++) {
    const [beat, strength] = pulses[i]!;
    const dt = t - beat + PULSE_LEAD;
    if (dt <= 0) break;
    const x = strength * (dt / time) * Math.exp(1 - dt / time);
    push += x;
    side += i % 2 ? x : -x;
  }
  return { push: Math.min(1, push), side: Math.max(-1, Math.min(1, side)) };
}

/** Loudness of one range of the sound at time t, 0..1. Ranges go from bass to treble. */
export function levelAt(plan: ScenePlan, t: number, range: number): number {
  const { levels } = plan.music;
  const curve = levels?.ranges[range];
  if (!levels || !curve?.length) return 0;
  const x = Math.max(0, t * levels.rate);
  const i = Math.min(curve.length - 1, Math.floor(x));
  const next = curve[Math.min(curve.length - 1, i + 1)]!;
  return curve[i]! + (next - curve[i]!) * Math.min(1, x - i);
}

const MIXED: ReactionStyle[] = ['lean', 'pop', 'wave', 'dance', 'burst', 'levels'];

/** The reaction around each move: the chosen one, or with "mix" another for every move. */
export function reactionStyles(plan: ScenePlan): ReactionStyle[] {
  const style = plan.music.reaction?.style ?? 'lean';
  if (style !== 'mix') return plan.moves.map(() => style);
  const rng = stream(plan.seed, 'reaction');
  // Without a steady beat only sound levels have anything to show.
  if (!plan.music.pulses?.length) return plan.moves.map(() => 'levels');
  let last: ReactionStyle | undefined;
  return plan.moves.map(() => (last = rng.pick(MIXED.filter((s) => s !== last))));
}

const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Turns a tile in its own plane. */
function turn(tile: TileState, angle: number): Pick<TileState, 'right' | 'up'> {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { right: add([tile.right[0] * c, tile.right[1] * c, tile.right[2] * c], tile.up, s), up: add([tile.up[0] * c, tile.up[1] * c, tile.up[2] * c], tile.right, -s) };
}

/** A photo's reaction at time t. around: the point the camera looks at. amount: the strength, 0 for a held photo. */
export function reactTile(plan: ScenePlan, style: ReactionStyle, t: number, tile: TileState, index: number, around: Vec3, amount: number): TileState {
  if (!tile.visible || amount <= 0 || style === 'lean') return tile;
  const { width, height } = plan.photos[index]!;
  const size = Math.sqrt(width * height);
  const { right: r, up: u } = tile;
  const normal: Vec3 = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
  const own = (index * 0.618034) % 1;
  switch (style) {
    case 'pop': {
      const { push } = pulseAt(plan, t - 0.07 * own, PHOTO_TIME);
      const k = push * amount * (0.6 + 0.4 * own);
      return { ...tile, center: add(tile.center, normal, 0.32 * size * k), scale: tile.scale * (1 + 0.2 * k) };
    }
    case 'wave': {
      // Rings spread from where the camera looks.
      const far = Math.hypot(tile.center[0] - around[0], tile.center[1] - around[1], tile.center[2] - around[2]) / size;
      const { push } = pulseAt(plan, t - 0.09 * far, PHOTO_TIME);
      return { ...tile, center: add(tile.center, normal, 0.5 * size * push * amount), scale: tile.scale * (1 + 0.05 * push * amount) };
    }
    case 'dance': {
      const { push, side } = pulseAt(plan, t, PHOTO_TIME);
      const way = index % 2 ? 1 : -1;
      return { ...tile, ...turn(tile, way * side * 0.2 * amount), center: add(add(tile.center, u, 0.1 * size * push * amount), r, way * side * 0.07 * size * amount) };
    }
    case 'burst': {
      const { push } = pulseAt(plan, t, PHOTO_TIME);
      const d: Vec3 = [tile.center[0] - around[0], tile.center[1] - around[1], tile.center[2] - around[2]];
      const away = add(d, normal, -(d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2]));
      const n = Math.hypot(...away);
      const k = push * amount;
      // The one in the middle has nowhere to go: it gives way instead.
      const reach = Math.min(1, n / size);
      const center = n > 1e-6 ? add(tile.center, away, (0.4 * size * k * reach) / n) : tile.center;
      return { ...tile, ...turn(tile, (own - 0.5) * 0.3 * k), center, scale: tile.scale * (1 - 0.09 * k) };
    }
    case 'levels': {
      // Photos from left to right stand for low to high sounds.
      const ranges = plan.music.levels?.ranges.length ?? 0;
      if (!ranges) return tile;
      const across = plan.world.kind === 'sheet' && plan.world.width > 0 ? plan.photos[index]!.sheet[0] / plan.world.width + 0.5 : own;
      const level = levelAt(plan, t, Math.min(ranges - 1, Math.max(0, Math.floor(across * ranges))));
      return { ...tile, center: add(add(tile.center, u, 0.4 * size * (level - 0.3) * amount), normal, 0.2 * size * level * amount), scale: tile.scale * (1 + 0.14 * (level - 0.3) * amount) };
    }
    default:
      return tile;
  }
}

/** How far the camera leans in on a strong beat, as a share of its distance: while a photo is held, and midway through a move. */
const HOLD_PULSE = 0.018;
const MOVE_PULSE = 0.09;
/** How far it rolls on a strong beat midway through a move, in degrees. */
const ROLL_PULSE = 1.6;
/** When photos dance, the camera rocks a held one by this many degrees. */
const HOLD_ROCK = 0.3;

/**
 * The camera's reaction: how far it leans in, as a share of its distance, and
 * its roll in degrees. midway: 0 in a hold, 1 in the middle of a move.
 * aspect: of the frame.
 */
export function reactCamera(plan: ScenePlan, style: ReactionStyle, t: number, midway: number, aspect: number): { lean: number; roll: number } {
  const strength = plan.music.reaction?.strength ?? 1;
  if (!plan.music.pulses || strength <= 0) return { lean: 0, roll: 0 };
  const { push, side } = pulseAt(plan, t);
  // Where photos react themselves, the camera keeps quieter. Nested photos cannot.
  const share = style === 'lean' || plan.world.kind === 'nested' ? 1 : 0.35;
  const rocks = style === 'dance';
  const rock = rocks ? HOLD_ROCK * side * strength * (1 - midway) : 0;
  // Close enough for a rocking photo to still reach the frame's edges.
  const cover = Math.max(aspect, 1 / aspect) * Math.sin((Math.abs(rock) * Math.PI) / 180);
  const hold = HOLD_PULSE * (rocks ? 0.5 : 1);
  return { lean: push * strength * (hold * (1 - midway) + MOVE_PULSE * share * midway) + cover, roll: rock + ROLL_PULSE * share * side * strength * midway };
}
