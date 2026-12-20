// The scene planner (specs/scene-planning): template + photos + seed (+ music)
// -> a deterministic ScenePlan. Each concern draws from its own random stream:
//   layout, order, timing, loops, surface from the project seed
//   move/<i>, motion/<i>                  from the move's override seed, if any
import { musicGain } from '../music/fade';
import { stream } from '../random/pcg';
import type { CloudLayout, Template } from '../template/schema';
import { applySettings, type SettingValues } from '../template/settings';
import { aspectValue, holdDistance, VERTICAL_FOV_DEG } from './camera';
import { layoutCloud } from './layout/cloud';
import { layoutFlock } from './layout/flock';
import type { Layout } from './layout/layout';
import { layoutMobile } from './layout/mobile';
import { layoutNested } from './layout/nested';
import { layoutPackedPlane } from './layout/packedPlane';
import { layoutStage } from './layout/stage';
import { layoutStairs } from './layout/stairs';
import { placeOnMachine } from './machine';
import { MAX_PHOTOS, MIN_PHOTOS } from './limits';
import { buildMusicTimeline, MUSIC_MIN_HOLD, onsetsOf, pulsesOf } from './musicTiming';
import { buildVisitOrder } from './order';
import { soundEvents } from './sounds';
import { resolveParam } from './params';
import { buildTimeline, checkTiming, planDuration, SLIDE_MIN_HOLD, visitCount } from './timing';
import { alongSheet, unit } from './shape';
import type { Flight, Machine, Move, MotionEvent, PhotoInfo, PlacedPhoto, PlanInputs, PlanResult, Reaction, ScenePlan, Visit } from './types';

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

/** Layouts built along the route: every visit has its own place. */
const ALONG_ROUTE = new Set<Template['layout']['kind']>(['stairs', 'nested', 'stage', 'cloud', 'scene']);

function layoutFor(template: Template, inputs: PlanInputs, route: PhotoInfo[]): Layout {
  const rng = stream(inputs.seed, 'layout');
  const aspect = aspectValue(inputs.aspect);
  switch (template.layout.kind) {
    case 'packed-plane':
      return layoutPackedPlane(template.layout, inputs.photos, aspect, rng);
    case 'mobile':
      return layoutMobile(template.layout, inputs.photos, aspect, rng);
    case 'stairs':
      return layoutStairs(template.layout, route, rng);
    case 'nested':
      return layoutNested(route);
    case 'flock':
      return layoutFlock(template.layout, inputs.photos, aspect, rng);
    case 'stage':
      return layoutStage(template.layout, route, aspect);
    case 'cloud':
    case 'scene':
      return layoutCloud(route);
  }
}

/** Flights that loop around the collage take this much longer. */
const LOOP_PACE = 1.8;

/** The template with the user's time on each photo in place of its own. Music that sets the pace only needs photos to stay long enough to be seen. */
function withHold(template: Template, { holdSeconds }: PlanInputs, paced: boolean): Template {
  if (paced) return { ...template, timing: { ...template.timing, minHold: Math.min(template.timing.minHold, MUSIC_MIN_HOLD) } };
  if (holdSeconds === undefined) return template;
  return { ...template, timing: { ...template.timing, minHold: holdSeconds, hold: holdSeconds } };
}

/** How many pixels of the photo around it a photo has grown over by the time it fills the frame. */
const PIXEL_GROWTH = 24;

