// "packed-plane" layout: all photos as tiles of one connected rectangular
// collage on the plane z = 0 (specs/templates/collage-plane, design Decision 6).
//
// Justified rows: photos are split into rows, and each row is scaled so it
// fills the collage width exactly. Tiles keep their photo's own aspect ratio,
// so nothing is cropped; the row count is chosen so the collage's overall shape
// approaches the video's aspect ratio.
//
// The same collage can be wrapped onto a curved shape. A sphere gets its own
// rows, one band of latitude each, so photos keep their shape on it.
import type { Rng } from '../../random/pcg';
import type { ShapeKind, Template } from '../../template/schema';
import { holdDistance } from '../camera';
import { MAX_SCATTER } from '../fragments';
import { resolveParam } from '../params';
import { bendOf, FLAT, frameAt, pointAt } from '../shape';
import type { PhotoInfo, PlacedPhoto, WorldShape } from '../types';
import type { Layout } from './layout';

/** Collage width in world units; heights follow from the photos. */
export const COLLAGE_WIDTH = 16;

type PackedPlane = Extract<Template['layout'], { kind: 'packed-plane' }>;

/** Splits `aspects` (in order) into `rows` contiguous runs with roughly equal aspect sums, varied by jitter. */
function partition(aspects: number[], rows: number, jitter: number, rng: Rng, capacity?: number[]): number[][] {
  const total = aspects.reduce((s, a) => s + a, 0);
  // Row targets vary by +/- jitter around an equal share (or the row's capacity), then are normalised.
  const shares = Array.from({ length: rows }, (_, r) => (capacity?.[r] ?? 1) * (1 + jitter * (rng.next() * 2 - 1)));
  const shareSum = shares.reduce((s, v) => s + v, 0);
  const result: number[][] = [];
  let i = 0;
  let cumulativeTarget = 0;
  let cumulative = 0;
  for (let r = 0; r < rows; r++) {
    cumulativeTarget += (shares[r]! / shareSum) * total;
    const row: number[] = [];
    const rowsLeft = rows - r - 1;
    while (i < aspects.length) {
      const itemsLeftAfter = aspects.length - i - 1;
      if (row.length > 0 && itemsLeftAfter < rowsLeft) break; // keep at least one photo for each later row
      const a = aspects[i]!;
      const overshootIfTaken = Math.abs(cumulative + a - cumulativeTarget);
      const overshootIfNot = Math.abs(cumulative - cumulativeTarget);
      if (row.length > 0 && r < rows - 1 && overshootIfTaken > overshootIfNot) break;
      row.push(i);
      cumulative += a;
      i++;
    }
    result.push(row);
  }
  return result;
}

interface Flat {
  id: string;
  s: number;
  t: number;
  width: number;
  height: number;
  row: number;
}

const FULL = { x: 0, y: 0, width: 1, height: 1 };

/** Wider than the video, so that a closed shape is about as tall as it is wide. */
const SHAPE_ASPECT: Record<ShapeKind, number> = { flat: 1, arc: 1.5, cylinder: 2.4, tunnel: 2.4, sphere: 1 };

export function layoutPackedPlane(spec: PackedPlane, photos: PhotoInfo[], videoAspect: number, rng: Rng): Layout {
  const order = rng.shuffle(photos);
  const jitter = resolveParam(spec.rowHeightJitter, rng);
  const margin = resolveParam(spec.margin, rng);
  const kind = typeof spec.shape === 'object' ? rng.pick(spec.shape.choices) : (spec.shape ?? 'flat');
  const sheet = kind === 'sphere' ? bands(order, jitter, margin, rng) : rows(order, videoAspect * SHAPE_ASPECT[kind], jitter, margin, rng);

  let shape: WorldShape = FLAT;
  let { tiles, width } = sheet;
  if (kind === 'sphere') shape = { kind, radius: sheet.radius!, closed: true };
  else if (kind !== 'flat') {
    // Inside a curve, the camera needs room to stand back from the largest photo.
    const distance = Math.max(...tiles.map((t) => holdDistance(t, videoAspect, 1)));
    const full = (width + sheet.gap) / (2 * Math.PI);
    const radius = kind === 'arc' ? Math.max(width / Math.PI, distance / 1.2) : kind === 'tunnel' ? Math.max(full, distance / 1.4) : Math.max(full, 1);
    shape = { kind, radius, closed: kind !== 'arc' };
    if (shape.closed) {
      // Spread the photos so that the ring closes.
      const stretch = radius / full;
      tiles = tiles.map((t) => ({ ...t, s: t.s * stretch }));
      width = 2 * Math.PI * radius;
    }
  }

  const averageHeight = tiles.reduce((s, t) => s + t.height, 0) / tiles.length;
  // Pieces of photos float above them.
  const reach = (spec.fragments?.scatter ?? 0) * MAX_SCATTER;
  const depth = (spec.depth ?? 0) * averageHeight;
  const placed: PlacedPhoto[] = tiles.map((t) => {
    const lift = depth > 0 ? rng.range(0, depth) : 0;
    const { right, up } = frameAt(shape, t.s, t.t);
    return { photoId: t.id, center: pointAt(shape, t.s, t.t, lift), right, up, sheet: [t.s, t.t], lift, bend: bendOf(shape), width: t.width, height: t.height, crop: FULL };
  });

  const byId = new Map(tiles.map((t) => [t.id, t]));
  const eps = sheet.gap * 0.5 + 1e-9;
  const adjacent = (a: string, b: string) => {
    const s = byId.get(a);
    const t = byId.get(b);
    if (!s || !t || s === t) return false;
    const apart = Math.abs(s.s - t.s);
    const across = (shape.closed ? Math.min(apart, 2 * Math.PI * shape.radius - apart) : apart) - (s.width + t.width) / 2;
    if (s.row === t.row) return across < sheet.gap * (shape.closed ? 3 : 1) + eps;
    return Math.abs(s.row - t.row) === 1 && across < -1e-6; // overlap across neighbouring rows
  };
  return { world: { kind: 'sheet', width, height: sheet.height, shape, maxLift: Math.max(...placed.map((p) => p.lift + reach * holdDistance(p, videoAspect, 1))) }, photos: placed, adjacent };
}

