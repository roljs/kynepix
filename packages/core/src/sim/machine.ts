// The machine in motion (specs/templates/mobile): its trunk winds, its
// branches rock, wheels turn within wheels, and balls roll along their spokes
// as in an overbalanced "perpetual motion" wheel.
import { cross } from '../plan/shape';
import { dropOf, hookAt, hubAt } from '../plan/machine';
import type { Box, Machine, MachineWheel, ScenePlan, Vec3 } from '../plan/types';
import { phaseOf, smoothstep } from './camera';
import type { TileState } from './tiles';

/** Changes a tile after it was placed; `free` is 0 for a held photo. */
export type TileReaction = (tile: TileState, index: number, free: number) => TileState;

const SPOKE_PARTS = 4;
const THREAD = 0.016;

/** How far the machine has run at time t. It rests during holds. */
export function machinePhase(plan: ScenePlan, machine: Machine, t: number): number {
  const { phases } = machine;
  let i = 0;
  while (i < plan.moves.length && plan.moves[i]!.end <= t) i++;
  const move = plan.moves[i];
  if (!move || t <= move.start) return phases[i]!;
  return phases[i]! + (phases[i + 1]! - phases[i]!) * smoothstep(phaseOf(move, t));
}

/** A thin round rod from a to b. */
function rod(a: Vec3, b: Vec3, thickness: number, color: string): Box {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...d) || 1e-6;
  const up: Vec3 = [d[0] / length, d[1] / length, d[2] / length];
  const side = cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const n = Math.hypot(...side);
  return { center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], right: [side[0] / n, side[1] / n, side[2] / n], up, size: [thickness, length, thickness], shade: 1, shape: 'rod', color };
}

const ball = (center: Vec3, size: number, color: string): Box => ({ center, right: [1, 0, 0], up: [0, 1, 0], size: [size, size, size], shade: 1, shape: 'ball', color });
/** A ring facing the viewer. */
const ring = (center: Vec3, radius: number, color: string): Box => ({ center, right: [1, 0, 0], up: [0, 1, 0], size: [radius, radius, radius], shade: 1, shape: 'ring', color });

export function machineAt(plan: ScenePlan, machine: Machine, phase: number, flat: ReadonlyMap<number, number>, react?: TileReaction): { tiles: TileState[]; boxes: Box[] } {
  const tiles: TileState[] = new Array(plan.photos.length);
  const boxes = [...plan.boxes, ...orrery(plan, machine, phase), ...trunk(machine, phase)];
  for (const wheel of machine.wheels) {
    boxes.push(...branch(machine, wheel, phase), ...wheelParts(machine, wheel, phase));
    wheel.tiles.forEach((index, k) => {
      const photo = plan.photos[index]!;
      const held = flat.get(index) ?? 0;
      const free = 1 - held;
      const { rim, hook } = hookAt(wheel, k, phase);
      // Swings on its thread and turns about it, less and less as it comes to rest.
      const lean = free * 0.15 * Math.sin(1.4 * phase + 2.4 * index);
      const yaw = free * 0.42 * Math.sin(0.9 * phase + 1.7 * index);
      const [c, s] = [Math.cos(lean), Math.sin(lean)];
      const drop = dropOf(photo);
      const up: Vec3 = [-s, c, 0];
      let tile: TileState = {
        center: [hook[0] + s * drop, hook[1] - c * drop, hook[2] + (machine.front - hook[2]) * held],
        right: [c * Math.cos(yaw), s * Math.cos(yaw), -Math.sin(yaw)],
        up,
        scale: 1,
        visible: true,
      };
      if (react) tile = react(tile, index, free);
      tiles[index] = tile;
      const half = (photo.height / 2) * tile.scale;
      const top: Vec3 = [tile.center[0] + tile.up[0] * half, tile.center[1] + tile.up[1] * half, tile.center[2] + tile.up[2] * half];
      const [frame, , accent] = machine.colors as [string, string, string, string];
      boxes.push(ring(rim, wheel.crank, accent), rod(rim, hook, 0.07, frame), ball(hook, 0.2, accent), rod(hook, top, THREAD, frame));
    });
  }
  return { tiles, boxes };
}

/** Behind everything, planets with moons go around the trunk on wide orbits, the outer ones slower. */
function orrery(plan: ScenePlan, { trunk: { z }, colors }: Machine, phase: number): Box[] {
  const out: Box[] = [];
  const reach = Math.hypot(plan.world.width, plan.world.height) / 2;
  const count = Math.max(2, Math.round(reach / 3.4));
  for (let i = 0; i < count; i++) {
    const r = (reach * (i + 1)) / count;
    const at: Vec3 = [0, 0, z - 0.25];
    out.push({ ...ring(at, r, colors[i % 2]!), shape: 'hoop' });
    const planets = 2 + i;
    for (let j = 0; j < planets; j++) {
      const a = (i % 2 ? 1 : -1) * phase * 0.5 * Math.sqrt(3.4 / r) + (2 * Math.PI * j) / planets + i;
      const planet: Vec3 = [r * Math.cos(a), r * Math.sin(a), at[2]];
      const size = 0.42 + 0.3 * ((i * 0.618 + j * 0.382) % 1);
      const m = 1.6 * phase + 2 * j;
      out.push(ball(planet, size, colors[(i + j) % 4]!), ring(planet, size * 0.95, colors[0]!), ball([planet[0] + size * 0.95 * Math.cos(m), planet[1] + size * 0.95 * Math.sin(m), planet[2]], 0.16, colors[3]!));
    }
  }
  return out;
}

