// "nested" layout (specs/templates/infinite-zoom): every photo lies inside
// another. Each visit has its own tile at the same size; how one sits inside
// the other is part of the move between them, so the zoom can go on for ever
// without running out of numeric precision.
import { FLAT } from '../shape';
import type { PhotoInfo, PlacedPhoto } from '../types';
import type { Layout } from './layout';
import { SIDE, tileSize } from './size';

export function layoutNested(route: PhotoInfo[]): Layout {
  const photos: PlacedPhoto[] = route.map((p) => {
    return {
      photoId: p.id,
      center: [0, 0, 0],
      right: [1, 0, 0],
      up: [0, 1, 0],
      sheet: [0, 0],
      lift: 0,
      bend: [0, 0],
      ...tileSize(p),
      crop: { x: 0, y: 0, width: 1, height: 1 },
    };
  });
  return { world: { kind: 'nested', width: SIDE, height: SIDE, shape: FLAT, maxLift: 0 }, photos };
}
