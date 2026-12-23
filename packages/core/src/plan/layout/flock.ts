// "flock" layout (specs/templates/flock): creatures that tile the plane, one
// photo in each. Photos come round again until the flock is large enough.
import type { Rng } from '../../random/pcg';
import type { FlockLayout } from '../../template/schema';
import { creatureMesh } from '../creature';
import { FLAT } from '../shape';
import type { PhotoInfo, PlacedPhoto } from '../types';
import type { Layout } from './layout';
import { SIDE, tileSize } from './size';

/** Fewest creatures in a flock. */
const FLOCK = 60;

export function layoutFlock(spec: FlockLayout, photos: PhotoInfo[], aspect: number, rng: Rng): Layout {
  const { half } = creatureMesh(spec.creature);
  // A creature has about the area of a photo.
  const scale = SIDE / Math.sqrt(2 * half[0] * half[1]);
  const [a, b] = [half[0] * scale, half[1] * scale];
  const count = photos.length * Math.ceil(FLOCK / photos.length);

  const reach = Math.ceil(Math.sqrt(count) * 2) + 2;
  const slots: Array<{ x: number; y: number; far: number; scheme: number }> = [];
  for (let i = -reach; i <= reach; i++)
    for (let j = -reach; j <= reach; j++) {
      const [x, y] = [(i + j) * a, (i - j) * b];
      // Every creature differs from all those it touches, as far as there are schemes.
      const scheme = (((i + 2 * j) % spec.schemes.length) + spec.schemes.length) % spec.schemes.length;
      slots.push({ x, y, scheme, far: Math.max(Math.abs(x) / aspect, Math.abs(y)) + 0.15 * Math.hypot(x / aspect, y) + 1e-4 * x + 1e-5 * y });
    }
  slots.sort((p, q) => p.far - q.far);
  slots.length = count;

  // Each slot takes the photo whose other copies are furthest away.
  const left = new Map(photos.map((p) => [p.id, count / photos.length]));
  const placed: Array<{ id: string; x: number; y: number }> = [];
  const order = rng.shuffle(photos);
  const byId = new Map(photos.map((p) => [p.id, p]));
  for (const { x, y } of slots) {
    let best: string | undefined;
    let bestFar = -1;
    for (const { id } of order) {
      if (!left.get(id)) continue;
      const far = Math.min(1e6, ...placed.filter((p) => p.id === id).map((p) => Math.hypot(p.x - x, p.y - y)));
      if (far > bestFar) [best, bestFar] = [id, far];
    }
    left.set(best!, left.get(best!)! - 1);
    placed.push({ id: best!, x, y });
  }

  const planes = placed.map(() => rng.range(-1, 1) * spec.depth);
  // A photo opens in front of the whole flock, raised wings included.
  const front = spec.depth + 2.4;
  const tiles: PlacedPhoto[] = placed.map(({ id, x, y }) => ({
    photoId: id,
    center: [x, y, front],
    right: [1, 0, 0],
    up: [0, 1, 0],
    sheet: [x, y],
    lift: front,
    bend: [0, 0],
    ...tileSize(byId.get(id)!),
    crop: { x: 0, y: 0, width: 1, height: 1 },
  }));
  const at = new Map(tiles.map((t) => [t.photoId, t.sheet]));
  const size = (k: 0 | 1, half: number) => 2 * (Math.max(...tiles.map((t) => Math.abs(t.sheet[k]))) + half);
  return {
    world: { kind: 'sheet', width: size(0, a), height: size(1, b), shape: FLAT, maxLift: front },
    photos: tiles,
    adjacent: (p, q) => {
      const [s, t] = [at.get(p)!, at.get(q)!];
      return Math.abs(s[0] - t[0]) < 2.1 * a && Math.abs(s[1] - t[1]) < 2.1 * b;
    },
    flock: { creature: spec.creature, scale, planes, schemes: spec.schemes, scheme: slots.map((s) => s.scheme), photoColors: spec.photoColors },
  };
}
