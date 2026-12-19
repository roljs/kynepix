// Music analysis off the UI thread (specs/music-sync: On-device music analysis).
import { analyzeMusic } from '@kynepix/core';

self.onmessage = (e: MessageEvent<{ samples: Float32Array; sampleRate: number }>) => {
  try {
    self.postMessage({ analysis: analyzeMusic(e.data.samples, e.data.sampleRate) });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