/** Generates the scene plan, or a timing warning when the video is too short and short holds were not allowed. */
export function generatePlan(source: Template, given: PlanInputs, settings?: SettingValues): PlanResult {
  /** The music, if it sets the pace. */
  const pacer = given.fitMusic === false ? undefined : given.music;
  const template = withHold(applySettings(source, settings), given, pacer !== undefined);
  const n = given.photos.length;
  if (n < MIN_PHOTOS || n > MAX_PHOTOS) throw new RangeError(`a video needs ${MIN_PHOTOS} to ${MAX_PHOTOS} photos, got ${n}`);
  if (n < template.photoCount.min || n > template.photoCount.max) {
    throw new RangeError(`template "${template.id}" supports ${template.photoCount.min} to ${template.photoCount.max} photos, got ${n}`);
  }
  // Slides are photos that are shown once, at the ends.
  const { opening, closing } = given.slides ?? {};
  const slides = [opening, closing].filter((s) => s !== undefined);
  const inputs: PlanInputs = { ...given, photos: [...given.photos, ...slides] };
  const total = n + slides.length;
  if (new Set(inputs.photos.map((p) => p.id)).size !== total) throw new RangeError('photo ids must be unique');
  const slideHolds = { ...(opening && { firstHold: SLIDE_MIN_HOLD }), ...(closing && { lastHold: SLIDE_MIN_HOLD }) };
  const slideTime = slides.length * Math.max(0, SLIDE_MIN_HOLD - template.timing.minHold);

  const duration = planDuration(template, total, inputs.length, pacer, slideTime);
  const warning = checkTiming(template, total, duration, pacer !== undefined, slideTime);
  if (warning && !inputs.allowShortHolds) return { ok: false, warning };

  const aspect = aspectValue(inputs.aspect);
  const choreo = template.choreography;
  // Which flights loop is part of the timing, so re-rolling one move cannot shift the others.
  const loopRng = stream(inputs.seed, 'loops');
  const loops: boolean[] = [];
  const loopsAt = (i: number) => {
    while (loops.length <= i) loops.push(loopRng.next() < (choreo.flight.loops ?? 0));
    return loops[i]!;
  };
  const paceAt = (i: number) => (loopsAt(i) ? LOOP_PACE : 1);
  const timingRng = stream(inputs.seed, 'timing');
  const musical = pacer && buildMusicTimeline(template, total, pacer, timingRng, paceAt, slideHolds);
  const visits = musical ? musical.slots.length : pacer ? total : visitCount(template, total, duration);
  const orderWith = (adjacent: Layout['adjacent']) => {
    const middle = buildVisitOrder(given.photos, visits - slides.length, stream(inputs.seed, 'order'), {
      order: inputs.order ?? choreo.order,
      pinnedFirst: inputs.pinnedFirst,
      pinnedLast: inputs.pinnedLast,
      adjacent,
      maxAdjacentFraction: choreo.maxAdjacentFraction,
    });
    return [...(opening ? [opening.id] : []), ...middle, ...(closing ? [closing.id] : [])];
  };
  const infoById = new Map(inputs.photos.map((p) => [p.id, p]));
  const alongRoute = ALONG_ROUTE.has(template.layout.kind);
  let order = alongRoute ? orderWith(undefined) : [];
  const layout = layoutFor(
    template,
    inputs,
    order.map((id) => infoById.get(id)!),
  );
  if (!alongRoute) order = orderWith(layout.adjacent);

  const timeline =
    musical ??
    buildTimeline(template, visits, duration, stream(inputs.seed, 'timing'), {
      music: pacer,
      allowShortHolds: inputs.allowShortHolds,
      ...slideHolds,
      pace: Array.from({ length: visits - 1 }, (_, i) => paceAt(i)),
    });

  const surfaceRng = stream(inputs.seed, 'surface');
  const tierName = inputs.quality ?? 'high';
  const tier = template.quality[tierName];
  const moveSeeds = { ...(inputs.moveSeeds ?? {}) };

  const tileIndex = new Map(layout.photos.map((p, i) => [p.photoId, i]));
  const visitList = order.map((photoId, i): Visit => {
    const tile = alongRoute ? i : tileIndex.get(photoId)!;
    return { photoId, tile, distance: holdDistance(layout.photos[tile]!, aspect, choreo.holdFill), ...timeline.slots[i]!, ...(photoId === opening?.id || photoId === closing?.id ? { slide: true as const } : {}) };
  });

  // A machine runs on through the video, so each visit finds its photo somewhere else.
  let { machine } = layout;
  if (machine) machine = runMachine(template, machine, layout.photos, visitList);
  const placeOf = (v: Visit): PlacedPhoto => ({ ...layout.photos[v.tile]!, ...v.place });
  const reaction: Reaction = inputs.reaction ?? { style: 'lean', strength: 1 };

  const moves: Move[] = visitList.slice(1).map((visit, i) => {
    const prev = visitList[i]!;
    const moveSeed = moveSeeds[i] ?? inputs.seed;
    const rng = stream(moveSeed, `move/${i}`);
    const from = placeOf(prev);
    const to = placeOf(visit);
    const flight = planFlight(template, layout, from, to, infoById, prev.distance, visit.distance, loopsAt(i), rng);
    const overshoot = resolveParam(choreo.flight.overshoot, rng);
    const motion = pickMotion(template, stream(moveSeed, `motion/${i}`), from.sheet, to.sheet, layout);
    return { index: i, fromPhotoId: prev.photoId, toPhotoId: visit.photoId, start: prev.holdEnd, end: visit.holdStart, overshoot, flight, motion, onBeat: timeline.onBeat[i] ?? false };
  });

  const fragments = template.layout.kind === 'packed-plane' ? template.layout.fragments : undefined;
  const plan: ScenePlan = {
    planFormat: 2,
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
    boxes: layout.boxes ?? [],
    ...(machine ? { machine } : {}),
    ...(fragments ? { fragments: { ...fragments, seed: inputs.seed } } : {}),
    ...(layout.pieces ? { pieces: layout.pieces } : {}),
    ...(layout.flock ? { flock: layout.flock } : {}),
    ...(template.layout.kind === 'cloud' ? { cloud: cloudOf(template.layout) } : {}),
    ...(template.layout.kind === 'scene' ? { scene: { name: template.layout.scene, params: template.layout.params } } : {}),
    ...(template.sounds?.length ? { sounds: soundEvents(template.sounds, visitList, moves, inputs.music, duration) } : {}),
    visits: visitList,
    moves,
    music: { used: Boolean(inputs.music), beatSynced: Boolean(pacer?.beatReliable && timeline.onBeat.some(Boolean)), ...(inputs.music && inputs.reacts !== false ? soundOf(inputs.music, inputs.musicFade, reaction, duration) : {}) },
  };
  return { ok: true, plan: roundDeep(plan) };
}