interface Sheet {
  tiles: Flat[];
  width: number;
  height: number;
  gap: number;
  radius?: number;
}

/** Justified rows filling a rectangle. */
function rows(order: PhotoInfo[], aspect: number, jitter: number, margin: number, rng: Rng): Sheet {
  const aspects = order.map((p) => p.width / p.height);
  const totalAspect = aspects.reduce((s, a) => s + a, 0);
  const count = Math.min(order.length, Math.max(1, Math.round(Math.sqrt(totalAspect / aspect))));
  const W = COLLAGE_WIDTH;
  const gap = margin * (W / (totalAspect / count));
  const tiles: Flat[] = [];
  let y = 0; // top edge of the current row, growing downwards
  partition(aspects, count, jitter, rng).forEach((run, r) => {
    const aspectSum = run.reduce((s, k) => s + aspects[k]!, 0);
    const h = (W - gap * (run.length - 1)) / aspectSum;
    let x = 0;
    for (const k of run) {
      const w = aspects[k]! * h;
      tiles.push({ id: order[k]!.id, s: x + w / 2 - W / 2, t: -(y + h / 2), width: w, height: h, row: r });
      x += w + gap;
    }
    y += h + gap;
  });
  const H = y - gap;
  // Centre the collage on the origin, with +t up.
  return { tiles: tiles.map((t) => ({ ...t, t: t.t + H / 2 })), width: W, height: H, gap };
}

/** Latitude a sphere's photos stay within, in radians: nearer the poles, rings get too small. */
const MAX_LATITUDE = (62 * Math.PI) / 180;
const BAND_HEIGHT = 2.6;

/** Rings of photos around a sphere. */
function bands(order: PhotoInfo[], jitter: number, margin: number, rng: Rng): Sheet {
  const aspects = order.map((p) => p.width / p.height);
  const total = aspects.reduce((s, a) => s + a, 0);
  for (let count = 1; ; count++) {
    const band = Math.min((2 * MAX_LATITUDE) / count, 0.75);
    const latitudes = Array.from({ length: count }, (_, r) => ((count - 1) / 2 - r) * band);
    // Length of each ring at its edge nearest the pole, in band heights.
    const capacity = latitudes.map((l) => (2 * Math.PI * Math.cos(Math.abs(l) + band / 2)) / band);
    if (capacity.reduce((s, c) => s + c, 0) < total * (1.02 + margin) && count < order.length) continue;
    const radius = BAND_HEIGHT / band;
    const gap = margin * BAND_HEIGHT;
    // The height at which each ring's photos fill it; of several ways to share the photos out, the one that leaves them largest.
    const heightsOf = (runs: number[][]) => runs.map((run, r) => Math.min(BAND_HEIGHT - gap, (capacity[r]! * BAND_HEIGHT - gap * run.length) / run.reduce((s, k) => s + aspects[k]!, 0)));
    let runs: number[][] = [];
    let heights = [0];
    for (let i = 0; i < 40; i++) {
      const candidate = partition(aspects, count, Math.max(0.1, jitter), rng, capacity);
      const h = heightsOf(candidate);
      if (Math.min(...h) > Math.min(...heights)) [runs, heights] = [candidate, h];
    }
    const tiles: Flat[] = [];
    runs.forEach((run, r) => {
      const ring = 2 * Math.PI * radius * Math.cos(latitudes[r]!);
      const height = heights[r]!;
      const spare = (ring - run.reduce((s, k) => s + aspects[k]! * height, 0)) / run.length;
      let x = rng.range(0, ring);
      for (const k of run) {
        const w = aspects[k]! * height;
        // s is measured along the equator.
        let s = ((x + w / 2) / ring) * 2 * Math.PI * radius;
        s -= Math.round(s / (2 * Math.PI * radius)) * 2 * Math.PI * radius;
        tiles.push({ id: order[k]!.id, s, t: latitudes[r]! * radius, width: w, height, row: r });
        x += w + spare;
      }
    });
    return { tiles, width: 2 * Math.PI * radius, height: count * BAND_HEIGHT, gap, radius };
  }
}
