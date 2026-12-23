// Renderer adapter (design Decision 7): draws the core's world state with
// Three.js. It decides nothing: photo placement, camera and surface shape all
// come from the scene plan and the simulator.
//
// Graphics: Three.js WebGPURenderer uses WebGPU where the device offers it and
// falls back to WebGL2 on its own (spec: Graphics capability fallback).
import { bendPoint, creatureMesh, creaturePoint, heightAt, mainColors, parseColor, piecesOf, tintScheme, type Box, type Flock, type Piece, type PlacedPhoto, type PieceState, type Rgb, type ScenePlan, type TileState, type SceneState, type Vec3, type WorldState } from '@kynepix/core';
import { abs, attribute, float, length, mix, sin, smoothstep, texture as textureNode, uniform, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { HeldEffect, isDrawn } from './HeldEffect';
import { ParticleCloud, type CloudPhoto } from './ParticleCloud';
import { SceneOverlay } from './sandbox/SceneOverlay';
import { SceneSandbox, TemplateFailure } from './sandbox/SceneSandbox';

/** Code and files of the templates that draw their own moves, by the name before the slash in their scenes (specs/template-runtime). */
const templateCode = new Map<string, { code: string; assets: Readonly<Record<string, Uint8Array>> }>();

/** Makes a template's code, and its assets, available to the renderers made from now on. */
export function provideTemplateCode(namespace: string, code: string | undefined, files: Readonly<Record<string, Uint8Array>> = {}) {
  if (code === undefined) templateCode.delete(namespace);
  else templateCode.set(namespace, { code, assets: Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith('assets/'))) });
}

export type GraphicsBackend = 'webgpu' | 'webgl2';

/** Thrown when the device has no usable 3D graphics at all. */
export class GraphicsUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('This device cannot render Kynepix videos: no usable 3D graphics (WebGPU or WebGL2) was found.');
    this.name = 'GraphicsUnavailableError';
    this.cause = cause;
  }
}

/** Anything a photo texture can be made from. */
export type PhotoImage = ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;

export interface RendererOptions {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  width: number;
  height: number;
  /** Skip WebGPU and use WebGL2 (tests, and devices where WebGPU misbehaves). */
  forceWebGL?: boolean;
  /** Multiplies the plan's surface resolution (preview may use less than export). */
  meshScale?: number;
  antialias?: boolean;
  /** Called once when a template's own code fails; the video goes on with the photos at rest. */
  onTemplateFailure?: (error: TemplateFailure) => void;
}

interface Tile {
  photoId: string;
  photo: PlacedPhoto;
  mesh: THREE.Mesh;
  look: TileLook;
  /** Each vertex: its place on the tile from the centre, and its piece's depth. For a creature: its place in the creature and in a unit square. */
  base: Float32Array;
  /** Distance of the spot the photo's pieces line up from. */
  distance: number;
  /** How the vertices were last written (flatness and curve), or undefined if they follow the moving surface. */
  written?: string;
}

/**
 * A photo's surface: the photo lit by the scene, blended with the photo exactly
 * as it is (while it is held), over a plain colour (as it fades away). The
 * texture can be swapped without rebuilding anything.
 */
