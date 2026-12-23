// "stage" layout (specs/templates/shapeshifter): one photo at a time, always
// in the same place. Each turns into the next, piece by piece.
import type { StageLayout } from '../../template/schema';
import { FLAT } from '../shape';
import type { PhotoInfo } from '../types';
import type { Layout } from './layout';
import { layoutNested } from './nested';
import { SIDE } from './size';

export function layoutStage(spec: StageLayout, route: PhotoInfo[], aspect: number): Layout {
  return {
    world: { kind: 'stage', width: SIDE * 3, height: SIDE * 3, shape: FLAT, maxLift: 0 },
    photos: layoutNested(route).photos,
    pieces: { columns: Math.max(2, Math.round(spec.pieces * Math.min(1, aspect))), rows: Math.max(2, Math.round(spec.pieces / Math.max(1, aspect))) },
  };
}
