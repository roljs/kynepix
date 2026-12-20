import { describe, expect, it } from 'vitest';
import { describeDuration, estimateExportSeconds, msPerFrameAt, probePresets, type ExportSpeed } from './presets';

const TEN_PER_MEGAPIXEL: ExportSpeed = [
  { megapixels: 1, msPerFrame: 10 },
  { megapixels: 2, msPerFrame: 20 },
];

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
    const presets = await probePresets('16:9', async () => true, { durationSeconds: 60, speed: TEN_PER_MEGAPIXEL });
    const p720 = presets.find((p) => p.resolution === '720p' && p.frameRate === 24)!;
    const p4k = presets.find((p) => p.resolution === '4K' && p.frameRate === 60)!;
    expect(p720.available && p720.slow).toBe(false);
    expect(p4k.available && p4k.slow).toBe(true);
    if (p4k.available) expect(p4k.estimateSeconds).toBeCloseTo(estimateExportSeconds(TEN_PER_MEGAPIXEL, 3840, 2160, 60, 60));
  });

  it('estimates from the measured sizes nearest to the output size', () => {
    const speed: ExportSpeed = [
      { megapixels: 0.5, msPerFrame: 8 },
      { megapixels: 2, msPerFrame: 9.5 },
      { megapixels: 8, msPerFrame: 21.5 },
    ];
    expect(msPerFrameAt(speed, 1)).toBeCloseTo(8.5);
    expect(msPerFrameAt(speed, 4)).toBeCloseTo(13.5);
    expect(msPerFrameAt(speed, 8)).toBeCloseTo(21.5);
    // Without a large sample the line through the small ones is continued.
    expect(msPerFrameAt([speed[0], speed[1]], 8)).toBeCloseTo(15.5);
    // Noise that makes the small size slower must not make large sizes look faster.
    expect(
      msPerFrameAt(
        [
          { megapixels: 0.5, msPerFrame: 12 },
          { megapixels: 2, msPerFrame: 10 },
        ],
        8,
      ),
    ).toBe(10);
  });

  it('describes durations in words', () => {
    expect(describeDuration(12)).toBe('about 12 seconds');
    expect(describeDuration(150)).toBe('about 3 minutes');
    expect(describeDuration(4 * 3600)).toBe('about 4 hours');
  });
});
