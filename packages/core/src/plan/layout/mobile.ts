// "mobile" layout (specs/templates/mobile): photos hang from a tree of
// wheels. See the change "slides-sound-and-machine" for where it comes from:
// overbalanced wheels, double Ferris wheels and Calder's mobiles.
import type { Rng } from '../../random/pcg';
import type { Template } from '../../template/schema';
import { placeOnMachine } from '../machine';
import { FLAT } from '../shape';
import type { Box, Machine, MachineWheel, PhotoInfo, PlacedPhoto } from '../types';
import type { Layout } from './layout';
import { SIDE, tileSize } from './size';

type MobileSpec = Extract<Template['layout'], { kind: 'mobile' }>;

/** Distance between neighbours on a rim. */
const SPACING = 1.38 * SIDE;
const CRANK = 0.15 * SIDE;
const rimFor = (photos: number) => Math.max(0.85 * SIDE, SPACING / (2 * Math.sin(Math.PI / Math.max(2, photos))));

export function layoutMobile(spec: MobileSpec, photos: PhotoInfo[], videoAspect: number, rng: Rng): Layout {
  const order = rng.shuffle(photos.map((_, i) => i));
  const count = Math.ceil(photos.length / spec.photosPerMobile);
  const groups = Array.from({ length: count }, (_, g) => order.slice(Math.round((g * order.length) / count), Math.round(((g + 1) * order.length) / count)));

  // Wheels in rows, close enough for what hangs from them to mingle.
  const radius = rimFor(Math.max(...groups.map((g) => g.length)));
  const [pitchX, pitchY] = [2 * radius + 1.2 * SIDE, 2 * radius + 1.1 * SIDE];
  const rows = Math.max(1, Math.min(count, Math.round(Math.sqrt((count * pitchX) / (videoAspect * pitchY)))));
  const wheels: MachineWheel[] = [];
  let widest = 0;
  for (let row = 0; row < rows; row++) {
    const first = Math.round((row * count) / rows);
    const last = Math.round(((row + 1) * count) / rows);
    widest = Math.max(widest, last - first);
    for (let i = first; i < last; i++) {
      const tiles = groups[i]!;
      const column = i - first;
      const back = (row + column) % 2;
      wheels.push({
        hub: [
          (column - (last - first - 1) / 2) * pitchX + rng.range(-0.08, 0.08) * pitchX,
          ((rows - 1) / 2 - row) * pitchY + rng.range(-0.1, 0.1) * pitchY,
          -(back * (0.35 + 0.5 * spec.depth) + rng.range(0, 0.45) * spec.depth) * SIDE,
        ],
        radius: Math.min(radius, rimFor(tiles.length)),
        crank: CRANK,
        // Neighbours turn against each other, like gears.
        speed: (back ? 1 : -1) * rng.range(0.55, 0.8),
        angle: rng.range(0, 2 * Math.PI),
        rock: rng.range(0.12, 0.26) * SIDE,
        tiles,
      });
    }
  }
  const deepest = Math.min(...wheels.map((w) => w.hub[2]));
  const machine: Machine = {
    wheels,
    trunk: { top: (rows * pitchY) / 2 + 2.2 * SIDE, bottom: (-rows * pitchY) / 2 - 0.2 * SIDE, z: deepest - 0.4 * SIDE },
    front: 0.85 * SIDE,
    colors: spec.colors ?? ['#d8d2c4', '#d8d2c4', '#d8d2c4', '#d8d2c4'],
    phases: [],
  };
  const placed = photos.map((p): PlacedPhoto => ({ photoId: p.id, center: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], sheet: [0, 0], lift: machine.front, bend: [0, 0], ...tileSize(p), crop: { x: 0, y: 0, width: 1, height: 1 } }));
  placed.forEach((p, i) => Object.assign(p, placeOnMachine(machine, placed, i, 0)));
  const [width, height] = [widest * pitchX, rows * pitchY];
  // A wall behind, for the machine's shadows to fall on.
  const wall: Box = { center: [0, 0, machine.trunk.z - 0.5 * SIDE], right: [1, 0, 0], up: [0, 1, 0], size: [width + 70, height + 70, 0.2], shade: 1, color: '#22303f' };
  return { boxes: [wall], world: { kind: 'sheet', width, height, shape: FLAT, maxLift: machine.front }, photos: placed, machine };
}