class TileLook {
  /** The photo's size in pixels, and how clearly they show as squares. */
  private readonly grid = uniform(new THREE.Vector2(1, 1));
  private readonly squares = uniform(0);
  /** How clearly the creature's eye shows. */
  private readonly eye = uniform(0);
  /** A creature's colours, and how far they have given way to the photo. */
  private readonly paint = Array.from({ length: 4 }, () => uniform(new THREE.Color()));
  private readonly reveal = uniform(1);
  /** While the photo appears it sharpens: how many mip levels it is blurred by. */
  private readonly blur = uniform(0);
  private readonly tint = uniform(new THREE.Color(0xffffff));
  map = textureNode(WHITE, uv());
  readonly lit = uniform(new THREE.Color());
  readonly own = uniform(new THREE.Color());
  readonly glow = uniform(new THREE.Color());
  readonly material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });

  private readonly painted: boolean;

  constructor(plan: ScenePlan) {
    this.painted = plan.flock !== undefined;
    let map = this.map;
    if (plan.moves.some((m) => m.flight.kind === 'dive' && m.flight.pixel)) {
      const square = uv().mul(this.grid).floor().add(0.5).div(this.grid);
      this.map = map = textureNode(WHITE, mix(uv(), square, this.squares));
    }
    if (plan.flock) {
      // One side of the face looks at the viewer: a pale ring around a dark pupil.
      const { eye } = creatureMesh(plan.flock.creature);
      const from = length(attribute<'vec2'>('creature', 'vec2').sub(uniform(new THREE.Vector2(...eye.at))));
      const pupil = smoothstep(eye.radius * 0.75, eye.radius * 0.6, from);
      const ring = smoothstep(eye.radius * 1.45, eye.radius * 1.3, from).sub(pupil).mul(this.eye);
      this.map = map = textureNode(WHITE, uv()).bias(this.blur) as typeof map;
      const painted = mix(this.markings(plan.flock), map.rgb.mul(this.tint), this.reveal);
      this.material.colorNode = mix(painted.mul(this.lit), this.lit.mul(0.95), ring).mul(float(1).sub(pupil.mul(this.eye)));
      this.material.emissiveNode = painted.mul(this.own).add(this.glow);
    } else {
      this.material.colorNode = map.rgb.mul(this.lit);
      this.material.emissiveNode = map.rgb.mul(this.own).add(this.glow);
    }
    if (plan.flock || plan.pieces) {
      // Only the front shows: behind a piece is the next photo's, and creatures may fold over themselves as they open.
      this.material.side = THREE.FrontSide;
      this.material.shadowSide = THREE.DoubleSide;
    }
  }

  /** The creature's own pattern, in flat bands of its four colours. */
  private markings({ creature }: Flock) {
    const at = attribute<'vec2'>('creature', 'vec2');
    const [back, belly, mark, tip] = this.paint as [THREE.UniformNode<'color', THREE.Color>, THREE.UniformNode<'color', THREE.Color>, THREE.UniformNode<'color', THREE.Color>, THREE.UniformNode<'color', THREE.Color>];
    const edge = 0.012;
    if (creature === 'fish') {
      // Dark above and light below, with stripes across and a dark tail.
      const body = mix(belly, back, smoothstep(-0.3, 0.12, at.y.add(sin(at.x.mul(5)).mul(0.03))));
      const stripe = smoothstep(0.35, 0.45, sin(at.x.mul(11).add(at.y.mul(at.y).mul(9)))).mul(smoothstep(-0.14, -0.02, at.y)).mul(smoothstep(0.62, 0.56, at.x));
      const tail = smoothstep(-0.66 + edge, -0.66 - edge, at.x.add(at.y.mul(at.y).mul(1.2)));
      return mix(mix(body, mark, stripe), tip, tail);
    }
    // A light body, wings that darken outwards, and two rows of feathers along their backs.
    const out = abs(at.y);
    const body = mix(belly, back, smoothstep(0.06, 0.5, out));
    const scallop = abs(sin(out.mul(15))).mul(0.045);
    const wing = smoothstep(0.1, 0.2, out);
    const row = (x: number) => smoothstep(edge, -edge, at.x.sub(x).sub(scallop).sub(out.mul(0.12))).mul(wing);
    return mix(mix(body, mark, row(-0.12)), tip, row(-0.3));
  }

  setPaint(colors: readonly Rgb[]) {
    colors.forEach(([r, g, b], i) => this.paint[i]!.value.setRGB(r, g, b, THREE.SRGBColorSpace));
  }

  /** shown: 0 = the creature's own colours, 1 = the photo. blur: mip levels at the start. */
  setReveal(shown: number, blur: number) {
    this.reveal.value = shown;
    this.blur.value = blur * (1 - shown);
    this.tint.value.set(this.hasImage ? 0xffffff : NO_IMAGE_COLOR);
  }

  setPixels(pixels: TileState['pixels']) {
    this.squares.value = pixels?.amount ?? 0;
    if (pixels) this.grid.value.set(pixels.columns, pixels.rows);
  }

  setEye(amount: number) {
    this.eye.value = amount;
  }

  get hasImage() {
    return this.map.value !== WHITE;
  }

  /** shown: 1 = visible, 0 = background colour. exact: 1 = the photo's own colours, whatever the light. */
  set(shown: number, exact: number) {
    const tint = this.hasImage || this.painted ? 0xffffff : NO_IMAGE_COLOR;
    this.lit.value.set(tint).multiplyScalar(shown * (1 - exact));
    this.own.value.set(tint).multiplyScalar(shown * exact);
    this.glow.value.set(BACKGROUND).multiplyScalar(1 - shown);
  }
}

const BACKGROUND = 0x0b0d12;
const NO_IMAGE_COLOR = 0x9aa3b5;
const BOX_COLOR = 0xfff7ea;

/** How far a creature has opened when its photo starts to appear, and when only the photo is left. */
const REVEAL = [0.12, 0.88] as const;

const mainColorsCache = new WeakMap<PhotoImage, Rgb[]>();

/** A photo's main colours, from a small copy of it. */
function mainColorsOf(image: PhotoImage): Rgb[] {
  let colors = mainColorsCache.get(image);
  if (!colors) {
    const side = 32;
    const g = new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, side, side);
    mainColorsCache.set(image, (colors = mainColors(g.getImageData(0, 0, side, side).data, 4)));
  }
  return colors;
}

