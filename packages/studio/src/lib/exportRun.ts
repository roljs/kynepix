// Runs an export into a file chosen by the user. Bytes stream to the main
// process, which writes a temporary file and moves it into place only when
// the export finishes (specs/video-export: Export progress and cancel).
import { isSlideId, musicGain, SLIDE_IDS, WorldSimulator, outputSize, type Project, type ScenePlan } from '@kynepix/core';
import { exportVideo, FeaturedPhotos, heldPhotoSide, KynepixRenderer, type ExportProgress, type PhotoImage } from '@kynepix/renderer-three';
import { StreamTarget, type StreamTargetChunk } from 'mediabunny';
import { bridge } from './bridge';
import { sharpPhoto } from './photos';
import { slidePicture, slidePictures } from './slides';

export interface ExportRequest {
  project: Project;
  plan: ScenePlan;
  images: ReadonlyMap<string, PhotoImage>;
  music?: AudioBuffer;
  destination: string;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

export async function runExport(r: ExportRequest): Promise<string> {
  const { width, height } = outputSize(r.project.export.resolution, r.project.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const renderer = await KynepixRenderer.create({ canvas, width, height });
  // Drawn anew: the last edit may not have reached the preview yet.
  const images = new Map([...r.images, ...(await slidePictures(r.project.slides, r.project.aspect))]);
  renderer.setPlan(r.plan, images);
  const photos = new Map(r.project.photos.map((p) => [p.id, p]));
  const featured = new FeaturedPhotos(r.plan, renderer, images, async (photoId) => {
    if (isSlideId(photoId)) return slidePicture(r.project.slides![photoId === SLIDE_IDS.opening ? 'opening' : 'closing']!, width, height);
    const photo = photos.get(photoId);
    return photo && sharpPhoto(photo, r.images.get(photoId), heldPhotoSide(r.plan, photoId, height));
  });
  const id = await bridge.export.begin(r.destination).catch((err: unknown) => {
    renderer.dispose();
    throw err;
  });
  const writable = new WritableStream<StreamTargetChunk>({ write: (chunk) => bridge.export.write(id, chunk.position, chunk.data) });
  try {
    await exportVideo({
      renderer,
      sim: new WorldSimulator(r.plan),
      width,
      height,
      frameRate: r.project.export.frameRate,
      audio: r.music,
      volume: (t) => musicGain(r.project.musicFade, r.plan.duration, t),
      target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 }),
      signal: r.signal,
      beforeFrame: (t) => featured.prepare(t),
      onProgress: r.onProgress,
    });
    return await bridge.export.finish(id);
  } catch (err) {
    await bridge.export.abort(id);
    throw err;
  } finally {
    featured.dispose();
    renderer.dispose();
  }
}
