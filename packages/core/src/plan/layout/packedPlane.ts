// "packed-plane" layout: all photos as tiles of one connected rectangular
// collage on the plane z = 0 (specs/templates/collage-plane, design Decision 6).
//
// Justified rows: photos are split into rows, and each row is scaled so it
// fills the collage width exactly. Tiles keep their photo's own aspect ratio,
// so nothing is cropped; the row count is chosen so the collage's overall shape
// approaches the video's aspect ratio.
import type { Rng } from '../../random/pcg';
import type { Template } from '../../template/schema';
import { resolveParam } from '../params';
import type { PhotoInfo, PlacedPhoto } from '../types';

/** Collage width in world units; heights follow from the photos. */
export const COLLAGE_WIDTH = 16;

export interface PlaneLayout {
  world: { kind: 'plane'; width: number; height: number };
  photos: PlacedPhoto[];
  /** Whether two tiles share an edge (side by side, or touching across rows). */
  adjacent: (a: string, b: string) => boolean;
}

type PackedPlane = Extract<Template['layout'], { kind: 'packed-plane' }>;

/** Splits `aspects` (in order) into `rows` contiguous runs with roughly equal aspect sums, varied by jitter. */
function partition(aspects: number[], rows: number, jitter: number, rng: Rng): number[][] {
  const total = aspects.reduce((s, a) => s + a, 0);
  // Row targets vary by +/- jitter around an equal share, then are normalised.
  const shares = Array.from({ length: rows }, () => 1 + jitter * (rng.next() * 2 - 1));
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

export function layoutPackedPlane(spec: PackedPlane, photos: PhotoInfo[], videoAspect: number, rng: Rng): PlaneLayout {
  const order = rng.shuffle(photos);
  const aspects = order.map((p) => p.width / p.height);
  const totalAspect = aspects.reduce((s, a) => s + a, 0);
  const rows = Math.min(order.length, Math.max(1, Math.round(Math.sqrt(totalAspect / videoAspect))));
  const jitter = resolveParam(spec.rowHeightJitter, rng);
  const marginFraction = resolveParam(spec.margin, rng);

  const W = COLLAGE_WIDTH;
  const gap = marginFraction * (W / (totalAspect / rows));
  const runs = partition(aspects, rows, jitter, rng);

  const tiles: { photo: PhotoInfo; x0: number; x1: number; y0: number; y1: number; row: number }[] = [];
  let y = 0; // top edge of the current row, growing downwards
  runs.forEach((run, r) => {
    const aspectSum = run.reduce((s, k) => s + aspects[k]!, 0);
    const h = (W - gap * (run.length - 1)) / aspectSum;
    let x = 0;
    for (const k of run) {
      const w = aspects[k]! * h;
      tiles.push({ photo: order[k]!, x0: x, x1: x + w, y0: y, y1: y + h, row: r });
      x += w + gap;
    }
    y += h + gap;
  });
  const H = y - gap;

  const placed: PlacedPhoto[] = tiles.map((t) => ({
    photoId: t.photo.id,
    // Centre the collage on the origin, with +y up.
    center: [(t.x0 + t.x1) / 2 - W / 2, H / 2 - (t.y0 + t.y1) / 2, 0],
    width: t.x1 - t.x0,
    height: t.y1 - t.y0,
    crop: { x: 0, y: 0, width: 1, height: 1 },
  }));

  const byId = new Map(tiles.map((t) => [t.photo.id, t]));
  const eps = gap * 0.5 + 1e-9;
  const adjacent = (a: string, b: string) => {
    const s = byId.get(a);
    const t = byId.get(b);
    if (!s || !t || s === t) return false;
    if (s.row === t.row) return Math.abs(s.x1 + gap - t.x0) < eps || Math.abs(t.x1 + gap - s.x0) < eps;
    if (Math.abs(s.row - t.row) !== 1) return false;
    return Math.min(s.x1, t.x1) - Math.max(s.x0, t.x0) > 1e-6; // horizontal overlap across neighbouring rows
  };

  return { world: { kind: 'plane', width: W, height: H }, photos: placed, adjacent };
}