/** Stands in for a photo that has not been loaded. */
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.colorSpace = THREE.SRGBColorSpace;
WHITE.needsUpdate = true;

// Lighting (specs/scene-rendering: Faithful photo colours). A diffuse surface
// reflects colour x (ambient + sun x cos angle) / pi. The lights add up to
// exactly pi on a surface facing the camera, so a held photo shows its own colours; bending
// and shadows darken or brighten it from there.
// The light moves with the surface under the camera, so this holds on every shape.
const SUN_POSITION = new THREE.Vector3(-6, 8, 14);
const SUN_DIRECTION = SUN_POSITION.clone().normalize();
/** Half the size of the area shadows are drawn in, at most. */
const SHADOW_REACH = 16;
const SUN_SHARE = 0.45;
const SUN_INTENSITY = (SUN_SHARE * Math.PI) / SUN_DIRECTION.z;
const AMBIENT_INTENSITY = (1 - SUN_SHARE) * Math.PI;

/** One start of a template's code. A frame begun with one must never use, or be blamed on, the one after it. */
interface SandboxSession {
  key: string;
  ready: Promise<SceneSandbox | undefined>;
  stop: AbortController;
  /** The move it was last told of. */
  move?: number;
}

export class KynepixRenderer {
  readonly backend: GraphicsBackend;
  private readonly renderer: THREE.WebGPURenderer;
  /** Drawn by the processor, for want of a graphics card. */
  private readonly software: boolean;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 500);
  private readonly sun: THREE.DirectionalLight;
  private tiles: Tile[] = [];
  /** Textures of the images given to setPlan, kept while a later plan uses the same images. */
  private textures = new Map<PhotoImage, THREE.Texture>();
  private readonly parts = new Map<PartShape, { mesh: THREE.InstancedMesh; used: number }>();
  /** The parts as they were last placed. */
  private partsShown?: Box[];
  private readonly partColors = new Map<string, THREE.Color>();
  private readonly boxColor = new THREE.Color(BOX_COLOR);
  private shadowReach = SHADOW_REACH;
  private plan?: ScenePlan;
  private meshScale: number;
  private frameHeight = 1;
  /** What the sound does to the photo shown full screen. */
  private readonly effect = new HeldEffect(WHITE);
  /** A photo on its way to the next as particles. */
  private readonly cloud = new ParticleCloud(WHITE, SUN_DIRECTION);
  /** The latest image of each photo, for templates whose code draws the moves. */
  private readonly images = new Map<string, PhotoImage>();
  private sandbox?: SandboxSession;
  private sceneFailure?: TemplateFailure;
  private readonly onTemplateFailure?: (error: TemplateFailure) => void;
  /** The template's picture over the app's own: a quad covering the frame. */
  private readonly overlay = new SceneOverlay();

  private constructor(renderer: THREE.WebGPURenderer, options: RendererOptions) {
    this.renderer = renderer;
    this.backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
    this.software = isSoftware(renderer);
    this.meshScale = options.meshScale ?? 1;
    this.onTemplateFailure = options.onTemplateFailure;
    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.add(new THREE.AmbientLight(0xffffff, AMBIENT_INTENSITY));
    this.sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
    this.scene.add(this.sun, this.sun.target, this.effect.mesh, this.cloud.group);
    this.setSize(options.width, options.height);
  }

  /** Creates a renderer on the canvas; throws GraphicsUnavailableError when 3D graphics are unusable. */
  static async create(options: RendererOptions): Promise<KynepixRenderer> {
    let renderer: THREE.WebGPURenderer | undefined;
    try {
      renderer = new THREE.WebGPURenderer({
        canvas: options.canvas as HTMLCanvasElement,
        antialias: options.antialias ?? true,
        forceWebGL: options.forceWebGL ?? false,
      });
      await renderer.init();
    } catch (err) {
      renderer?.dispose();
      throw new GraphicsUnavailableError(err);
    }
    if (!renderer.backend) throw new GraphicsUnavailableError();
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(1);
    return new KynepixRenderer(renderer, options);
  }

  setSize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.frameHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Builds the photo world for a plan. Textures can be supplied now or later with setPhotoImage. */
  setPlan(plan: ScenePlan, images: ReadonlyMap<string, PhotoImage> = new Map()) {
    this.clearTiles();
    const inUse = new Set(plan.photos.map((p) => images.get(p.photoId)));
    for (const [image, texture] of this.textures) {
      if (inUse.has(image)) continue;
      texture.dispose();
      this.textures.delete(image);
    }
    this.plan = plan;
    // Code that stopped is started again for the new plan, even with the same settings.
    if (this.sceneFailure) this.closeSandbox();
    this.sceneFailure = undefined;
    if (this.sandbox) this.sandbox.move = undefined;
    this.images.clear();
    for (const [id, image] of images) this.images.set(id, image);
    this.cloud.setPlan(plan, this.software ? SOFTWARE_SHARE : 1, drawsFloats(this.renderer));
    this.camera.fov = plan.camera.verticalFovDeg;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = plan.surface.shadows;
    this.sun.castShadow = plan.surface.shadows;
    if (plan.surface.shadows) {
      const extent = Math.min(SHADOW_REACH, Math.max(plan.world.width, plan.world.height) * 0.75);
      this.shadowReach = extent;
      Object.assign(this.sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 0.1, far: 80 });
      this.sun.shadow.camera.updateProjectionMatrix();
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.06;
    }

    const longSide = Math.max(plan.world.width, plan.world.height);
    const cells = Math.max(4, Math.round(plan.surface.resolution * this.meshScale));
    // Inside a curve, the part behind the camera would keep the light out.
    const inside = plan.world.shape.kind === 'arc' || plan.world.shape.kind === 'tunnel';
    // Pieces on their way, and photos inside each other, never bend.
    const rigid = plan.pieces !== undefined || plan.world.kind === 'nested';
    plan.photos.forEach((p, index) => {
      const { pieces, distance } = piecesOf(plan, index);
      const { geometry, base } = plan.flock ? creatureGeometry(plan.flock) : tileGeometry(p, pieces, longSide / cells, rigid);
      const look = new TileLook(plan);
      const mesh = new THREE.Mesh(geometry, look.material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false; // its shape changes every frame
      mesh.castShadow = plan.surface.shadows && !inside;
      mesh.receiveShadow = plan.surface.shadows;
      this.scene.add(mesh);
      const tile: Tile = { photoId: p.photoId, photo: p, mesh, look, base, distance };
      this.tiles.push(tile);
      const img = images.get(p.photoId);
      if (plan.flock) {
        const { schemes, scheme, photoColors } = plan.flock;
        look.setPaint(tintScheme(schemes[scheme[index]!]!.map(parseColor), img && photoColors > 0 ? mainColorsOf(img) : [], photoColors));
      }
      if (img) {
        let texture = this.textures.get(img);
        if (!texture) this.textures.set(img, (texture = this.makeTexture(img)));
        this.applyTexture(tile, texture);
      }
    });
  }

  /** Replaces one photo's image, for example with a sharper one while it is featured; or puts back the one given to setPlan. */
  setPhotoImage(photoId: string, image: PhotoImage) {
    this.images.set(photoId, image);
    for (const tile of this.tiles) if (tile.photoId === photoId) this.applyTexture(tile, this.textures.get(image) ?? this.makeTexture(image));
  }

  private makeTexture(image: PhotoImage): THREE.Texture {
    const texture = new THREE.Texture(image as unknown as HTMLImageElement);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 8;
    texture.flipY = false; // see the uv mapping in setPlan
    texture.needsUpdate = true;
    return texture;
  }

  private applyTexture(tile: Tile, texture: THREE.Texture) {
    const old = tile.look.map.value as THREE.Texture;
    if (old === texture) return;
    tile.look.map.value = texture;
    this.disposeUnused(old);
  }

  /** Frees a texture that is neither kept for the plan nor on another tile. */
  private disposeUnused(texture: THREE.Texture) {
    if (texture === WHITE || this.textures.get(texture.image as PhotoImage) === texture) return;
    if (!this.tiles.some((t) => t.look.map.value === texture)) texture.dispose();
  }

  /** Writes a tile's vertices: its curve, the moving surface under it, and where its pieces float. */
  private shape(tile: Tile, index: number, flat: number, state: WorldState) {
    if (this.plan!.flock) return this.shapeCreature(tile, this.plan!.flock, flat, state.tiles[index]!.pose ?? [0, 0]);
    const { pieces } = state.tiles[index]!;
    if (pieces) return this.shapePieces(tile, pieces);
    const { sheet } = tile.photo;
    const bend = state.tiles[index]!.bend ?? tile.photo.bend;
    const key = `${flat} ${bend}`;
    if (!state.surfaceMoving && tile.written === key) return;
    tile.written = state.surfaceMoving ? undefined : key;
    const curve: [number, number] = [bend[0] * (1 - flat), bend[1] * (1 - flat)];
    const pos = tile.mesh.geometry.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const u = tile.base[i * 3]!;
      const v = tile.base[i * 3 + 1]!;
      const depth = tile.base[i * 3 + 2]! * (1 - flat);
      const { point, normal } = bendPoint(curve, u, v);
      const h = state.surfaceMoving ? heightAt(state.surface, sheet[0] + u, sheet[1] + v) : 0;
      const k = 1 - depth;
      pos.setXYZ(i, (point[0] + normal[0] * h) * k, (point[1] + normal[1] * h) * k, (point[2] + normal[2] * h) * k + tile.distance * depth);
    }
    pos.needsUpdate = true;
    tile.mesh.geometry.computeVertexNormals();
  }

  /** Writes a creature's vertices: its wings or tail in motion, and how far it has opened into its photo. */
  private shapeCreature(tile: Tile, flock: Flock, flat: number, pose: readonly [number, number]) {
    const key = `${flat} ${pose}`;
    if (tile.written === key) return;
    tile.written = key;
    const { creature, scale } = flock;
    const { half } = creatureMesh(creature);
    const { width, height } = tile.photo;
    const k = flat;
    // The photo lies behind the outline: it just covers a creature, and exactly fills a rectangle.
    const cover = Math.max((2 * half[0] * scale) / width, (2 * half[1] * scale) / height);
    const size = cover + (1 - cover) * k;
    const { position, normal, uv } = tile.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < position!.count; i++) {
      const [x, y, u, v] = [tile.base[i * 4]!, tile.base[i * 4 + 1]!, tile.base[i * 4 + 2]! * width, tile.base[i * 4 + 3]! * height];
      const { point, normal: n } = creaturePoint(creature, pose, x, y);
      const s = scale * (1 - k);
      position!.setXYZ(i, point[0] * s + u * k, point[1] * s + v * k, point[2] * s);
      const [nx, ny, nz] = [n[0] * (1 - k), n[1] * (1 - k), n[2] * (1 - k) + k];
      const l = Math.hypot(nx, ny, nz);
      normal!.setXYZ(i, nx / l, ny / l, nz / l);
      uv!.setXY(i, 0.5 + (x * s + u * k) / (width * size), 0.5 - (y * s + v * k) / (height * size));
    }
    position!.needsUpdate = normal!.needsUpdate = uv!.needsUpdate = true;
    tile.look.setEye(1 - k);
    // The photo only appears as the creature opens, first as soft patches of colour.
    const r = Math.min(1, Math.max(0, (k - REVEAL[0]) / (REVEAL[1] - REVEAL[0])));
    tile.look.setReveal(r * r * (3 - 2 * r), Math.log2(Math.max(2, this.frameHeight / 24)));
  }

  /** Writes the corners of pieces on their way from one photo to the next. */
  private shapePieces(tile: Tile, pieces: PieceState[]) {
    tile.written = undefined;
    const { position, normal } = tile.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    pieces.forEach(({ center, right: r, up, size }, p) => {
      const n = [r[1] * up[2] - r[2] * up[1], r[2] * up[0] - r[0] * up[2], r[0] * up[1] - r[1] * up[0]] as const;
      for (let corner = 0; corner < 4; corner++) {
        const i = p * 4 + corner;
        const x = ((corner & 1) - 0.5) * size[0];
        const y = ((corner >> 1) - 0.5) * size[1];
        position!.setXYZ(i, center[0] + r[0] * x + up[0] * y, center[1] + r[1] * x + up[1] * y, center[2] + r[2] * x + up[2] * y);
        normal!.setXYZ(i, ...n);
      }
    });
    position!.needsUpdate = normal!.needsUpdate = true;
  }

  /** Poses the scene for a world state: photos, light and camera. */
  private pose(state: WorldState) {
    const { focus } = state;
    const flat = new Map<number, number>();
    for (const f of state.flat) flat.set(f.tile, Math.max(flat.get(f.tile) ?? 0, f.amount));
    this.tiles.forEach((tile, i) => {
      const at: TileState = state.tiles[i]!;
      // Photos out of focus fade to the background colour.
      const shown = i === focus.tile ? 1 : 1 - focus.amount;
      tile.mesh.visible = at.visible && shown > 0;
      if (!tile.mesh.visible) return;
      tile.look.set(shown, i === focus.tile ? focus.amount : 0);
      tile.look.setPixels(at.pixels);
      this.shape(tile, i, flat.get(i) ?? 0, state);
      setMatrix(tile.mesh.matrix, at.center, at.right, at.up, [at.scale, at.scale, at.scale]);
      tile.mesh.matrixWorldNeedsUpdate = true;
    });
    this.poseBoxes(state.boxes, 1 - focus.amount);
    this.poseEffect(state);

    const c = state.camera;
    const { right, up, normal } = state.light;
    const direction = new THREE.Vector3(...right)
      .multiplyScalar(SUN_DIRECTION.x)
      .addScaledVector(new THREE.Vector3(...up), SUN_DIRECTION.y)
      .addScaledVector(new THREE.Vector3(...normal), SUN_DIRECTION.z);
    // Shadows cover the whole scene if it is small, otherwise the part the camera looks at.
    if (this.shadowReach < SHADOW_REACH) this.sun.target.position.set(0, 0, 0);
    else this.sun.target.position.set(...c.target);
    this.sun.position.copy(this.sun.target.position).addScaledVector(direction, 40);

    this.camera.fov = c.verticalFovDeg;
    // Deep in a photo's pixels the camera is very near.
    this.camera.near = Math.min(0.05, Math.max(0.001, Math.hypot(...c.position.map((x, i) => x - c.target[i]!)) * 0.2));
    this.camera.updateProjectionMatrix();
    this.camera.position.set(...c.position);
    this.camera.up.set(...c.up);
    this.camera.lookAt(...c.target);
    this.camera.rotateZ((c.roll * Math.PI) / 180);
    this.poseCloud(state);
  }

  /** Moves the particles on to this frame, and draws what they need. */
  private poseCloud({ cloud }: WorldState) {
    if (!cloud) return this.cloud.hide();
    const side = (index: number): CloudPhoto => {
      const { photo, look } = this.tiles[index]!;
      return { photo, map: look.map.value as THREE.Texture, tint: look.hasImage ? 0xffffff : NO_IMAGE_COLOR };
    };
    this.camera.updateMatrixWorld();
    this.cloud.show(this.renderer, cloud, side(cloud.from), side(cloud.to), this.camera, this.frameHeight);
  }

  /** Lets the sound change the held photo. */
  private poseEffect({ reaction, focus, tiles }: WorldState) {
    const tile = this.tiles[focus.tile];
    if (!reaction || !isDrawn(reaction.style) || !tile?.look.hasImage) return this.effect.hide();
    const map = tile.look.map.value as THREE.Texture;
    this.effect.show(reaction, tile.photo, map, reaction.style === 'levels' ? mainColorsOf(map.image as PhotoImage) : [], focus.amount);
    const at = tiles[focus.tile]!;
    setMatrix(this.effect.mesh.matrix, at.center, at.right, at.up, [at.scale * tile.photo.width, at.scale * tile.photo.height, 1]);
    this.effect.mesh.matrixWorldNeedsUpdate = true;
  }

  /** Draws the solid parts of the scene: a staircase's steps, a machine's wheels. One set of copies for each kind of part. */
  private poseBoxes(boxes: Box[], shown: number) {
    for (const part of this.parts.values()) part.mesh.visible = shown > 0 && part.used > 0;
    if (shown <= 0) return; // nothing to see: keep what was there
    if (this.partsShown !== boxes) {
      this.partsShown = boxes;
      const kinds = new Map<PartShape, Box[]>();
      for (const b of boxes) {
        const kind = b.shape ?? 'box';
        const same = kinds.get(kind);
        if (same) same.push(b);
        else kinds.set(kind, [b]);
      }
      for (const part of this.parts.values()) part.used = 0;
      for (const [kind, same] of kinds) this.placeParts(kind, same);
    }
    for (const part of this.parts.values()) {
      part.mesh.visible = part.used > 0;
      const material = part.mesh.material as THREE.MeshLambertMaterial;
      material.color.setScalar(shown);
      material.emissive.set(BACKGROUND).multiplyScalar(1 - shown);
    }
  }

  private placeParts(kind: PartShape, boxes: Box[]) {
    let part = this.parts.get(kind);
    if (part && part.mesh.instanceMatrix.count < boxes.length) {
      this.removePart(kind);
      part = undefined;
    }
    if (!part) {
      const mesh = new THREE.InstancedMesh(partGeometry(kind), new THREE.MeshLambertMaterial(), boxes.length);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = this.plan!.surface.shadows;
      this.scene.add(mesh);
      this.parts.set(kind, (part = { mesh, used: 0 }));
    }
    const { mesh } = part;
    part.used = mesh.count = boxes.length;
    const m = new THREE.Matrix4();
    const shade = new THREE.Color();
    boxes.forEach((b, i) => {
      mesh.setMatrixAt(i, setMatrix(m, b.center, b.right, b.up, b.size));
      mesh.setColorAt(i, shade.copy(this.colorOf(b.color)).multiplyScalar(b.shade ** 2.2));
    });
    mesh.instanceColor!.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  }

  private colorOf(hex: string | undefined): THREE.Color {
    if (!hex) return this.boxColor;
    let color = this.partColors.get(hex);
    if (!color) this.partColors.set(hex, (color = new THREE.Color(hex)));
    return color;
  }

  private removePart(kind: PartShape) {
    const part = this.parts.get(kind);
    if (!part) return;
    this.parts.delete(kind);
    this.scene.remove(part.mesh);
    part.mesh.geometry.dispose();
    (part.mesh.material as THREE.Material).dispose();
    part.mesh.dispose();
  }

  /** Renders a world state and resolves once the GPU work is submitted. Draws nothing if another plan is set meanwhile. */
  async render(state: WorldState): Promise<void> {
    const { plan } = this;
    if (!plan) throw new Error('setPlan must be called before render');
    // The template's picture first: the frame and the picture over it are then
    // drawn in one go. Drawn apart, the browser would show the next frame's
    // start before ever showing the picture (specs/template-runtime).
    const picture = state.scene && state.scene.share > 0 ? await this.scenePicture(state.scene) : undefined;
    if (this.plan !== plan) return picture?.close();
    this.pose(state);
    // Three.js redraws shadows once per screen refresh. An export draws many
    // frames in that time, and each needs shadows of its own.
    (this.renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame.update();
    this.renderer.render(this.scene, this.camera);
    if (picture) this.overlay.draw(this.renderer, picture, state.scene!.share);
  }

  /** The template's own picture of a move, to lay over the photo at rest. */
  private async scenePicture(state: SceneState): Promise<ImageBitmap | undefined> {
    const { plan } = this;
    const session = this.sceneSandbox();
    // Whether the settings, the photos or the size changed while this frame waited: it is not wanted any more.
    const stale = () => this.sandbox !== session || this.plan !== plan;
    const sandbox = await session?.ready;
    if (!session || !sandbox || sandbox.failed || stale()) return undefined;
    try {
      if (session.move !== state.move.index) {
        const [fromImage, toImage] = await Promise.all([this.bitmapOf(state.move.from.photoId), this.bitmapOf(state.move.to.photoId)]);
        if (stale()) {
          fromImage.close();
          toImage.close();
          return undefined;
        }
        const { from, to } = state.move;
        sandbox.move({ index: state.move.index, from: { rect: from.rect, crop: from.crop }, to: { rect: to.rect, crop: to.crop }, fromImage, toImage, duration: state.move.duration, seed: state.move.seed });
        session.move = state.move.index;
      }
      return await sandbox.frameAt({ index: state.move.index, t: state.t, level: state.level, beat: state.pulse });
    } catch (err) {
      if (!stale()) this.failTemplate(err);
      return undefined;
    }
  }

  private failTemplate(err: unknown) {
    if (this.sceneFailure) return;
    this.sceneFailure = err instanceof TemplateFailure ? err : new TemplateFailure(String(err));
    this.onTemplateFailure?.(this.sceneFailure);
  }

  /** The sandbox for the plan's scene, started when first needed and kept while the scene, its settings and the frame stay the same. */
  private sceneSandbox(): SandboxSession | undefined {
    const plan = this.plan!;
    if (!plan.scene || this.sceneFailure) return undefined;
    const size = this.renderer.getSize(new THREE.Vector2());
    const key = JSON.stringify([plan.scene, plan.seed, plan.quality, size.x, size.y]);
    if (this.sandbox?.key === key) return this.sandbox;
    this.closeSandbox();
    const namespace = plan.scene.name.split('/')[0]!;
    const template = templateCode.get(namespace);
    if (template === undefined) {
      this.failTemplate(new TemplateFailure(`the code of "${namespace}" is not installed`));
      return undefined;
    }
    const assets = Object.fromEntries(Object.entries(template.assets).map(([path, bytes]) => [path, bytes.slice().buffer]));
    const stop = new AbortController();
    const failed = (err: unknown) => {
      if (this.sandbox === session) this.failTemplate(err);
      return undefined;
    };
    const ready = SceneSandbox.open(
      template.code,
      { assets, scene: plan.scene.name, width: size.x, height: size.y, fov: plan.camera.verticalFovDeg, quality: plan.quality, params: plan.scene.params, seed: plan.seed, background: `#${BACKGROUND.toString(16).padStart(6, '0')}`, forceWebGL: this.backend === 'webgl2' },
      { onFailure: failed, signal: stop.signal },
    ).catch(failed);
    const session: SandboxSession = { key, ready, stop };
    this.sandbox = session;
    return session;
  }

  /** Ends the template's code at once, also while it is still starting. */
  private closeSandbox() {
    const old = this.sandbox;
    this.sandbox = undefined;
    old?.stop.abort();
  }

  /** A copy of a photo's image for the template's code: no larger than the frame needs. */
  private async bitmapOf(photoId: string): Promise<ImageBitmap> {
    const image = this.images.get(photoId);
    if (!image) return createImageBitmap(new ImageData(new Uint8ClampedArray([11, 13, 18, 255]), 1, 1));
    const { width, height } = image instanceof HTMLImageElement ? { width: image.naturalWidth, height: image.naturalHeight } : image;
    const most = Math.max(this.renderer.getSize(new THREE.Vector2()).x, this.renderer.getSize(new THREE.Vector2()).y) * 1.5;
    const scale = Math.min(1, most / Math.max(width, height));
    return createImageBitmap(image, scale < 1 ? { resizeWidth: Math.round(width * scale), resizeHeight: Math.round(height * scale), resizeQuality: 'high' } : {});
  }

  get canvas(): HTMLCanvasElement | OffscreenCanvas {
    return this.renderer.domElement;
  }

  private clearTiles() {
    this.effect.hide();
    const old = this.tiles;
    this.tiles = [];
    for (const t of old) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      this.disposeUnused(t.look.map.value as THREE.Texture);
      t.look.material.dispose();
    }
    for (const kind of [...this.parts.keys()]) this.removePart(kind);
    this.partsShown = undefined;
  }

  dispose() {
    this.closeSandbox();
    this.overlay.dispose();
    this.clearTiles();
    this.effect.dispose();
    this.cloud.dispose();
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear();
    this.renderer.dispose();
  }
}

