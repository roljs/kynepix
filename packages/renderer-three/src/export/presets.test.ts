import { describe, expect, it } from 'vitest';
import { describeDuration, estimateExportSeconds, probePresets } from './presets';

describe('export presets', () => {
  // Scenario: Encoder cannot do 4K
  it('shows 4K as unavailable when the encoder supports at most 1440p', async () => {
    const presets = await probePresets('16:9', async (q) => Math.min(q.width, q.height) <= 1440);
    const fourK = presets.filter((p) => p.resolution === '4K');
    expect(fourK).toHaveLength(5);
    for (const p of fourK) {
      expect(p.available).toBe(false);
      if (!p.available) expect(p.reason).toMatch(/can't make 4K video/);
    }
    expect(presets.filter((p) => p.resolution !== '4K').every((p) => p.available)).toBe(true);
  });

  it('treats a failing probe as unavailable', async () => {
    const presets = await probePresets('1:1', async () => {
      throw new Error('no encoder');
    });
    expect(presets.every((p) => !p.available)).toBe(true);
  });

  it('marks presets slower than real time with an estimate', async () => {
    // 10 ms per megapixel-frame: 720p24 runs at ~0.2x real time, 4K60 at ~5x.
    const presets = await probePresets('16:9', async () => true, { durationSeconds: 60, speed: { msPerMegapixelFrame: 10 } });
    const p720 = presets.find((p) => p.resolution === '720p' && p.frameRate === 24)!;
    const p4k = presets.find((p) => p.resolution === '4K' && p.frameRate === 60)!;
    expect(p720.available && p720.slow).toBe(false);
    expect(p4k.available && p4k.slow).toBe(true);
    if (p4k.available) expect(p4k.estimateSeconds).toBeCloseTo(estimateExportSeconds({ msPerMegapixelFrame: 10 }, 3840, 2160, 60, 60));
  });

  it('describes durations in words', () => {
    expect(describeDuration(12)).toBe('about 12 seconds');
    expect(describeDuration(150)).toBe('about 3 minutes');
    expect(describeDuration(4 * 3600)).toBe('about 4 hours');
  });
});
