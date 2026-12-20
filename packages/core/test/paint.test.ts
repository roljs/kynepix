// Creature colours (specs/templates/flock: Creatures have their own colours).
import { describe, expect, it } from 'vitest';
import { mainColors, parseColor, tintScheme, toLab, type Rgb } from '../src/plan/paint';

const picture = (...parts: Array<[color: string, pixels: number]>) => parts.flatMap(([c, n]) => Array.from({ length: n }, () => [...parseColor(c).map((x) => Math.round(x * 255)), 255]).flat());
const near = (a: Rgb, b: Rgb) => Math.hypot(...toLab(a).map((x, i) => x - toLab(b)[i]!));
const scheme = ['#3f6ea3', '#a9cbe2', '#2c4f7c', '#1f3558'].map(parseColor);

describe('creature colours', () => {
  it('finds the colours that cover most of a picture, not its small details', () => {
    const main = mainColors(picture(['#c03020', 400], ['#208040', 300], ['#2040a0', 200], ['#d0a020', 100], ['#ffffff', 12], ['#000000', 12]), 4);
    for (const c of ['#c03020', '#208040', '#2040a0', '#d0a020']) expect(Math.min(...main.map((m) => near(m, parseColor(c))))).toBeLessThan(0.02);
    const light = main.map((m) => toLab(m)[0]);
    expect(light).toEqual([...light].sort((a, b) => a - b));
  });

  it('copes with pictures of one colour, and with none', () => {
    expect(near(mainColors(picture(['#808080', 50]), 4)[2]!, parseColor('#808080'))).toBeLessThan(0.01);
    expect(mainColors([0, 0, 0, 0], 4)).toEqual([]);
    expect(tintScheme(scheme, [], 1)).toEqual(scheme);
  });

  // Scenarios: No influence, Full influence
  it('goes evenly from the template colours to those of the photo', () => {
    const main = mainColors(picture(['#c03020', 60], ['#f0a050', 60], ['#802010', 60], ['#f8d090', 60]), 4);
    expect(tintScheme(scheme, main, 0)).toEqual(scheme);
    const hue = (c: Rgb) => Math.atan2(toLab(c)[2], toLab(c)[1]);
    for (const c of tintScheme(scheme, main, 1)) expect(Math.abs(hue(c))).toBeLessThan(Math.PI / 2); // all warm now, none blue
    let last = scheme;
    for (let k = 0.1; k <= 1.001; k += 0.1) {
      const next = tintScheme(scheme, main, k);
      next.forEach((c, i) => expect(near(c, last[i]!)).toBeLessThan(0.12));
      last = next;
    }
  });

  it('keeps creatures visible, and their pattern readable, for a black photo', () => {
    const light = tintScheme(scheme, mainColors(picture(['#000000', 90]), 4), 1).map((c) => toLab(c)[0]);
    expect(Math.min(...light)).toBeGreaterThan(0.3);
    expect(Math.max(...light) - Math.min(...light)).toBeGreaterThan(0.03);
  });
});
