import type { Box, Mobile, PlacedPhoto, ScenePlan } from '../types';

/** What a layout decides: the world, and where every photo sits in it. */
export interface Layout {
  world: ScenePlan['world'];
  /** One per photo; or one per visit, in visit order, for layouts built along the route. */
  photos: PlacedPhoto[];
  /** Whether two photos are neighbours. */
  adjacent?: (a: string, b: string) => boolean;
  boxes?: Box[];
  mobiles?: Mobile[];
  flock?: ScenePlan['flock'];
  pieces?: ScenePlan['pieces'];
}
