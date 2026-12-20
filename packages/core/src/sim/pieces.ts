// Photos turning into each other piece by piece (specs/templates/shapeshifter).
// Every piece has the old photo on its front and the next one on its back.
// All paths start at the piece's place in the old photo and end at its place
// in the next, so whatever happens on the way, the next photo is whole.
import { stream } from '../random/pcg';
import { add, cross, unit } from '../plan/shape';
import type { Flight, Move, ScenePlan, Vec3 } from '../plan/types';
import { smoothstep } from './camera';

export interface PieceState {
  center: Vec3;
  right: Vec3;
  up: Vec3;
  size: [number, number];
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** v turned by an angle around a unit axis. */
function turn(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = cross(axis, v);
  const d = (axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) * (1 - c);
  return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d];
}

/** The pieces of the photo being left and of the one arriving, at phase u of a move. */
export function swapPieces(plan: ScenePlan, move: Move, flight: Extract<Flight, { kind: 'swap' }>, u: number): { from: PieceState[]; to: PieceState[] } {
  const { columns, rows } = plan.pieces!;
  const a = plan.photos[plan.visits[move.index]!.tile]!;
  const b = plan.photos[plan.visits[move.index + 1]!.tile]!;
  const rng = stream(flight.seed, 'pieces');
  const reach = Math.max(a.width, a.height, b.width, b.height) / 2;
  const [dx, dy] = flight.direction;
  const from: PieceState[] = [];
  const to: PieceState[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      // Always the same number of random values for a piece, whatever the style.
      const [r1, r2, r3, r4] = [rng.next(), rng.next(), rng.next(), rng.next()];
      const fx = (c + 0.5) / columns - 0.5;
      const fy = (r + 0.5) / rows - 0.5;
      const far = Math.hypot(fx, fy) / Math.SQRT1_2; // 0 in the middle, 1 in the corners
      const sweep = (fx * dx + fy * dy) / (Math.abs(dx) + Math.abs(dy)) + 0.5;
      const [delay, length] = {
        flip: [sweep * 0.55, 0.45],
        swirl: [far * 0.2, 0.8],
        burst: [far * 0.1 + r1 * 0.24, 0.66],
        ribbon: [(sweep * 0.88 + r1 * 0.12) * 0.7, 0.3],
      }[flight.style] as [number, number];
      const k = smoothstep(clamp((u - delay) / length));
      const out = Math.sin(Math.PI * k);
      const center: Vec3 = [lerp(fx * a.width, fx * b.width, k), lerp(fy * a.height, fy * b.height, k), 0];
      const size: [number, number] = [lerp(a.width, b.width, k) / columns, lerp(a.height, b.height, k) / rows];
      let axis: Vec3 = [-dy, dx, 0];
      let turns = 1;
      let spin = 0;
      let over = k; // how far the piece has turned over
      let at: Vec3;
      if (flight.style === 'flip') at = add(center, [0, 0, 1], out * 1.3 * Math.max(...size));
      else if (flight.style === 'swirl') {
        // Once around the middle, further out and nearer on the way.
        spin = 2 * Math.PI * k * Math.sign(dx + dy || 1);
        const grow = 1 + 0.35 * out;
        const [s, o] = [Math.sin(spin), Math.cos(spin)];
        at = [(center[0] * o - center[1] * s) * grow, (center[0] * s + center[1] * o) * grow, out * reach * (0.75 - far) * 0.9];
        axis = [Math.cos(spin + r1), Math.sin(spin + r1), 0];
        // They turn over one after another, like the hand of a clock, so that they are never all seen edge-on.
        over = smoothstep(clamp((u - 0.12 - 0.42 * (Math.atan2(fy, fx) / (2 * Math.PI) + 0.5)) / 0.36));
      } else if (flight.style === 'burst') {
        const angle = Math.atan2(fy, fx) + (r2 - 0.5) * 1.2;
        const d = out * reach * (0.2 + 0.6 * r3);
        at = [center[0] + Math.cos(angle) * d, center[1] + Math.sin(angle) * d * 0.7, out * reach * (1.3 * r4 - 0.5)];
        axis = unit([r2 - 0.5, r3 - 0.5, (r4 - 0.5) * 0.4]);
        turns = r1 < 0.5 ? 1 : 3;
      } else {
        // A long ribbon that flies once round and back.
        const w = 2 * Math.PI * k;
        at = [center[0] + reach * 0.34 * Math.sin(w) * dx + reach * 0.2 * (1 - Math.cos(w)) * -dy, center[1] + reach * 0.3 * Math.sin(w) * dy + reach * 0.2 * (1 - Math.cos(w)) * dx, out * reach * (0.22 + 0.2 * Math.sin(w))];
        axis = unit([-dy + (r2 - 0.5) * 0.3, dx + (r3 - 0.5) * 0.3, 0]);
      }
      const z: Vec3 = [0, 0, 1];
      const right = turn([1, 0, 0], z, spin);
      const up = turn([0, 1, 0], z, spin);
      const angle = Math.PI * turns * over;
      from.push({ center: at, right: turn(right, axis, angle), up: turn(up, axis, angle), size });
      to.push({ center: at, right: turn(right, axis, angle - Math.PI * turns), up: turn(up, axis, angle - Math.PI * turns), size });
    }
  return { from, to };
}
