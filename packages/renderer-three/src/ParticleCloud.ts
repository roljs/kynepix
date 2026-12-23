// A photo coming apart into particles that drift and settle as the next photo
// (specs/templates/point-cloud).
//
// The way TouchDesigner builds particle systems: a feedback loop on the
// graphics card. Two textures hold every particle's place, age, velocity and
// generation; each step reads them, adds up the forces and writes the next
// ones: velocity += force / mass x dt, place += velocity x dt. Steps have a
// fixed length (CLOUD_STEP), so a frame does not depend on the frames drawn
// before it; going back runs the move again from its start.
//
// What is left of the old photo, and what there is of the new one, is drawn
// as the photo itself: a grain takes over exactly where a cell disappears.
import { CLOUD_STEP, CLOUD_TIMES, cloudGrid, cloudParticles, turbulence, type CloudState, type PlacedPhoto, type ScenePlan, type Vec3 } from '@kynepix/core';
import { abs, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, Discard, dot, exp, float, floor, Fn, hash, If, instanceIndex, ivec2, length, log2, max, min, mix, outputStruct, positionGeometry, pow, screenCoordinate, sin, smoothstep, sqrt, step, texture as textureNode, texture3D, textureLoad, uniform, uv, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';

// Three.js has no usable types for composed shader nodes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** One of the two photos: its place and picture. */
export interface CloudPhoto {
  photo: PlacedPhoto;
  map: THREE.Texture;
  /** Colour the picture is multiplied by. */
  tint: THREE.ColorRepresentation;
}

/** Points along each side of the cube of turbulent air. */
const AIR = 64;
/** Pixels along each side of the picture of the cloud's shadow, and how much of the cloud it covers (in half photos). */
const SHADE = 256;
const SHADE_REACH = 2.2;
/** Depths the shadow is kept for, along the light. */
const BANDS = [1.05, 0.35, -0.35, -1.05] as const;
/** Fewer than this look empty, whatever the settings. */
const MIN_PARTICLES = 3000;
/** Seconds the shutter is open for. */
const SHUTTER = 1 / 100;
/** Pixels down the picture of the haze: dust too fine to be seen as grains, and the glow of the light in it. */
const HAZE = 270;
const LUMA = [0.2126, 0.7152, 0.0722] as const;

let airTexture: THREE.Data3DTexture | undefined;

/** The turbulent air: made once, and used by every cloud. */
function air(): THREE.Data3DTexture {
  if (!airTexture) {
    const half = Uint16Array.from(turbulence(AIR, 1), THREE.DataUtils.toHalfFloat);
    airTexture = new THREE.Data3DTexture(half, AIR, AIR, AIR);
    airTexture.type = THREE.HalfFloatType;
    airTexture.minFilter = airTexture.magFilter = THREE.LinearFilter;
    airTexture.wrapS = airTexture.wrapT = airTexture.wrapR = THREE.RepeatWrapping;
    airTexture.needsUpdate = true;
  }
  return airTexture;
}

const airSample = (at: N): N => (texture3D(air(), at) as N).level(0);

/** What the shaders need to know about one of the photos. */
class Side {
  readonly size = uniform(new THREE.Vector2(1, 1)) as N;
  private readonly crop = uniform(new THREE.Vector4(0, 0, 1, 1)) as N;
  private readonly tint = uniform(new THREE.Color(1, 1, 1)) as N;
  private readonly pixels = uniform(1) as N;
  private readonly map: N;

  constructor(blank: THREE.Texture) {
    this.map = textureNode(blank, uv());
  }

  set({ photo, map, tint }: CloudPhoto, reach: number) {
    this.size.value.set(photo.width / reach, photo.height / reach);
    this.crop.value.set(photo.crop.x, photo.crop.y, photo.crop.width, photo.crop.height);
    this.tint.value.set(tint);
    this.pixels.value = ((map.image as { width?: number } | null)?.width ?? 1) * photo.crop.width;
    this.map.value = map;
  }

  /** Where a point of the photo (0..1, up) is in its picture. */
  private at(p: N): N {
    return vec2(this.crop.x.add(p.x.mul(this.crop.z)), this.crop.y.add(p.y.oneMinus().mul(this.crop.w)));
  }

  color(p: N): N {
    return this.map.sample(this.at(p)).rgb.mul(this.tint);
  }

  /** The photo's mean colour over a cell of the grid. */
  cell(p: N, columns: N): N {
    const level = max(log2(this.pixels.div(columns)), 0);
    return this.map.sample(this.at(p)).level(level).rgb.mul(this.tint);
  }

  home(p: N): N {
    return vec3(p.sub(0.5).mul(this.size), 0);
  }
}

export class ParticleCloud {
  /** Everything that is drawn: both photos and the particles. */
  readonly group = new THREE.Group();

  private count = 0;
  private states: [THREE.RenderTarget, THREE.RenderTarget] | undefined;
  private shade: THREE.RenderTarget | undefined;
  private readonly shadeScene = new THREE.Scene();
  private haze: THREE.RenderTarget | undefined;
  private readonly hazeScene = new THREE.Scene();
  private readonly shadeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stepper: THREE.QuadMesh | undefined;
  private meshes: THREE.Mesh[] = [];
  private disposables: Array<{ dispose(): void }> = [];
  /** The move being simulated, and how many steps of it are done. */
  private running: string | undefined;
  private steps = 0;
  private latest = 0;

  private readonly from: Side;
  private readonly to: Side;
  private readonly place: N;
  private readonly motion: N;
  private readonly shadow: N;
  private readonly glow: N;
  private readonly grid = uniform(new THREE.Vector2(1, 1)) as N;
  private readonly width = uniform(1, 'uint') as N;
  private readonly reach = uniform(1) as N;
  /** Seconds into the move: of the frame, and of the step being made or last made. */
  private readonly time = uniform(0) as N;
  private readonly now = uniform(0) as N;
  private readonly duration = uniform(1) as N;
  private readonly seed = uniform(0) as N;
  private readonly wind = uniform(new THREE.Vector3(1, 0, 0)) as N;
  private readonly axis = uniform(new THREE.Vector3(0, 0, 1)) as N;
  private readonly turn = uniform(1) as N;
  private readonly lifetime = uniform(new THREE.Vector2(4, 0.5)) as N;
  private readonly forces = { turbulence: uniform(1) as N, eddies: uniform(1) as N, wind: uniform(1) as N, vortex: uniform(1) as N, gravity: uniform(0) as N, mass: uniform(1) as N };
  private readonly grain = uniform(1) as N;
  private readonly blur = uniform(1) as N;
  private readonly focus = uniform(1) as N;
  /** The height of the frame at distance 1, and of one pixel. */
  private readonly slope = uniform(1) as N;
  private readonly pixel = uniform(0.001) as N;
  private readonly light = { right: uniform(new THREE.Vector3(1, 0, 0)) as N, up: uniform(new THREE.Vector3(0, 1, 0)) as N, to: uniform(new THREE.Vector3(0, 0, 1)) as N };

  /** light: where the light comes from (unit vector), as seen from the photo. */
  constructor(
    private readonly blank: THREE.Texture,
    light: THREE.Vector3,
  ) {
    this.group.visible = false;
    this.from = new Side(blank);
    this.to = new Side(blank);
    this.place = textureNode(blank);
    this.motion = textureNode(blank);
    this.shadow = textureNode(blank, uv());
    this.glow = textureNode(blank, uv());
    this.light.to.value.copy(light);
    this.light.right.value.crossVectors(new THREE.Vector3(0, 1, 0), light).normalize();
    this.light.up.value.crossVectors(light, this.light.right.value);
  }

  /** scale: share of the plan's particles to draw, for devices that cannot draw them all. */
  /** scale: the share of the particles to have. precise: whether full precision textures can be drawn into. */
  setPlan(plan: ScenePlan, scale = 1, precise = true) {
    this.running = undefined;
    this.group.visible = false;
    const { cloud } = plan;
    if (!cloud) return this.clear();
    this.lifetime.value.set(cloud.lifetime, cloud.lifetimeVariance);
    for (const key of Object.keys(this.forces) as Array<keyof typeof this.forces>) this.forces[key].value = cloud.forces[key];
    this.grain.value = cloud.grain;
    this.blur.value = cloud.blur;
    const count = Math.max(MIN_PARTICLES, Math.round(cloudParticles(plan) * scale));
    if (count !== this.count) {
      this.clear();
      this.build(count, precise);
    }
  }

  // ---- Shared by the simulation and the drawing ----------------------------

  /** The middle of a particle's cell on the photo. Above 1: a particle too many. */
  private cellOf(id: N): N {
    const columns = this.grid.x.toUint();
    return vec2(id.mod(columns).toFloat().add(0.5), id.div(columns).toFloat().add(0.5)).div(this.grid);
  }

  private random(id: N, salt: number | N): N {
    const apart = typeof salt === 'number' ? Math.round(salt * 1_000_003) : salt.toUint().mul(1_000_003);
    return hash(id.add(apart));
  }

  private idOf(cell: N): N {
    const at = floor(cell.mul(this.grid)) as N;
    return at.y.mul(this.grid.x).add(at.x).toUint();
  }

  /** Large patches, 0..1, that differ from move to move. */
  private patches(cell: N, scale: number, salt: number): N {
    return clamp(airSample(vec3(cell.mul(this.from.size).mul(scale), this.seed.mul(0.137).add(salt))).x.mul(0.26).add(0.5), 0, 1);
  }

  /** Downwind parts of the photo first, in patches, with a ragged edge. */
  private releaseAt(cell: N, id: N): N {
    const along = dot(cell.sub(0.5), this.wind.xy).div(max(abs(this.wind.x).add(abs(this.wind.y)), 0.01)).add(0.5);
    const front = along.oneMinus().mul(0.5).add(this.patches(cell, 0.21, 0.1).mul(0.28)).add(this.patches(cell, 0.9, 0.4).mul(0.14)).add(this.random(id, 1).mul(0.08));
    const [a, b] = CLOUD_TIMES.release;
    return this.duration.mul(front.mul(b - a).add(a));
  }

  private landAt(cell: N, id: N): N {
    const order = this.patches(cell, 0.25, 0.7).mul(0.55).add(pow(this.random(id, 2), 1.4).mul(0.45));
    const [a, b] = CLOUD_TIMES.land;
    return this.duration.mul(order.mul(b - a).add(a));
  }

  /** The bit of the old photo a particle of this generation came from. */
  private sourceOf(id: N, generation: N, cell: N): N {
    const other = vec2(this.random(id, generation.add(20)), this.random(id, generation.add(220)));
    return mix(cell, floor(other.mul(this.grid)).add(0.5).div(this.grid), step(0.5, generation));
  }

  private lifeOf(id: N, generation: N): N {
    return max(this.lifetime.x.mul(this.random(id, generation.add(420)).mul(2).sub(1).mul(this.lifetime.y).add(1)), 0.1);
  }

  private load(map: N, id: N): N {
    return textureLoad(map, ivec2(id.mod(this.width).toInt(), id.div(this.width).toInt()));
  }

  // ---- One step of the simulation ------------------------------------------

  /** Velocity of the air at a place, in half photos per second. */
  private airAt(x: N, t: N): N {
    const { turbulence: strength, eddies, wind, vortex } = this.forces;
    // Large eddies carry smaller ones, which carry smaller ones still. They all change as they pass.
    const wave = (scale: number, drift: Vec3) => airSample(x.mul(float(scale).div(eddies)).add(vec3(...drift).mul(t)).add(this.seed.mul(0.0731))).xyz;
    const swirls = wave(0.2, [0.013, -0.02, 0.031]).add(wave(0.71, [-0.05, 0.034, 0.06]).mul(0.42)).add(wave(2.3, [0.11, 0.09, -0.12]).mul(0.16));
    const gust = airSample(vec3(t.mul(0.08), this.seed.mul(0.31), 0.5)).x.mul(0.3).add(1);
    const away = length(x);
    const spin = (cross(this.axis, x) as N).mul(this.turn).mul(exp(away.mul(away).mul(-0.55))).mul(vortex).mul(1.25);
    // Nothing is lost far from the photo: the air turns back.
    const back = x.mul(smoothstep(1.1, 2.4, away)).mul(-0.45);
    return swirls.mul(strength).mul(0.44).add(this.wind.mul(gust).mul(wind).mul(0.42)).add(spin).add(back);
  }

  private makeStep(): THREE.NodeMaterial {
    const dt = CLOUD_STEP;
    const material = new THREE.NodeMaterial();
    const place = varProperty('nextPlace');
    const motion = varProperty('nextMotion');
    const run = Fn(() => {
      const t = this.now;
      const id = (screenCoordinate as N).y.floor().toUint().mul(this.width).add((screenCoordinate as N).x.floor().toUint()).toVar();
      const cell = this.cellOf(id).toVar();
      const release = this.releaseAt(cell, id).toVar();
      const land = this.landAt(cell, id).toVar();
      const gather = this.duration.mul(CLOUD_TIMES.gather);
      const home = this.to.home(cell).toVar();
      place.assign(vec4(this.from.home(cell), 0));
      motion.assign(vec4(0));
      If(t.greaterThanEqual(release), () => {
        const before = this.load(this.place, id).toVar();
        const moving = this.load(this.motion, id).toVar();
        const x = before.xyz.toVar();
        const v = moving.xyz.toVar();
        const age = before.w.toVar();
        const generation = abs(moving.w).toVar() as N;
        /** 1: born in the air, not of the old photo. */
        const born = step(moving.w, -0.5).toVar() as N;
        const light = dot(this.from.cell(cell, this.grid.x), vec3(...LUMA)).toVar() as N;
        If(age.lessThanEqual(0), () => {
          // Lifted off the photo: bright grains are thrown further towards the viewer.
          const spread = vec3(this.random(id, 3), this.random(id, 4), this.random(id, 5)).sub(0.5);
          x.assign(this.from.home(cell));
          v.assign(spread.mul(0.22).add(vec3(0, 0, sqrt(light).mul(0.5).add(0.06))));
          generation.assign(0);
          born.assign(0);
        });
        age.addAssign(dt);

        // Past its lifetime, a particle is born again: from the old photo while that lasts, then in the air that passed it.
        const start = land.sub(gather).toVar();
        // It happens in clusters that wander, so some wait for a while.
        const cluster = this.patches(cell, 0.8, 0.2).add(sin(t.mul(2.1).add(this.random(id, 11).mul(1.5))).mul(0.12));
        If(age.greaterThan(this.lifeOf(id, generation)).and(t.lessThan(start.sub(0.15))).and(cluster.greaterThan(0.4)), () => {
          generation.addAssign(1);
          const source = this.sourceOf(id, generation, cell).toVar();
          const solid = this.releaseAt(source, this.idOf(source)).greaterThan(t.add(0.1));
          age.assign(dt);
          If(solid, () => {
            born.assign(0);
            x.assign(this.from.home(source));
            v.assign(vec3(0, 0, 0.25));
          }).Else(() => {
            // First in the old photo's colours, later in the next one's.
            born.assign(step(this.duration.mul(this.random(id, generation.add(1220)).mul(0.2).add(0.34)), t));
            const origin = mix(this.from.home(source), home, born).toVar();
            const way = vec3(this.random(id, generation.add(620)), this.random(id, generation.add(820)), this.random(id, generation.add(1020))).sub(0.5);
            x.assign(origin.add(this.airAt(origin, t).mul(0.6)).add(way.mul(0.14)));
            v.assign(this.airAt(x, t));
          });
        });

        // Drawn to its place in the next photo, the air losing its hold on it.
        const q = clamp(t.sub(start).div(gather), 0, 1).toVar() as N;
        const hold = smoothstep(0, 0.35, age).mul(q.oneMinus().pow(2)).toVar() as N;

        // The air drags the grain along: harder the faster it passes, and heavy grains less.
        const mass = this.forces.mass.mul(pow(float(2), this.random(id, 6).mul(2.4).sub(1.2))).mul(float(1.3).sub(light.mul(0.6))).toVar();
        const past = this.airAt(x, t).sub(v).toVar();
        const drag = length(past).mul(3).add(2).div(mass);
        v.addAssign(past.mul((exp(drag.mul(hold).mul(-dt)) as N).oneMinus()));
        v.y.subAssign(this.forces.gravity.mul(hold).mul(2.2 * dt));

        // The steering that takes a body to a place at a given time, and at rest there, with the least force.
        const left = max(land.sub(t), dt * 6).toVar() as N;
        const steer = home.sub(x).mul(6).div(left.mul(left)).sub(v.mul(4).div(left));
        v.addAssign(steer.mul(smoothstep(0, 0.22, q)).mul(dt));
        x.addAssign(v.mul(dt));

        place.assign(vec4(x, age));
        motion.assign(vec4(v, generation.mul(born.mul(-2).add(1))));
      });
      return place;
    });
    material.fragmentNode = outputStruct(run(), motion) as N;
    material.depthTest = material.depthWrite = false;
    material.blending = THREE.NoBlending;
    return material;
  }

  // ---- Drawing -------------------------------------------------------------

  /** A particle as it is at the time of the frame. */
  private particle(id: N) {
    const t = this.time;
    const cell = this.cellOf(id).toVar() as N;
    const release = this.releaseAt(cell, id).toVar() as N;
    const land = this.landAt(cell, id).toVar() as N;
    const place = this.load(this.place, id).toVar() as N;
    const motion = this.load(this.motion, id).toVar() as N;
    const generation = (abs(motion.w) as N).toVar();
    const last = land.sub(t);
    // 0 while it is still a bit of a photo, 1 when it is a grain on its own.
    const loose = smoothstep(0, 0.4, t.sub(release)).mul(smoothstep(0, 0.5, last)).toVar() as N;
    const arrived = float(1).sub(smoothstep(0, 0.12, last));
    const x = mix(place.xyz.add(motion.xyz.mul(t.sub(this.now))), this.to.home(cell), arrived).toVar() as N;
    const q = clamp(t.sub(land).div(this.duration.mul(CLOUD_TIMES.gather)).add(1), 0, 1).toVar() as N;
    // It fades in when it is born and out when it dies, unless it is on its way to the next photo.
    const life = this.lifeOf(id, generation).toVar();
    const fade = min(life.mul(0.3), 0.6).toVar() as N;
    const young = mix(smoothstep(0, fade, place.w), float(1), step(generation, 0.5)) as N;
    const alive = young.mul(float(1).sub(smoothstep(life.sub(fade), life, place.w)));
    const shown = mix(alive, float(1), smoothstep(0, 0.3, q)).toVar() as N;
    const there = t.greaterThanEqual(release).and(t.lessThan(land)).and(cell.y.lessThan(1));
    // Many small grains and a few large ones.
    const coarse = pow(this.random(id, 7), 4).mul(1.7).add(0.5);
    const own = mix(this.from.size, this.to.size, step(0.5, t.div(this.duration))).div(this.grid).mul(0.5).toVar() as N;
    const mean = own.x.add(own.y).mul(0.56);
    const radius = mix(mean, mean.mul(this.grain).mul(coarse), loose).mul(shown).toVar() as N;
    return { cell, x, v: motion.xyz as N, generation, born: step(motion.w, -0.5) as N, q, loose, shown, there, radius, own };
  }

  /** How much light reaches a place through the cloud. */
  private lit(x: N): N {
    const at = vec2(dot(x, this.light.right), dot(x, this.light.up)).div(SHADE_REACH) as N;
    const bands = this.shadow.sample(vec2(at.x.mul(0.5).add(0.5), at.y.mul(-0.5).add(0.5))).level(0);
    const depth = dot(x, this.light.to);
    const before = clamp(vec4(...BANDS).sub(depth).div(0.7).add(0.35), 0, 1);
    return exp(dot(bands, before).mul(-0.85));
  }

  /** Draws the light each particle takes away at its depth, seen from the light. */
  private makeShade(): THREE.NodeMaterial {
    const material = new THREE.NodeMaterial();
    const amount = varyingProperty('vec4', 'vAmount') as N;
    const corner = varyingProperty('vec2', 'vCorner') as N;
    const spread = (SHADE_REACH / SHADE) * 3;
    material.vertexNode = Fn(() => {
      const p = this.particle(instanceIndex);
      const depth = dot(p.x, this.light.to);
      const share = clamp((abs(vec4(...BANDS).sub(depth)) as N).div(0.7).oneMinus(), 0, 1) as N;
      // Beyond the outermost depths everything counts as the outermost.
      const ends = vec4(step(BANDS[0], depth), 0, 0, step(depth, BANDS[3]));
      // The part of the light's way that the grain covers.
      const area = p.radius.mul(p.radius).div(spread * spread * 0.5);
      amount.assign(max(share, ends).mul(area).mul(p.loose));
      corner.assign(positionGeometry.xy);
      const at = vec2(dot(p.x, this.light.right), dot(p.x, this.light.up)).div(SHADE_REACH);
      const clip = vec4(at.add(positionGeometry.xy.mul(spread / SHADE_REACH)), 0.5, 1);
      return p.there.select(clip, vec4(2, 2, 2, 1));
    })() as N;
    material.fragmentNode = amount.mul(max(dot(corner, corner).oneMinus(), 0));
    return adding(material);
  }

  /** The colour of a grain in the light that reaches it. */
  private colorOf(id: N, p: ReturnType<ParticleCloud['particle']>): N {
    // The colour it left with turns into the colour it will have.
    const fresh = this.to.cell(p.cell, this.grid.x).toVar();
    const old = this.from.cell(this.sourceOf(id, p.generation, p.cell), this.grid.x);
    const own = mix(old, fresh, max(p.born, smoothstep(0.05, 0.75, p.q))).toVar() as N;
    // Light thins out in the cloud, and bounces between its grains.
    const reached = this.lit(p.x).toVar() as N;
    const bright = dot(own, vec3(...LUMA)).toVar() as N;
    const bounced = mix(bright.mul(vec3(0.8, 0.92, 1.15)), own, 0.8) as N;
    const lit = own.mul(reached.mul(1.2)).add(bounced.mul(0.3));
    // Now and then a facet of a tumbling grain catches the light.
    const facet = sin(this.time.mul(this.random(id, 8).mul(7).add(1.5)).add(this.random(id, 9).mul(6.28)));
    const glint = pow(max(facet, 0), 30).mul(step(0.9, this.random(id, 10))).mul(reached) as N;
    const spark = own.mul(2.2).add(vec3(1, 0.96, 0.9).mul(sqrt(bright)).mul(0.45));
    return mix(own, lit.add(spark.mul(glint)), p.loose);
  }

  /** Adds up the light of all grains as soft spots on a small picture. */
  private makeHaze(): THREE.NodeMaterial {
    const material = new THREE.NodeMaterial();
    const color = varyingProperty('vec3', 'vHazeColor') as N;
    const corner = varyingProperty('vec2', 'vHazeCorner') as N;
    material.vertexNode = Fn(() => {
      const id = instanceIndex as N;
      const p = this.particle(id);
      const center = cameraViewMatrix.mul(vec4(p.x.mul(this.reach), 1)).xyz.toVar() as N;
      const away = center.z.negate().toVar() as N;
      // As seen in a frame of a fixed height: the haze looks the same at every resolution.
      const spot = away.mul(this.slope).mul(4.5 / HAZE).toVar();
      const r = p.radius.mul(this.reach);
      color.assign(this.colorOf(id, p).mul(r.mul(r).div(spot.mul(spot)).mul(2)).mul(p.loose));
      corner.assign(positionGeometry.xy);
      const clip = cameraProjectionMatrix.mul(vec4(center.add(vec3(positionGeometry.xy.mul(spot) as N, 0)), 1));
      return p.there.and(away.greaterThan(this.focus.mul(0.3))).select(clip, vec4(2, 2, 2, 1));
    })() as N;
    const soft = max(dot(corner, corner).oneMinus(), 0) as N;
    material.fragmentNode = vec4(color.mul(soft.mul(soft)), 1);
    return adding(material);
  }

  /** Lays the haze over the frame: its spots, and wider and wider glows around them. */
  private makeGlow(): THREE.NodeMaterial {
    const material = new THREE.NodeMaterial();
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1) as N;
    const at = vec2(positionGeometry.x.mul(0.5).add(0.5), positionGeometry.y.mul(-0.5).add(0.5)) as N;
    const level = (n: number) => this.glow.sample(at).level(n).rgb;
    material.fragmentNode = vec4(level(0).mul(0.2).add(level(2).mul(0.1)).add(level(4).mul(0.08)), 1);
    return adding(material);
  }

  /** sharp: the grains in focus, solid. Otherwise those out of focus, as the soft discs a lens makes of them. */
  private makeGrains(sharp: boolean): THREE.NodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial();
    const color = varyingProperty('vec3', 'vGrainColor') as N;
    /** Corner of the streak, half its length over its radius, and how round it is. */
    const shape = varyingProperty('vec4', 'vGrainShape') as N;
    const cover = varyingProperty('float', 'vGrainCover') as N;
    material.vertexNode = Fn(() => {
      const id = instanceIndex as N;
      const p = this.particle(id);
      const center = cameraViewMatrix.mul(vec4(p.x.mul(this.reach), 1)).xyz.toVar() as N;
      const away = center.z.negate().toVar();
      const r = p.radius.mul(this.reach).toVar();
      // A thin lens focused on the photo.
      const unsharp = (abs(away.sub(this.focus)) as N).div(this.focus).mul(this.blur).mul(p.loose).mul(this.reach).mul(0.028).toVar();
      const out = unsharp.greaterThan(r.mul(0.8));
      const wide = sharp ? r.add(unsharp.mul(0.4)) : r.add(unsharp);
      // Never thinner than a pixel: smaller grains cover it only partly.
      const drawn = max(wide, this.pixel.mul(away).mul(0.55)).toVar() as N;
      const speed = cameraViewMatrix.mul(vec4(p.v.mul(this.reach), 0)).xy.mul(SHUTTER * 0.5).mul(p.loose).toVar() as N;
      const streak = length(speed).toVar() as N;
      const along = streak.greaterThan(1e-6).select(speed.div(max(streak, 1e-6)), vec2(1, 0)).toVar();
      const across = vec2(along.y.negate(), along.x) as N;
      const corner = positionGeometry.xy as N;
      const round = along.mul(corner.x).mul(drawn.add(streak)).add(across.mul(corner.y).mul(drawn));
      const flat = cameraViewMatrix.mul(vec4(vec3(corner.mul(p.own).mul(1.06), 0).mul(this.reach), 0)).xyz;
      const offset = mix(flat, vec3(round, 0), smoothstep(0, 0.35, p.loose));

      color.assign(this.colorOf(id, p));
      shape.assign(vec4(corner, streak.div(drawn), smoothstep(0.1, 0.5, p.loose)));
      const area = r.div(drawn);
      const kept = drawn.div(drawn.add(streak.mul(0.9)));
      cover.assign(sharp ? clamp(area.mul(area).mul(1.25), 0.12, 1) : clamp(area.mul(area).mul(kept).mul(1.15), 0.004, 1));
      const visible = p.there.and(p.shown.greaterThan(0.02)).and(sharp ? out.not() : out).and(away.greaterThan(this.focus.mul(0.12)));
      return visible.select(cameraProjectionMatrix.mul(vec4(center.add(offset), 1)), vec4(2, 2, 2, 1));
    })() as N;

    /** Distance from the middle of the streak: 1 at its edge. */
    const d = length(vec2(max((abs(shape.x) as N).mul(shape.z.add(1)).sub(shape.z), 0), shape.y)) as N;
    const inside = (edge: number) => float(1).sub(smoothstep(edge, 1, d)) as N;
    if (sharp) {
      // Rounder than a disc: light falls on it from the upper left.
      const ball = sqrt(max(d.mul(d).oneMinus(), 0));
      material.colorNode = color.mul(mix(float(1), ball.mul(0.5).add(0.68).add(shape.y.sub(shape.x).mul(0.1)), shape.w));
      material.opacityNode = mix(float(1), inside(0.72), shape.w).mul(cover);
      material.alphaToCoverage = true;
      material.alphaTest = 0.06;
    } else {
      // Slightly brighter towards the rim, like the discs of a real lens.
      material.colorNode = color.mul(smoothstep(0.3, 0.95, d).mul(0.28).add(0.94));
      material.opacityNode = inside(0.9).mul(cover);
      material.transparent = true;
      material.depthWrite = false;
    }
    return material;
  }

  /** What is left of the old photo, or what there is of the new one. */
  private makeRest(arriving: boolean): THREE.NodeMaterial {
    const material = new THREE.MeshBasicNodeMaterial();
    const side = arriving ? this.to : this.from;
    material.colorNode = Fn(() => {
      const p = uv() as N;
      const cell = (floor(p.mul(this.grid)) as N).add(0.5).div(this.grid).toVar();
      const id = this.idOf(cell).toVar();
      const color = side.color(p).toVar(); // before anything is left out, for the sake of its sharpness
      Discard(arriving ? this.time.lessThan(this.landAt(cell, id)) : this.time.greaterThanEqual(this.releaseAt(cell, id)));
      // The cloud's shadow falls on it.
      return color.mul(mix(float(1), this.lit(side.home(p)), 0.55));
    })() as N;
    return material;
  }

  private build(count: number, precise: boolean) {
    this.count = count;
    const side = Math.ceil(Math.sqrt(count));
    this.width.value = side;
    const target = () => {
      const t = new THREE.RenderTarget(side, side, { count: 2, type: precise ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
      this.disposables.push(t);
      return t;
    };
    this.states = [target(), target()];
    this.shade = new THREE.RenderTarget(SHADE, SHADE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    const sheet = new THREE.PlaneGeometry(1, 1);
    const stepMaterial = this.makeStep();
    this.stepper = new THREE.QuadMesh(stepMaterial);
    this.haze = new THREE.RenderTarget(HAZE, HAZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.disposables.push(this.shade, this.haze, quad, sheet, stepMaterial);
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, copies: number, order: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      if (copies > 1) (mesh as THREE.Mesh & { count: number }).count = copies;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      parent.add(mesh);
      this.meshes.push(mesh);
      this.disposables.push(material);
    };
    add(this.group, sheet, this.makeRest(false), 1, 0);
    add(this.group, sheet, this.makeRest(true), 1, 0);
    add(this.group, quad, this.makeGrains(true), count, 1);
    add(this.group, quad, this.makeGrains(false), count, 2);
    add(this.group, quad, this.makeGlow(), 1, 3);
    add(this.hazeScene, quad, this.makeHaze(), count, 0);
    add(this.shadeScene, quad, this.makeShade(), count, 0);
  }

  hide() {
    this.group.visible = false;
  }

  /** Brings the particles to the time of the frame. Draws into other targets: call it before drawing the scene. */
  show(renderer: THREE.WebGPURenderer, state: CloudState, from: CloudPhoto, to: CloudPhoto, camera: THREE.PerspectiveCamera, frameHeight: number) {
    if (!this.states || !this.shade || !this.haze || !this.stepper) return;
    const { flight } = state;
    const [a, b] = [from.photo, to.photo];
    const reach = Math.max(a.width, a.height, b.width, b.height) / 2;
    this.reach.value = reach;
    this.from.set(from, reach);
    this.to.set(to, reach);
    this.duration.value = state.duration;
    this.time.value = state.time;
    this.seed.value = flight.seed % 997;
    this.wind.value.set(...flight.wind);
    this.axis.value.set(...flight.axis);
    this.turn.value = flight.turn;
    // Cells as nearly square as they can be on both photos.
    this.grid.value.set(...cloudGrid(this.count, Math.sqrt((a.width / a.height) * (b.width / b.height))));
    [a, b].forEach((photo, i) => {
      this.meshes[i]!.matrix.makeScale(photo.width, photo.height, 1);
      this.meshes[i]!.matrixWorldNeedsUpdate = true;
    });
    this.focus.value = camera.position.length();
    this.slope.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    this.pixel.value = this.slope.value / frameHeight;

    const key = `${state.move} ${state.duration} ${flight.seed}`;
    const wanted = Math.floor(state.time / CLOUD_STEP + 1e-6);
    if (this.running !== key || wanted < this.steps - 1) {
      this.running = key;
      this.steps = 0;
    }
    const target = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    for (; this.steps <= wanted; this.steps++) {
      this.read(this.states[this.latest]!);
      this.latest = 1 - this.latest;
      this.now.value = this.steps * CLOUD_STEP;
      renderer.setRenderTarget(this.states[this.latest]!);
      this.stepper.render(renderer);
    }
    this.read(this.states[this.latest]!);
    this.now.value = wanted * CLOUD_STEP;

    this.shadow.value = this.blank;
    const color = renderer.getClearColor(new THREE.Color() as never).clone();
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.shade);
    renderer.clear();
    renderer.render(this.shadeScene, this.shadeCamera);
    this.shadow.value = this.shade.texture;
    this.haze.setSize(Math.round(HAZE * camera.aspect), HAZE);
    renderer.setRenderTarget(this.haze);
    renderer.clear();
    renderer.render(this.hazeScene, camera);
    this.glow.value = this.haze.texture;
    renderer.setRenderTarget(target);
    renderer.setClearColor(color, alpha);
    renderer.autoClear = autoClear;
    this.group.visible = true;
  }

  private read({ textures }: THREE.RenderTarget) {
    this.place.value = textures[0];
    this.motion.value = textures[1];
  }

  private clear() {
    for (const m of this.meshes) m.parent?.remove(m);
    for (const d of this.disposables) d.dispose();
    this.meshes = [];
    this.disposables = [];
    this.states = this.shade = this.haze = this.stepper = undefined;
    this.running = undefined;
    this.count = 0;
  }

  dispose() {
    this.clear();
  }
}

/** Makes a material add to what is there, in every channel. */
function adding(material: THREE.NodeMaterial): THREE.NodeMaterial {
  return Object.assign(material, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
}

const varProperty = (name: string): N => (vec4(0) as N).toVar(name);
