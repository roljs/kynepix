import { describe, expect, it } from 'vitest';
import { Rng, stream } from './pcg';

const take = (r: Rng, n: number) => Array.from({ length: n }, () => r.nextU32());

describe('PCG32', () => {
  it('matches the reference implementation (pcg32-demo, seed 42, sequence 54)', () => {
    // First outputs of the official pcg32 demo: pcg32_srandom_r(&rng, 42u, 54u).
    expect(take(new Rng(42n, 54n), 6)).toEqual([0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e]);
  });

  it('gives the same sequence for the same seed and label', () => {
    expect(take(stream(7, 'layout'), 20)).toEqual(take(stream(7, 'layout'), 20));
  });

  it('gives independent sequences for different labels and seeds', () => {
    const a = take(stream(7, 'layout'), 20);
    expect(take(stream(7, 'order'), 20)).not.toEqual(a);
    expect(take(stream(8, 'layout'), 20)).not.toEqual(a);
  });

  it('produces floats in [0, 1) and unbiased integers in range', () => {
    const r = stream(1, 'test');
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      counts[r.int(0, 5)]!++;
    }
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
  });

  it('shuffles into a permutation without changing the input', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = stream(3, 's').shuffle(input);
    expect(out.slice().sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
