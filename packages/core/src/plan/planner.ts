// The scene planner (specs/scene-planning): template + photos + seed (+ music)
// -> a deterministic ScenePlan. Each concern draws from its own random stream:
//   layout, order, timing, surface       from the project seed
//   move/<i>, motion/<i>                  from the move's override seed, if any
import { stream } from '../random/pcg';
import type { Template } from '../template/schema';
import { flightKey, holdKey, VERTICAL_FOV_DEG } from './camera';
import { layoutPackedPlane, type PlaneLayout } from './layout/packedPlane';
import { buildVisitOrder } from './order';
import { resolveParam } from './params';
import { buildTimeline, checkTiming, energyAt, planDuration, visitCount } from './timing';
import type { AspectRatio, CameraKey, Move, MotionEvent, PlanInputs, PlanResult, ScenePlan } from './types';

export const MIN_PHOTOS = 5;
export const MAX_PHOTOS = 100;

const ASPECTS: Record<AspectRatio, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1 };

export function aspectValue(aspect: AspectRatio): number {
  return ASPECTS[aspect];
}

/** Rounds every number in a plan to 6 decimals, so serialised plans are stable and readable. */
function roundDeep<T>(value: T): T {
  if (typeof value === 'number') return (Math.round(value * 1e6) / 1e6 + 0) as T; // + 0 turns -0 into 0
  if (Array.isArray(value)) return value.map(roundDeep) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = roundDeep(v);
    return out as T;
  }
  return value;
}

function layoutFor(template: Template, inputs: PlanInputs): PlaneLayout {
  const rng = stream(inputs.seed, 'layout');
  switch (template.layout.kind) {
    case 'packed-plane':
      return layoutPackedPlane(template.layout, inputs.photos, aspectValue(inputs.aspect), rng);
  }
}

/** Generates the scene plan, or a timing warning when the video is too short and short holds were not allowed. */
export function generatePlan(template: Template, inputs: PlanInputs): PlanResult {
  const n = inputs.photos.length;
  if (n < MIN_PHOTOS || n > MAX_PHOTOS) throw new RangeError(`a video needs ${MIN_PHOTOS} to ${MAX_PHOTOS} photos, got ${n}`);
  if (n < template.photoCount.min || n > template.photoCount.max) {
    throw new RangeError(`template "${template.id}" supports ${template.photoCount.min} to ${template.photoCount.max} photos, got ${n}`);
  }
  if (new Set(inputs.photos.map((p) => p.id)).size !== n) throw new RangeError('photo ids must be unique');

  const duration = planDuration(template, inputs.length, inputs.music);
  const warning = checkTiming(template, n, duration, Boolean(inputs.music));
  if (warning && !inputs.allowShortHolds) return { ok: false, warning };

  const aspect = aspectValue(inputs.aspect);
  const layout = layoutFor(template, inputs);
  const tileById = new Map(layout.photos.map((p) => [p.photoId, p]));
  const choreo = template.choreography;

  const visits = visitCount(template, n, duration);
  const order = buildVisitOrder(inputs.photos, visits, stream(inputs.seed, 'order'), {
    order: choreo.order,
    pinnedFirst: inputs.pinnedFirst,
    pinnedLast: inputs.pinnedLast,
    adjacent: layout.adjacent,
    maxAdjacentFraction: choreo.maxAdjacentFraction,
  });
  const timeline = buildTimeline(template, visits, duration, stream(inputs.seed, 'timing'), {
    music: inputs.music,
    allowShortHolds: inputs.allowShortHolds,
  });

  const surfaceRng = stream(inputs.seed, 'surface');
  const tierName = inputs.quality ?? 'high';
  const tier = template.quality[tierName];
  const moveSeeds = { ...(inputs.moveSeeds ?? {}) };

  const cameraKeys: CameraKey[] = [];
  const moves: Move[] = [];
  const visitList = order.map((photoId, i) => ({ photoId, ...timeline.slots[i]! }));

  visitList.forEach((visit, i) => {
    const tile = tileById.get(visit.photoId)!;
    const startKey = holdKey(visit.holdStart, tile, aspect, choreo.holdFill);
    const endKey = holdKey(visit.holdEnd, tile, aspect, choreo.holdFill);
    if (i > 0) {
      const prev = cameraKeys[cameraKeys.length - 1]!;
      const moveSeed = moveSeeds[i - 1] ?? inputs.seed;
      const shapeRng = stream(moveSeed, `move/${i - 1}`);
      const shape = {
        pullBack: resolveParam(choreo.flight.pullBack, shapeRng),
        arcHeight: resolveParam(choreo.flight.arcHeight, shapeRng),
        roll: resolveParam(choreo.flight.roll, shapeRng),
      };
      const overshoot = resolveParam(choreo.flight.overshoot, shapeRng);
      cameraKeys.push(flightKey((prev.t + startKey.t) / 2, prev, startKey, shape));

      const fromTile = tileById.get(visitList[i - 1]!.photoId)!;
      const motion = pickMotion(template, stream(moveSeed, `motion/${i - 1}`), fromTile.center, tile.center, layout, energyAt(inputs.music, prev.t));
      moves.push({
        index: i - 1,
        fromPhotoId: visitList[i - 1]!.photoId,
        toPhotoId: visit.photoId,
        start: prev.t,
        end: startKey.t,
        overshoot,
        motion,
        onBeat: timeline.onBeat[i - 1] ?? false,
      });
    }
    cameraKeys.push(startKey, endKey);
  });

  const plan: ScenePlan = {
    planFormat: 1,
    templateId: template.id,
    templateVersion: template.version,
    seed: inputs.seed,
    moveSeeds,
    aspect: inputs.aspect,
    duration,
    quality: tierName,
    surface: {
      resolution: tier.surfaceResolution,
      shadows: tier.shadows,
      stiffness: resolveParam(template.motion.stiffness, surfaceRng),
      damping: resolveParam(template.motion.damping, surfaceRng),
    },
    camera: { verticalFovDeg: VERTICAL_FOV_DEG },
    world: layout.world,
    photos: layout.photos,
    visits: visitList,
    moves,
    cameraKeys,
    music: { used: Boolean(inputs.music), beatSynced: Boolean(inputs.music?.beatReliable && timeline.onBeat.some(Boolean)) },
  };
  return { ok: true, plan: roundDeep(plan) };
}

function pickMotion(
  template: Template,
  rng: ReturnType<typeof stream>,
  from: [number, number, number],
  to: [number, number, number],
  layout: PlaneLayout,
  energy: number,
): MotionEvent {
  const entry = rng.weighted(template.motion.palette, (e) => e.weight);
  const { min, max } = template.motion.energyResponse;
  const base = resolveParam(entry.strength, rng);
  const frequency = entry.frequency === undefined ? 3 : resolveParam(entry.frequency, rng);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const origin: [number, number] = [
    rng.range(-layout.world.width / 2, layout.world.width / 2),
    rng.range(-layout.world.height / 2, layout.world.height / 2),
  ];
  const polarity = rng.next() < 0.5 ? 1 : -1;
  return {
    kind: entry.kind,
    strength: base * (min + (max - min) * energy),
    frequency,
    direction: [dx / len, dy / len],
    origin,
    polarity,
  };
}
