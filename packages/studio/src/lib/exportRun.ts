// Runs an export into a file chosen by the user. Bytes stream to the main
// process, which writes a temporary file and moves it into place only when
// the export finishes (specs/video-export: Export progress and cancel).
import { isSlideId, musicGain, SLIDE_IDS, WorldSimulator, outputSize, type Project, type ScenePlan } from '@kynepix/core';
import { exportVideo, FeaturedPhotos, heldPhotoSide, KynepixRenderer, TemplateFailure, type ExportProgress, type PhotoImage, type TemplateSounds } from '@kynepix/renderer-three';
import { StreamTarget, type StreamTargetChunk } from 'mediabunny';
import { bridge } from './bridge';
import { sharpPhoto } from './photos';
import { slidePicture, slidePictures } from './slides';

export interface ExportRequest {
  project: Project;
  plan: ScenePlan;
  images: ReadonlyMap<string, PhotoImage>;
  music?: AudioBuffer;
  /** The template's own sounds, without their fades. */
  sounds?: Omit<TemplateSounds, 'fade'>;
  destination: string;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

export async function runExport(r: ExportRequest): Promise<string> {
  const { width, height } = outputSize(r.project.export.resolution, r.project.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // A video must not be made without what the template's code draws: a failure stops the export.
  let failure: TemplateFailure | undefined;
  const renderer = await KynepixRenderer.create({ canvas, width, height, onTemplateFailure: (e) => (failure = e) });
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
      sounds: r.sounds && { ...r.sounds, fade: (t) => musicGain(r.project.musicFade, r.plan.duration, t) },
      beforeFrame: async (t) => {
        if (failure) throw new Error(`The template’s own code stopped: ${failure.message}`);
        await featured.prepare(t);
      },
      onProgress: r.onProgress,
    });
    if (failure) throw new Error(`The template’s own code stopped: ${(failure as TemplateFailure).message}`);
    return await bridge.export.finish(id);
  } catch (err) {
    await bridge.export.abort(id);
    throw err;
  } finally {
    featured.dispose();
    renderer.dispose();
  }
}