/** Share of a cloud's particles that is drawn without a graphics card. */
const SOFTWARE_SHARE = 0.012;

/** Whether it can draw into textures of full precision: not every phone can with WebGL. */
function drawsFloats({ backend }: THREE.WebGPURenderer): boolean {
  const { gl } = backend as unknown as { gl?: WebGL2RenderingContext };
  return !gl || gl.getExtension('EXT_color_buffer_float') !== null;
}

function isSoftware({ backend }: THREE.WebGPURenderer): boolean {
  const { gl, device } = backend as unknown as { gl?: WebGL2RenderingContext; device?: { adapterInfo?: { isFallbackAdapter?: boolean; description?: string } } };
  if (!gl) return device?.adapterInfo?.isFallbackAdapter ?? false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}

type PartShape = NonNullable<Box['shape']>;

/** A part of size 1. A ring's tube is thin, and its radius is 1. */
function partGeometry(kind: PartShape): THREE.BufferGeometry {
  if (kind === 'rod') return new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
  if (kind === 'ball') return new THREE.SphereGeometry(0.5, 16, 10);
  if (kind === 'ring') return new THREE.TorusGeometry(1, 0.035, 8, 64);
  if (kind === 'hoop') return new THREE.TorusGeometry(1, 0.005, 6, 128);
  return new THREE.BoxGeometry(1, 1, 1);
}

