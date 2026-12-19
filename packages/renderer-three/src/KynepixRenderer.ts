// Renderer adapter (design Decision 7): draws the core's world state with
// Three.js. It decides nothing: photo placement, camera and surface shape all
// come from the scene plan and the simulator.
//
// Graphics: Three.js WebGPURenderer uses WebGPU where the device offers it and
// falls back to WebGL2 on its own (spec: Graphics capability fallback).
import { heightAt, type ScenePlan, type WorldState } from '@kynepix/core';
import * as THREE from 'three/webgpu';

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
}

interface Tile {
  photoId: string;
  mesh: THREE.Mesh;
  base: Float32Array; // world-space x, y of each vertex
  material: THREE.MeshStandardMaterial;
}

const BACKGROUND = 0x0b0d12;

export class KynepixRenderer {
  readonly backend: GraphicsBackend;
  private readonly renderer: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 500);
  private readonly sun: THREE.DirectionalLight;
  private tiles: Tile[] = [];
  private plan?: ScenePlan;
  private meshScale: number;

  private constructor(renderer: THREE.WebGPURenderer, options: RendererOptions) {
    this.renderer = renderer;
    this.backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
    this.meshScale = options.meshScale ?? 1;
    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.1));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.4);
    this.sun.position.set(-6, 8, 14);
    this.scene.add(this.sun);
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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Builds the photo world for a plan. Textures can be supplied now or later with setPhotoImage. */
  setPlan(plan: ScenePlan, images: ReadonlyMap<string, PhotoImage> = new Map()) {
    this.clearTiles();
    this.plan = plan;
    this.camera.fov = plan.camera.verticalFovDeg;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = plan.surface.shadows;
    this.sun.castShadow = plan.surface.shadows;
    if (plan.surface.shadows) {
      const extent = Math.max(plan.world.width, plan.world.height) * 0.75;
      Object.assign(this.sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 0.1, far: 80 });
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0005;
    }

    const longSide = Math.max(plan.world.width, plan.world.height);
    const cells = Math.max(4, Math.round(plan.surface.resolution * this.meshScale));
    for (const p of plan.photos) {
      const segX = Math.max(2, Math.ceil((cells * p.width) / longSide));
      const segY = Math.max(2, Math.ceil((cells * p.height) / longSide));
      const geom = new THREE.PlaneGeometry(p.width, p.height, segX, segY);
      // Map the visible (cropped) part of the photo onto the tile. Textures are
      // uploaded unflipped (row 0 = top of the photo) on every backend, so the
      // flip happens here: the tile's top edge (uv.y = 1) samples v = crop.y.
      const uv = geom.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.crop.x + uv.getX(i) * p.crop.width, p.crop.y + (1 - uv.getY(i)) * p.crop.height);
      const pos = geom.attributes.position!;
      const base = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        base[i * 2] = pos.getX(i) + p.center[0];
        base[i * 2 + 1] = pos.getY(i) + p.center[1];
      }
      const material = new THREE.MeshStandardMaterial({ color: 0x9aa3b5, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geom, material);
      mesh.position.set(p.center[0], p.center[1], 0);
      mesh.castShadow = plan.surface.shadows;
      mesh.receiveShadow = plan.surface.shadows;
      this.scene.add(mesh);
      const tile: Tile = { photoId: p.photoId, mesh, base, material };
      this.tiles.push(tile);
      const img = images.get(p.photoId);
      if (img) this.applyImage(tile, img);
    }
  }

  /** Sets or replaces one photo's image (for example a full-resolution version for export). */
  setPhotoImage(photoId: string, image: PhotoImage) {
    for (const tile of this.tiles) if (tile.photoId === photoId) this.applyImage(tile, image);
  }

  private applyImage(tile: Tile, image: PhotoImage) {
    const old = tile.material.map;
    const texture = new THREE.Texture(image as unknown as HTMLImageElement);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 8;
    texture.flipY = false; // see the uv mapping in setPlan
    texture.needsUpdate = true;
    tile.material.map = texture;
    tile.material.color.set(0xffffff);
    tile.material.needsUpdate = true;
    old?.dispose();
  }

  /** Poses the scene for a world state: surface heights and camera. */
  private pose(state: WorldState) {
    for (const tile of this.tiles) {
      const pos = tile.mesh.geometry.attributes.position!;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, heightAt(state.surface, tile.base[i * 2]!, tile.base[i * 2 + 1]!));
      pos.needsUpdate = true;
      tile.mesh.geometry.computeVertexNormals();
    }
    const c = state.camera;
    this.camera.fov = c.verticalFovDeg;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(c.position[0], c.position[1], c.position[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(c.target[0], c.target[1], c.target[2]);
    this.camera.rotateZ((c.roll * Math.PI) / 180);
  }

  /** Renders a world state and resolves once the GPU work is submitted. */
  async render(state: WorldState): Promise<void> {
    if (!this.plan) throw new Error('setPlan must be called before render');
    this.pose(state);
    await this.renderer.renderAsync(this.scene, this.camera);
  }

  get canvas(): HTMLCanvasElement | OffscreenCanvas {
    return this.renderer.domElement;
  }

  private clearTiles() {
    for (const t of this.tiles) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.material.map?.dispose();
      t.material.dispose();
    }
    this.tiles = [];
  }

  dispose() {
    this.clearTiles();
    this.renderer.dispose();
  }
}
