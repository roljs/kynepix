// The template's picture of a move, drawn over the app's own frame: a quad
// that covers the frame, as opaque as the template's share of it.
import * as THREE from 'three/webgpu';

export class SceneOverlay {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  private texture?: THREE.Texture;

  constructor() {
    // Pictures are stored top row first: the top of the frame takes the first row.
    const geometry = new THREE.PlaneGeometry(2, 2);
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const quad = new THREE.Mesh(geometry, this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** Draws the picture over what is on the canvas, then lets it go. */
  draw(renderer: THREE.WebGPURenderer, bitmap: ImageBitmap, share: number) {
    const old = this.texture;
    const texture = new THREE.Texture(bitmap as unknown as HTMLImageElement);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.flipY = false;
    texture.needsUpdate = true;
    this.material.map = texture;
    this.material.opacity = share;
    this.material.needsUpdate = texture !== old;
    this.texture = texture;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = clear;
    old?.dispose();
    (old?.image as ImageBitmap | undefined)?.close();
  }

  dispose() {
    this.texture?.dispose();
    (this.texture?.image as ImageBitmap | undefined)?.close();
    this.material.dispose();
  }
}