/** Places something by its centre, its right and up directions, and its size along right, up and right x up. */
function setMatrix(m: THREE.Matrix4, center: Vec3, r: Vec3, u: Vec3, size: Vec3): THREE.Matrix4 {
  const [a, b, c] = size;
  const n = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]] as const;
  return m.set(r[0] * a, u[0] * b, n[0] * c, center[0], r[1] * a, u[1] * b, n[1] * c, center[1], r[2] * a, u[2] * b, n[2] * c, center[2], 0, 0, 0, 1);
}

/** Longest mesh cell along a curve, as a share of its radius. */
const CURVE_STEP = 0.1;

/** A mesh for a photo in the shape of a creature, which opens into a rectangle. */
function creatureGeometry(flock: Flock): { geometry: THREE.BufferGeometry; base: Float32Array } {
  const { points, index } = creatureMesh(flock.creature);
  const count = points.length / 4;
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(count * size), size));
  geometry.setAttribute('creature', new THREE.Float32BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => points[(i >> 1) * 4 + (i & 1)]!), 2));
  geometry.setIndex(index);
  return { geometry, base: points };
}

/** A mesh for a photo: a grid per piece, fine enough for the moving surface and the photo's curve; or one cell for each piece that stays whole. */
function tileGeometry(p: PlacedPhoto, pieces: readonly Piece[], cell: number, whole: boolean): { geometry: THREE.BufferGeometry; base: Float32Array } {
  const segments = (length: number, curve: number) => (whole ? 1 : Math.max(pieces.length > 1 ? 1 : 2, Math.ceil(length / cell), Math.ceil((length * Math.abs(curve)) / CURVE_STEP)));
  const base: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const piece of pieces) {
    const nx = segments((piece.u1 - piece.u0) * p.width, p.bend[0]);
    const ny = segments((piece.v1 - piece.v0) * p.height, p.bend[1]);
    const first = base.length / 3;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const u = piece.u0 + ((piece.u1 - piece.u0) * x) / nx;
        const v = piece.v0 + ((piece.v1 - piece.v0) * y) / ny;
        base.push((u - 0.5) * p.width, (v - 0.5) * p.height, piece.depth);
        // Textures are uploaded unflipped (row 0 = top of the photo) on every
        // backend, so the flip happens here: the tile's top samples v = crop.y.
        uvs.push(p.crop.x + u * p.crop.width, p.crop.y + (1 - v) * p.crop.height);
        if (x < nx && y < ny) {
          const a = first + y * (nx + 1) + x;
          index.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
        }
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(base.length), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return { geometry, base: new Float32Array(base) };
}
