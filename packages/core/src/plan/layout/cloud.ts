// "cloud" layout (specs/templates/point-cloud): one photo at a time, always in
// the same place. On the way to the next it is a cloud of particles.
import { FLAT } from '../shape';
import type { PhotoInfo } from '../types';
import type { Layout } from './layout';
import { layoutNested } from './nested';
import { SIDE } from './size';

export function layoutCloud(route: PhotoInfo[]): Layout {
  return { world: { kind: 'stage', width: SIDE * 3, height: SIDE * 3, shape: FLAT, maxLift: 0 }, photos: layoutNested(route).photos };
}
