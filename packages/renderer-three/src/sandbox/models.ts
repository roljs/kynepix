// 3D models of a package (specs/template-runtime: Models from files): glTF
// 2.0, as one .glb file or as .gltf with files beside it. Three.js's own
// loader does the work, but it would fetch pictures and buffers over the
// network, which the sandbox does not have: here they come from the package.
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three/webgpu';

export interface Model {
  /** Everything in the file's scene, ready to add to yours. */
  scene: THREE.Group;
  /** Its animations, for a THREE.AnimationMixer. */
  animations: THREE.AnimationClip[];
}

/** Compressions whose decoders need WebAssembly, which the sandbox does not allow. */
const COMPRESSED: Record<string, string> = {
  KHR_draco_mesh_compression: 'Draco',
  EXT_meshopt_compression: 'Meshopt',
  KHR_meshopt_compression: 'Meshopt',
  KHR_texture_basisu: 'KTX2',
};

/** What a model says about itself: the JSON part of a .glb, or all of a .gltf. */
function describe(bytes: ArrayBuffer): { asset?: { version?: string }; extensionsUsed?: string[] } {
  const view = new DataView(bytes);
  const binary = bytes.byteLength >= 20 && view.getUint32(0, true) === 0x46546c67;
  const json = binary ? new Uint8Array(bytes, 20, Math.min(view.getUint32(12, true), bytes.byteLength - 20)) : new Uint8Array(bytes);
  try {
    return JSON.parse(new TextDecoder().decode(json)) as ReturnType<typeof describe>;
  } catch {
    throw new Error('is not a glTF 2.0 file (.glb or .gltf)');
  }
}

/** The path in the package of a file that a model names, relative to the model. */
export function besides(model: string, uri: string): string {
  const parts = model.split('/').slice(0, -1);
  for (const p of decodeURIComponent(uri).split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  return parts.join('/');
}

/** The bytes of a data: address, without a request. */
function dataBytes(uri: string): ArrayBuffer {
  const comma = uri.indexOf(',');
  const text = uri.slice(comma + 1);
  const raw = uri.slice(0, comma).endsWith(';base64') ? atob(text) : decodeURIComponent(text);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer;
}

/** The renderer's own kind of a material, so that a template can set its nodes (colorNode and so on). */
function nodeMaterial(m: THREE.Material): THREE.Material {
  const kinds: Record<string, new () => THREE.Material> = {
    MeshStandardMaterial: THREE.MeshStandardNodeMaterial,
    MeshPhysicalMaterial: THREE.MeshPhysicalNodeMaterial,
    MeshBasicMaterial: THREE.MeshBasicNodeMaterial,
    LineBasicMaterial: THREE.LineBasicNodeMaterial,
  };
  const Kind = kinds[m.type];
  if (!Kind) return m;
  const n = new Kind() as unknown as Record<string, unknown>;
  const from = m as unknown as Record<string, unknown>;
  for (const key in from) if (!['type', 'uuid', 'id', 'version'].includes(key) && typeof from[key] !== 'function') n[key] = from[key];
  return n as unknown as THREE.Material;
}

type Internals = Omit<GLTFParser, 'json'> & {
  json: { buffers?: { uri?: string }[]; images?: { uri?: string; bufferView?: number; mimeType?: string }[] };
  loadBuffer(index: number): Promise<ArrayBuffer>;
  loadImageSource(index: number): Promise<THREE.Texture>;
};

/** Reads a model of the package. `file` gives the package's files by path. */
export async function loadModel(path: string, file: (path: string) => ArrayBuffer | undefined): Promise<Model> {
  const wrong = (e: unknown) => new Error(`the model "${path}" ${e instanceof Error ? e.message : String(e)}`);
  const bytes = file(path);
  if (!bytes) throw new Error(`the package has no file "${path}"`);
  try {
    const used = describe(bytes).extensionsUsed ?? [];
    const compressed = used.find((e) => COMPRESSED[e]);
    if (compressed) throw new Error(`uses ${COMPRESSED[compressed]} compression, which templates cannot read: export it without`);

    // The loader leaves out a picture it cannot read; a template should be told instead.
    let lost: Error | undefined;
    const loader = new GLTFLoader();
    loader.register((p) => {
      const parser = p as unknown as Internals;
      const read = (uri: string) => {
        const found = uri.startsWith('data:') ? dataBytes(uri) : file(besides(path, uri));
        if (!found) throw new Error(`needs "${besides(path, uri)}", which is not in the package`);
        return found;
      };
      const loadBuffer = parser.loadBuffer.bind(parser);
      parser.loadBuffer = async (index) => {
        const uri = parser.json.buffers![index]!.uri;
        return uri === undefined ? loadBuffer(index) : read(uri);
      };
      const images = new Map<number, Promise<ImageBitmap>>();
      parser.loadImageSource = async (index) => {
        const source = parser.json.images![index]!;
        const decode = async () => {
          const data = source.uri === undefined ? ((await parser.getDependency('bufferView', source.bufferView!)) as ArrayBuffer) : read(source.uri);
          return createImageBitmap(new Blob([data], source.mimeType ? { type: source.mimeType } : {}), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        };
        try {
          if (!images.has(index)) images.set(index, decode());
          const texture = new THREE.Texture((await images.get(index)!) as unknown as HTMLImageElement);
          texture.needsUpdate = true;
          return texture;
        } catch (e) {
          lost ??= e instanceof Error && e.message.startsWith('needs ') ? e : new Error(`has a picture that cannot be read (image ${index})`);
          throw e;
        }
      };
      return { name: 'kynepix-package-files' };
    });
    const gltf = await loader.parseAsync(bytes, '');
    if (lost) throw lost;

    const materials = new Map<THREE.Material, THREE.Material>();
    const own = (m: THREE.Material) => {
      if (!materials.has(m)) materials.set(m, nodeMaterial(m));
      return materials.get(m)!;
    };
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.material) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
    return { scene: gltf.scene as unknown as THREE.Group, animations: gltf.animations };
  } catch (e) {
    throw wrong(e);
  }
}
