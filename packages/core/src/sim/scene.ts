// Moves drawn by a template's own code (specs/template-runtime). What the code
// is told about a move: the two photos, where each is at rest, and how long.
import { visibleHeightAt } from '../plan/camera';
import type { Move, ScenePlan, Visit } from '../plan/types';

/** A photo as the template's code sees it at rest. */
export interface ScenePhoto {
  photoId: string;
  /** Where the photo is drawn at rest, in a view whose height is 2 and centre is 0 (x to the right, y up). */
  rect: { x: number; y: number; width: number; height: number };
  /** The part of the image shown, in image coordinates from 0 to 1 (top left is 0, 0). */
  crop: { x: number; y: number; width: number; height: number };
}

export interface SceneMove {
  index: number;
  from: ScenePhoto;
  to: ScenePhoto;
  start: number;
  duration: number;
  /** For anything the template varies from move to move. */
  seed: number;
}

function photoAt(plan: ScenePlan, visit: Visit): ScenePhoto {
  const tile = plan.photos[visit.tile]!;
  const scale = 2 / visibleHeightAt(visit.distance);
  return { photoId: visit.photoId, rect: { x: 0, y: 0, width: tile.width * scale, height: tile.height * scale }, crop: { ...tile.crop } };
}

/** A move of a template whose code draws it, as that code is told about it. */
export function sceneMove(plan: ScenePlan, move: Move): SceneMove | undefined {
  if (move.flight.kind !== 'scene') return undefined;
  return {
    index: move.index,
    from: photoAt(plan, plan.visits[move.index]!),
    to: photoAt(plan, plan.visits[move.index + 1]!),
    start: move.start,
    duration: move.end - move.start,
    seed: move.flight.seed,
  };
}

/** How much of the frame is the template's own picture, at a point of its move: none at the very ends, so they always match the photos at rest. */
export function sceneShare(u: number): number {
  const edge = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  return Math.min(edge(u / SCENE_EDGE), edge((1 - u) / SCENE_EDGE));
}

/** Share of a move, at each end, over which the app blends from the photo at rest to the template's own picture. */
export const SCENE_EDGE = 0.05;
