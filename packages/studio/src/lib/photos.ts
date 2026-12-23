// Photo decoding (specs/photo-import, design Decision 10). JPEG and PNG use
// the browser's decoder with EXIF orientation applied; HEIC uses libheif in a
// worker. Decoded photos are kept at a working size for the GPU.
import type { ProjectPhoto } from '@kynepix/core';
import { fileName, isHeicPath } from '../importRules';
import { bridge } from './bridge';
import { dateTaken } from './exif';

/** Longest side of the decoded image kept for rendering, with up to 100 photos. */
const WORKING_SIZE = bridge.host.smallDevice ? 1024 : 2048;
/** Longest side with `count` photos: more photos are kept smaller, so that they take no more memory together. */
export const workingSize = (count: number) => Math.round(WORKING_SIZE * Math.min(1, Math.sqrt(100 / Math.max(1, count))));
export const THUMB_SIZE = 240;

export interface DecodedPhoto {
  /** Size of the photo after orientation, in pixels. */
  width: number;
  height: number;
  /** The photo at no more than its working size on its long side. */
  image: ImageBitmap;
  /** Small JPEG for lists, as an object URL. */
  thumbUrl: string;
  /** When the photo was taken, if it says. */
  takenAt?: number;
}

export class PhotoDecodeError extends Error {
  constructor(
    readonly file: string,
    reason: string,
  ) {
    super(`${file}: ${reason}`);
    this.name = 'PhotoDecodeError';
  }
}

let worker: Worker | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (v: ImageData) => void; reject: (e: Error) => void }>();

function heicWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string; width: number; height: number; data: ArrayBuffer }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(new ImageData(new Uint8ClampedArray(e.data.data), e.data.width, e.data.height));
    };
  }
  return worker;
}

function decodeHeic(bytes: Uint8Array): Promise<ImageData> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    heicWorker().postMessage({ id, bytes }, [bytes.buffer]);
  });
}

function fitWithin(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

async function thumbnail(source: ImageBitmap): Promise<string> {
  const { width, height } = fitWithin(source.width, source.height, THUMB_SIZE);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.drawImage(source, 0, 0, width, height);
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 }));
}

/** A photo made from its file again, `side` pixels long. Undefined if that is no better than its working image. */
export async function sharpPhoto(photo: ProjectPhoto, working: { width: number; height: number } | undefined, side: number): Promise<ImageBitmap | undefined> {
  const full = Math.max(photo.width, photo.height);
  if (full <= side && working && full <= Math.max(working.width, working.height)) return undefined;
  return (await decodeBitmap(photo.path, await bridge.readFile(photo.path), side)).image;
}

/** Decodes a photo upright, scaled down to at most `maxSide` on its long side. `width` and `height` are its full size. */
export async function decodeBitmap(path: string, bytes: Uint8Array, maxSide: number): Promise<{ width: number; height: number; image: ImageBitmap }> {
  const name = fileName(path);
  let full: ImageBitmap;
  try {
    if (isHeicPath(path)) {
      full = await createImageBitmap(await decodeHeic(bytes));
    } else {
      full = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' });
    }
  } catch (err) {
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    throw new PhotoDecodeError(name, `the file is damaged or is not a photo Kynepix can read${detail}`);
  }
  const { width, height } = full;
  let image = full;
  if (Math.max(width, height) > maxSide) {
    const size = fitWithin(width, height, maxSide);
    image = await createImageBitmap(full, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'high' });
    full.close();
  }
  return { width, height, image };
}

export async function decodePhoto(path: string, bytes: Uint8Array, count: number): Promise<DecodedPhoto> {
  const takenAt = dateTaken(bytes); // first: decoding may hand the bytes over to another thread
  const { width, height, image } = await decodeBitmap(path, bytes, workingSize(count));
  window.kynepixStats.decodes++;
  return { width, height, image, thumbUrl: await thumbnail(image), takenAt };
}

/** JPEG thumbnail of a project for the project list: its first photo. */
export async function projectThumbnail(photo: DecodedPhoto): Promise<Uint8Array> {
  const { width, height } = fitWithin(photo.image.width, photo.image.height, 320);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.drawImage(photo.image, 0, 0, width, height);
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
}
