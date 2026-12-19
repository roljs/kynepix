// Seeded randomness (design.md, Decision 3).
//
// PCG32 (O'Neill, pcg-random.org): 64-bit state, 32-bit output. Independent
// streams are derived from (seed, label) so that, for example, re-rolling one
// camera move cannot change the layout or any other move.

const MASK64 = (1n << 64n) - 1n;
const MULT = 6364136223846793005n;

/** 64-bit FNV-1a over a string's UTF-16 code units, then a SplitMix64 finaliser. */
function hash64(text: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * 0x100000001b3n) & MASK64;
  }
  return splitmix64(h);
}

function splitmix64(x: bigint): bigint {
  let z = (x + 0x9e3779b97f4a7c15n) & MASK64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return z ^ (z >> 31n);
}

export class Rng {
  private state = 0n;
  private readonly inc: bigint;

  constructor(initState: bigint, sequence: bigint) {
    this.inc = ((sequence << 1n) | 1n) & MASK64;
    this.nextU32();
    this.state = (this.state + (initState & MASK64)) & MASK64;
    this.nextU32();
  }

  /** Next 32-bit unsigned integer. */
  nextU32(): number {
    const old = this.state;
    this.state = (old * MULT + this.inc) & MASK64;
    const xorshifted = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
    const rot = Number(old >> 59n);
    return ((xorshifted >>> rot) | (xorshifted << ((32 - rot) & 31))) >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** Uniform float in [min, max]. */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max] (inclusive), unbiased. */
  int(min: number, max: number): number {
    const span = max - min + 1;
    if (span <= 0 || !Number.isFinite(span)) throw new RangeError(`invalid integer range ${min}..${max}`);
    const limit = Math.floor(4294967296 / span) * span;
    let x = this.nextU32();
    while (x >= limit) x = this.nextU32();
    return min + (x % span);
  }

  /** One element of a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('cannot pick from an empty list');
    return items[this.int(0, items.length - 1)]!;
  }

  /** One element chosen with probability proportional to its weight. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T {
    const total = items.reduce((s, it) => s + weight(it), 0);
    if (!(total > 0)) throw new RangeError('weights must sum to a positive number');
    let r = this.next() * total;
    for (const it of items) {
      r -= weight(it);
      if (r < 0) return it;
    }
    return items[items.length - 1]!;
  }

  /** A shuffled copy (Fisher-Yates). */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }
}

/** The random stream for `label` under `seed`. Same inputs, same sequence; different labels are independent. */
export function stream(seed: number, label: string): Rng {
  const h = hash64(`${seed >>> 0}/${label}`);
  return new Rng(h, splitmix64(h ^ 0x5851f42d4c957f2dn));
}

/** Whether a number is a valid project seed (an unsigned 32-bit integer). */
export function isSeed(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
}
