import { expect, it } from 'vitest';
import { storedAs } from './VideoExporter';

// Requirement: Size of videos with particles
it('stores flying grains more coarsely than photos, without a sudden change', () => {
  const at = (time: number) => (storedAs({ time, duration: 5 }) as { avc: { quantizer: number } }).avc.quantizer;
  expect(storedAs(undefined)).toBeUndefined(); // photos: the encoder's own setting
  expect(at(0)).toBe(16);
  expect(at(2.5)).toBe(30);
  expect(at(5)).toBe(16);
  for (let t = 0; t < 5; t += 1 / 30) expect(Math.abs(at(t + 1 / 30) - at(t))).toBeLessThanOrEqual(1);
});
