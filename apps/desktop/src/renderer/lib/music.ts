// Music loading (specs/music-sync). The track is decoded on the device; its
// analysis runs in a worker and is stored in the project.
import type { MusicAnalysis } from '@kynepix/core';
import { fileName } from '../../shared/importRules';

/** Sample rate used for export (AAC at 48 kHz). */
export const MUSIC_RATE = 48000;

export interface LoadedMusic {
  buffer: AudioBuffer;
  /** Object URL for the preview's audio element. */
  url: string;
}

export class MusicDecodeError extends Error {
  constructor(file: string) {
    super(`${file} could not be read. Choose an MP3, AAC (M4A) or WAV file.`);
    this.name = 'MusicDecodeError';
  }
}

const MIME: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav' };

export async function decodeMusic(path: string, bytes: Uint8Array): Promise<LoadedMusic> {
  const ctx = new OfflineAudioContext(2, 1, MUSIC_RATE);
  let buffer: AudioBuffer;
  try {
    buffer = await ctx.decodeAudioData(bytes.slice().buffer);
  } catch {
    throw new MusicDecodeError(fileName(path));
  }
  if (buffer.duration < 1) throw new MusicDecodeError(fileName(path));
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[ext] ?? 'audio/mpeg' }));
  return { buffer, url };
}

export function analyse(buffer: AudioBuffer): Promise<MusicAnalysis> {
  const mono = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) mono[i]! += d[i]! / buffer.numberOfChannels;
  }
  window.kynepixStats.analyses++;
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<MusicAnalysis>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<{ analysis?: MusicAnalysis; error?: string }>) => {
      worker.terminate();
      if (e.data.analysis) resolve(e.data.analysis);
      else reject(new Error(e.data.error ?? 'analysis failed'));
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message));
    };
    worker.postMessage({ samples: mono, sampleRate: buffer.sampleRate }, [mono.buffer]);
  });
}
