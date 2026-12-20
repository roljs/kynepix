// "stairs" layout (specs/templates/endless-stairs): a spiral staircase around
// a tower that never ends. Each visit gets the next place along it, so the
// camera always climbs, even when photos come round again.
import type { Rng } from '../../random/pcg';
import type { Template } from '../../template/schema';
import { frameAt, pointAt } from '../shape';
import type { Box, PhotoInfo, PlacedPhoto, Vec3, WorldShape } from '../types';
import type { Layout } from './layout';
import { SIDE, tileSize } from './size';

type StairsSpec = Extract<Template['layout'], { kind: 'stairs' }>;

/** Steps between one photo and the next. */
const STEPS = 4;
const STEP_DEPTH = 1.1;

export function layoutStairs(spec: StairsSpec, route: PhotoInfo[], rng: Rng): Layout {
  const spacing = SIDE * 1.55;
  const radius = (spec.photosPerTurn * spacing) / (2 * Math.PI);
  const shape: WorldShape = { kind: 'cylinder', radius, closed: false };
  // One turn must climb clear of the photos below.
  const rise = Math.max(spec.steepness * SIDE, (SIDE * 2.1) / spec.photosPerTurn) * (spec.direction === 'up' ? 1 : -1);
  let quarter = 0;
  const photos: PlacedPhoto[] = route.map((p, k) => {
    if (spec.gravity === 'turning' && k > 0 && rng.next() < 0.6) quarter += rng.next() < 0.5 ? 1 : -1;
    const s = k * spacing;
    const t = k * rise;
    const { right, up } = frameAt(shape, s, t);
    const angle = (quarter * Math.PI) / 2;
    const turn = (x: Vec3, y: Vec3, c: number, d: number): Vec3 => [x[0] * c + y[0] * d, x[1] * c + y[1] * d, x[2] * c + y[2] * d];
    return {
      photoId: p.id,
      center: pointAt(shape, s, t, 0),
      right: turn(right, up, Math.cos(angle), Math.sin(angle)),
      up: turn(right, up, -Math.sin(angle), Math.cos(angle)),
      sheet: [s, t],
      lift: 0,
      bend: [0, 0],
      ...tileSize(p),
      crop: { x: 0, y: 0, width: 1, height: 1 },
    };
  });

  // Steps run under the photos, and a little beyond both ends.
  const boxes: Box[] = [];
  for (let i = -2 * STEPS; i < (route.length + 1) * STEPS; i++) {
    const s = ((i + 0.5) / STEPS) * spacing - spacing / 2;
    const t = ((i + 0.5) / STEPS - 0.5) * rise - SIDE * 0.78 - Math.abs(rise) / 2;
    const { right, up } = frameAt(shape, s, t);
    boxes.push({ center: pointAt(shape, s, t, STEP_DEPTH / 2 - 0.35), right, up, size: [(spacing / STEPS) * 1.02, Math.max(0.12, Math.abs(rise) / STEPS), STEP_DEPTH], shade: 0.72 });
  }
  const last = route.length - 1;
  return { world: { kind: 'sheet', width: last * spacing + SIDE, height: last * Math.abs(rise) + SIDE, shape, maxLift: 0 }, photos, boxes };
}
