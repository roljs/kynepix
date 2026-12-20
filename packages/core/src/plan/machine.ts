// The machine photos hang from (specs/templates/mobile): a tree of turning
// wheels. This says where its wheels and hooks are at any phase; the planner
// uses it to know where each photo is when the camera gets there, and the
// simulator to move everything.
import type { Machine, MachineWheel, PlacedPhoto, Vec3, VisitPlace } from './types';

/** Length of the thread a photo hangs from. */
const THREAD = 0.32;
/** How far in front of its wheel a photo hangs, clear of the spokes when it turns about its thread. */
const CLEAR = 0.8;
/** Turns of a crank for each turn of its wheel, the other way round. */
const CRANK_PACE = 2.3;

/** A wheel's centre: it rocks on its branch, against its neighbours. */
export function hubAt(wheel: MachineWheel, phase: number): Vec3 {
  const [x, y, z] = wheel.hub;
  return [x, y + wheel.rock * Math.sin(0.6 * phase + wheel.angle), z];
}

/** Where the `k`th crank of a wheel sits on the rim, and where the photo's thread is tied to it. */
export function hookAt(wheel: MachineWheel, k: number, phase: number): { rim: Vec3; hook: Vec3 } {
  const [x, y, z] = hubAt(wheel, phase);
  const a = wheel.angle + wheel.speed * phase + (2 * Math.PI * k) / wheel.tiles.length;
  const rim: Vec3 = [x + wheel.radius * Math.cos(a), y + wheel.radius * Math.sin(a), z];
  const b = -CRANK_PACE * wheel.speed * phase + 2.4 * k;
  return { rim, hook: [rim[0] + wheel.crank * Math.cos(b), rim[1] + wheel.crank * Math.sin(b), z + CLEAR + 0.2 * (k % 2)] };
}

/** Distance from the hook to the photo's centre. */
export const dropOf = (photo: PlacedPhoto) => THREAD + photo.height / 2;

/** Where the camera finds a photo that is visited at this phase: below its hook, drawn forward of everything else. */
export function placeOnMachine(machine: Machine, photos: PlacedPhoto[], tile: number, phase: number): VisitPlace {
  for (const wheel of machine.wheels) {
    const k = wheel.tiles.indexOf(tile);
    if (k < 0) continue;
    const { hook } = hookAt(wheel, k, phase);
    const y = hook[1] - dropOf(photos[tile]!);
    return { center: [hook[0], y, machine.front], sheet: [hook[0], y], lift: machine.front };
  }
  throw new RangeError(`photo ${tile} hangs from no wheel`);
}
