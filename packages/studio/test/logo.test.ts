import { describe, expect, it } from 'vitest';
import { logoDots } from '../src/logo';

describe('logo', () => {
  it('is the same on both sides of its diagonal, at every fineness', () => {
    for (const across of [22, 35, 60]) {
      const dots = logoDots(across);
      const key = (x: number, y: number, r: number) => [x, y, r].map((v) => v.toFixed(4)).join();
      const all = new Set(dots.map((d) => key(d.x, d.y, d.r)));
      expect(dots.length).toBeGreaterThan(across * 3);
      expect(dots.filter((d) => !all.has(key(d.y, d.x, d.r)))).toEqual([]);
    }
  });
});
