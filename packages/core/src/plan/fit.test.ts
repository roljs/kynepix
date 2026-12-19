import { describe, expect, it } from 'vitest';
import { centreCrop } from './layout/fit';

describe('centreCrop', () => {
  // Scenario: Landscape photo in a square slot
  it('crops a 3:2 photo equally from left and right to fill a square slot', () => {
    const c = centreCrop(3000, 2000, 1);
    expect(c.height).toBe(1);
    expect(c.width).toBeCloseTo(2 / 3);
    expect(c.x).toBeCloseTo(1 / 6);
    expect(1 - (c.x + c.width)).toBeCloseTo(c.x); // equal crop on both sides
    // Uniform scaling: the visible pixels have the slot's aspect ratio.
    expect((c.width * 3000) / (c.height * 2000)).toBeCloseTo(1);
  });

  it('crops top and bottom for a tall photo in a wide slot', () => {
    const c = centreCrop(400, 600, 16 / 9);
    expect(c.width).toBe(1);
    expect(c.y).toBeCloseTo((1 - c.height) / 2);
    expect((c.width * 400) / (c.height * 600)).toBeCloseTo(16 / 9);
  });

  it('keeps the whole photo when the aspects match', () => {
    expect(centreCrop(1600, 900, 16 / 9)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});