/** Two strands winding around each other: they seem to climb for ever. */
function trunk({ trunk: { top, bottom, z }, colors }: Machine, phase: number): Box[] {
  const out: Box[] = [rod([0, bottom, z], [0, top, z], 0.1, colors[0]!)];
  const steps = Math.ceil((top - bottom) / 0.26);
  const at = (strand: number, i: number): Vec3 => {
    const y = bottom + ((top - bottom) * i) / steps;
    // Wider at the foot, as a tree.
    const r = 0.34 + 0.22 * (1 - i / steps) ** 2;
    const a = 1.9 * y + 1.5 * phase + Math.PI * strand;
    return [r * Math.cos(a), y, z + r * Math.sin(a)];
  };
  for (const strand of [0, 1]) for (let i = 0; i < steps; i++) out.push(rod(at(strand, i), at(strand, i + 1), 0.13, colors[strand ? 1 : 0]!));
  return out;
}

/** A curved branch from the trunk to a wheel, rocking with it. */
function branch(machine: Machine, wheel: MachineWheel, phase: number): Box[] {
  const hub = hubAt(wheel, phase);
  const { z } = machine.trunk;
  const [x, y] = hub;
  const from: Vec3 = [0, wheel.hub[1] - 0.3 * Math.abs(x) - 0.4, z];
  const bend: Vec3 = [x * 0.55, y + 0.9 + 0.12 * Math.abs(x), z + 0.1];
  const at = (u: number): Vec3 => [0, 1, 2].map((k) => (1 - u) ** 2 * from[k]! + 2 * u * (1 - u) * bend[k]! + u * u * (k === 2 ? z + 0.2 : hub[k]!)) as Vec3;
  const parts = 8;
  const out: Box[] = [];
  for (let i = 0; i < parts; i++) out.push(rod(at(i / parts), at((i + 1) / parts), 0.17 - 0.09 * (i / parts), machine.colors[0]!));
  // Balls running out along the branch, one after the other.
  for (let i = 0; i < 3; i++) {
    const u = (((i + 0.35 * phase) / 3) % 1 + 1) % 1;
    const [a, b, c] = at(u);
    out.push(ball([a, b + 0.14, c], 0.24 * Math.sin(Math.PI * u) ** 0.5, machine.colors[3]!));
  }
  // The axle.
  out.push(rod(at(1), [x, y, hub[2] + 0.1], 0.12, machine.colors[0]!));
  return out;
}

function wheelParts({ colors }: Machine, wheel: MachineWheel, phase: number): Box[] {
  const [frame, spokeColor, accent, ballColor] = colors as [string, string, string, string];
  const hub = hubAt(wheel, phase);
  const R = wheel.radius;
  const turned = wheel.angle + wheel.speed * phase;
  const way = Math.sign(wheel.speed);
  const at = (a: number, r: number, dz = 0): Vec3 => [hub[0] + r * Math.cos(a), hub[1] + r * Math.sin(a), hub[2] + dz];
  const out: Box[] = [ring(hub, R, frame), ball([hub[0], hub[1], hub[2] + 0.1], 0.5, accent), ball([hub[0], hub[1], hub[2] + 0.3], 0.22, ballColor)];

  // Curved spokes. On the falling side their balls roll to the rim, on the rising side back to the hub.
  const spokes = Math.max(6, wheel.tiles.length * 2);
  const curve = (j: number, f: number) => turned + (2 * Math.PI * j) / spokes - way * 1.1 * (1 - f) ** 1.5;
  for (let j = 0; j < spokes; j++) {
    for (let i = 0; i < SPOKE_PARTS; i++) {
      const [f, g] = [0.1 + (0.9 * i) / SPOKE_PARTS, 0.1 + (0.9 * (i + 1)) / SPOKE_PARTS];
      out.push(rod(at(curve(j, f), f * R), at(curve(j, g), g * R), 0.06, spokeColor));
    }
    const f = 0.64 - way * 0.26 * Math.cos(curve(j, 0.64));
    out.push(ball(at(curve(j, f), f * R, 0.1), 0.26, ballColor));
  }

  // A smaller wheel inside turns the other way, and faster.
  const inner = 0.46 * R;
  const against = -1.9 * wheel.speed * phase;
  out.push(ring([hub[0], hub[1], hub[2] + 0.16], inner, accent));
  for (let j = 0; j < 3; j++) out.push(rod(at(against + (Math.PI * j) / 3, inner, 0.16), at(against + (Math.PI * j) / 3 + Math.PI, inner, 0.16), 0.05, accent));
  for (let j = 0; j < 6; j++) out.push(ball(at(against + (Math.PI * j) / 3, inner, 0.16), 0.2, accent));
  return out;
}
