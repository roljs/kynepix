// Runs an export into a file chosen by the user. Bytes stream to the main
// process, which writes a temporary file and moves it into place only when
// the export finishes (specs/video-export: Export progress and cancel).
import { WorldSimulator, outputSize, type Project, type ScenePlan } from '@kynepix/core';
import { exportVideo, KynepixRenderer, type ExportProgress, type PhotoImage } from '@kynepix/renderer-three';
import { StreamTarget, type StreamTargetChunk } from 'mediabunny';
import { bridge } from './bridge';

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
  renderer.setPlan(r.plan, r.images);
  const id = await bridge.export.begin(r.destination);
  const writable = new WritableStream<StreamTargetChunk>({
    write: (chunk) => bridge.export.write(id, chunk.position, chunk.data),
  });
  try {
    await exportVideo({
      renderer,
      sim: new WorldSimulator(r.plan),
      width,
      height,
      frameRate: r.project.export.frameRate,
      audio: r.music,
      target: new StreamTarget(writable, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
      signal: r.signal,
      onProgress: r.onProgress,
    });
    return await bridge.export.finish(id);
  } catch (err) {
    await bridge.export.abort(id);
    throw err;
  } finally {
    renderer.dispose();
  }
}