/** Seconds by which a song and a video may differ and still count as equally long. */
const SAME_LENGTH = 0.001;

/** What the picture reacts to over the whole video: the song, cut or repeated as it is heard, and quieter where the soundtrack fades. */
function soundOf(music: NonNullable<PlanInputs['music']>, fade: PlanInputs['musicFade'], reaction: Reaction, duration: number): Partial<ScenePlan['music']> {
  const gain = (t: number) => musicGain(fade, duration, t);
  const same = Math.abs(duration - music.duration) < SAME_LENGTH;
  const laps = same ? 1 : Math.ceil(duration / music.duration - 1e-6);
  const { levels } = music;
  // Without a steady beat, whatever stands out in the sound.
  const once = music.beatReliable ? pulsesOf(music) : levels ? onsetsOf(levels) : [];
  const pulses = same ? once : Array.from({ length: laps }, (_, lap) => once.map(([t, s]): [number, number] => [t + lap * music.duration, s])).flat().filter(([t]) => t < duration);
  const heard = (range: number[], rate: number) => (same ? range : Array.from({ length: Math.ceil(duration * rate) + 1 }, (_, i) => range[Math.min(range.length - 1, Math.round(((i / rate) % music.duration) * rate))] ?? 0));
  return {
    reaction,
    ...(pulses.length ? { pulses: pulses.map(([t, s]): [number, number] => [t, s * gain(t)]) } : {}),
    // Only where they are used: there are many.
    ...(levels && (reaction.style === 'levels' || reaction.style === 'mix') ? { levels: { rate: levels.rate, ranges: levels.ranges.map((r) => heard(r, levels.rate).map((x, i) => x * gain(i / levels.rate))) } } : {}),
  };
}

/** Runs the machine during every move, and notes where each visit finds its photo. */
function runMachine(template: Template, machine: Machine, photos: PlacedPhoto[], visits: Visit[]): Machine {
  let phase = 0;
  const phases = visits.map((v, i) => {
    const before = visits[i - 1];
    if (before) phase += (v.holdStart - before.holdEnd) * usualEnergy(template) * (template.motion.intensity ?? 1);
    v.place = placeOnMachine(machine, photos, v.tile, phase);
    return phase;
  });
  return { ...machine, phases };
}

/** What a cloud is like, for the plan. How the camera moves is in the flights. */
const cloudOf = ({ density, lifetime, lifetimeVariance, grain, forces, blur }: CloudLayout): NonNullable<ScenePlan['cloud']> => ({ density, lifetime, lifetimeVariance, grain, forces, blur });

/** Chooses how the camera flies from one photo to the next. */
function planFlight(template: Template, layout: Layout, from: PlacedPhoto, to: PlacedPhoto, infoById: ReadonlyMap<string, PhotoInfo>, fromDistance: number, toDistance: number, loop: boolean, rng: ReturnType<typeof stream>): Flight {
  const spec = template.choreography.flight;
  const { shape, width, height, maxLift } = layout.world;
  if (template.layout.kind === 'nested') {
    const { direction, scale, twist } = template.layout;
    const outer = direction === 'in' ? from : to;
    const inner = direction === 'in' ? to : from;
    const s = scale === 'pixel' ? 0 : resolveParam(scale, rng);
    const [x, y] = [rng.range(-1, 1), rng.range(-1, 1)];
    const angle = rng.range(-twist, twist);
    if (scale === 'pixel') {
      const { width: columns, height: rows } = infoById.get(outer.photoId)!;
      const pixel = outer.width / columns;
      const one = pixel / Math.max(inner.width, inner.height);
      // The middle of a pixel, where the photo is not about to end.
      const middle = (k: number, count: number, size: number) => ((Math.floor((0.5 + k * 0.36) * count) + 0.5) / count - 0.5) * size;
      return { kind: 'dive', direction, scale: Math.min(0.3, one * PIXEL_GROWTH), center: [middle(x, columns, outer.width), -middle(y, rows, outer.height)], twist: angle, pixel: { scale: one, columns, rows } };
    }
    // Anywhere inside the outer photo, clear of its edges.
    const room = (o: number, i: number) => Math.max(0, (o * 0.88 - i * s) / 2);
    return { kind: 'dive', direction, scale: s, center: [x * room(outer.width, inner.width), y * room(outer.height, inner.height)], twist: angle };
  }
  if (template.layout.kind === 'stage') {
    const { style, orbit } = template.layout;
    const direction = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const);
    return {
      kind: 'swap',
      style: typeof style === 'string' ? style : rng.pick(style.choices),
      direction: [...direction],
      pullBack: resolveParam(spec.pullBack, rng),
      orbit: [rng.range(0.5, 1) * orbit * (rng.next() < 0.5 ? -1 : 1), rng.range(-0.5, 0.5) * orbit],
      roll: resolveParam(spec.roll, rng),
      seed: Math.floor(rng.next() * 2 ** 32),
    };
  }
  if (template.layout.kind === 'scene') return { kind: 'scene', seed: Math.floor(rng.next() * 2 ** 31) };
  if (template.layout.kind === 'cloud') {
    const { orbit } = template.layout;
    // Mostly across the picture, and somewhat towards the viewer.
    const heading = rng.range(-0.5, 0.5) + (rng.next() < 0.5 ? Math.PI : 0);
    const side = rng.next() < 0.5 ? -1 : 1;
    return {
      kind: 'cloud',
      pullBack: resolveParam(spec.pullBack, rng),
      orbit: [side * rng.range(0.6, 1) * orbit, rng.range(-0.35, 0.5) * orbit],
      roll: resolveParam(spec.roll, rng),
      wind: unit([Math.cos(heading), Math.sin(heading) * 0.7 + 0.1, rng.range(0.1, 0.45)]),
      turn: rng.next() < 0.5 ? 1 : -1,
      axis: unit([rng.range(-0.5, 0.5), rng.range(0.1, 0.7), 1]),
      seed: Math.floor(rng.next() * 2 ** 20),
    };
  }
  const pullBack = resolveParam(spec.pullBack, rng);
  const arcHeight = resolveParam(spec.arcHeight, rng);
  const roll = resolveParam(spec.roll, rng);
  const tilt = spec.tilt === undefined ? 0 : resolveParam(spec.tilt, rng);
  const longWay = loop && shape.closed;
  if (loop && !longWay)
    return {
      kind: 'loop',
      side: shape.kind === 'arc' ? rng.pick(['left', 'right'] as const) : rng.pick(['down', 'up', 'down', 'left', 'right'] as const),
      radius: 1.1 * Math.hypot(width, height) + maxLift,
    };

  const travel = Math.hypot(alongSheet(shape, from.sheet[0], to.sheet[0], longWay), to.sheet[1] - from.sheet[1]);
  const rest = Math.max(from.lift + fromDistance, to.lift + toDistance);
  const rise = Math.max(fromDistance, toDistance) * (pullBack - 1) + arcHeight * Math.min(travel, 16);
  // Clear of everything that stands out from the sheet.
  let h = Math.max(rest + rise * (spec.height ?? 1), maxLift > 0 ? maxLift + 0.5 * Math.min(fromDistance, toDistance) : 0);
  // Inside a tunnel the camera stays near the middle.
  if (shape.kind === 'tunnel') h = Math.min(h, Math.max(rest, shape.radius * 1.25));
  return { kind: 'sheet', height: h, roll, tilt, longWay };
}

/** Moves are equally strong in loud and quiet passages: halfway through the template's range. */
const usualEnergy = ({ motion: { energyResponse } }: Template) => (energyResponse.min + energyResponse.max) / 2;

function pickMotion(template: Template, rng: ReturnType<typeof stream>, from: [number, number], to: [number, number], layout: Layout): MotionEvent {
  const entry = rng.weighted(template.motion.palette, (e) => e.weight);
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
  return { kind: entry.kind, strength: base * usualEnergy(template) * (template.motion.intensity ?? 1), frequency, direction: [dx / len, dy / len], origin, polarity };
}
