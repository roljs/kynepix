// Photo visit order (specs/scene-planning: every photo featured, pins, revisits).
import type { Rng } from '../random/pcg';
import type { PhotoInfo, PhotoOrder } from './types';

export interface OrderOptions {
  order: PhotoOrder;
  pinnedFirst?: string;
  pinnedLast?: string;
  /** Whether two photos are neighbours in the world (used to make flights cross it). */
  adjacent?: (a: string, b: string) => boolean;
  /** Largest share of consecutive visits that may be between neighbours. */
  maxAdjacentFraction?: number;
}

const SHUFFLE_ATTEMPTS = 300;

/** Number of consecutive pairs in `seq` that are neighbours (including the join to `before`). */
function adjacentPairs(seq: string[], adjacent: (a: string, b: string) => boolean, before?: string): number {
  let n = 0;
  let prev = before;
  for (const id of seq) {
    if (prev !== undefined && adjacent(prev, id)) n++;
    prev = id;
  }
  return n;
}

function moveTo<T>(arr: T[], item: T, index: number) {
  const i = arr.indexOf(item);
  if (i < 0) return;
  arr.splice(i, 1);
  arr.splice(index < 0 ? arr.length : index, 0, item);
}

/** The date photos are ordered by. A photo without a capture date uses the date its file was last changed. */
const dateOf = (order: 'date-taken' | 'date-modified') => (p: PhotoInfo) => (order === 'date-taken' ? (p.takenAt ?? p.modifiedAt) : p.modifiedAt);

/** One pass through `ids` in the template's base order, with pins applied. */
function basePass(ids: string[], photos: PhotoInfo[], opts: OrderOptions, rng: Rng, first: boolean, last: boolean): string[] {
  let pass: string[];
  if (opts.order === 'shuffle') pass = rng.shuffle(ids);
  else if (opts.order !== 'sequence') {
    const date = dateOf(opts.order);
    const byId = new Map(photos.map((p) => [p.id, date(p)]));
    pass = ids
      .map((id, i) => ({ id, i, t: byId.get(id) }))
      .sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity) || a.i - b.i)
      .map((x) => x.id);
  } else pass = ids.slice();
  if (first && opts.pinnedFirst !== undefined) moveTo(pass, opts.pinnedFirst, 0);
  if (last && opts.pinnedLast !== undefined) moveTo(pass, opts.pinnedLast, -1);
  return pass;
}

/**
 * Chooses the order of `visits` photo visits. Every photo is featured once
 * before any photo is featured again; later passes are reshuffled (shuffle
 * order) or repeated (date and sequence order). A photo is never featured
 * twice in a row.
 */
export function buildVisitOrder(photos: PhotoInfo[], visits: number, rng: Rng, opts: OrderOptions): string[] {
  const ids = photos.map((p) => p.id);
  const n = ids.length;
  if (visits < n) throw new RangeError(`need at least ${n} visits to feature every photo, got ${visits}`);
  const order: string[] = [];
  while (order.length < visits) {
    const remaining = visits - order.length;
    const isFirst = order.length === 0;
    const isLast = remaining <= n;
    const prev = order[order.length - 1];
    const candidate = () => {
      const fullFinalPass = isLast && remaining === n;
      let pass = basePass(ids, photos, opts, rng, isFirst, fullFinalPass);
      if (isLast && !fullFinalPass && opts.pinnedLast !== undefined) {
        // Partial final pass: fill it from the other photos, then end on the pinned one.
        pass = pass.filter((id) => id !== opts.pinnedLast).slice(0, remaining - 1);
        pass.push(opts.pinnedLast);
      } else {
        pass = pass.slice(0, remaining);
      }
      // Never feature the same photo twice in a row across passes.
      if (!isFirst && pass[0] === prev) {
        const lockedEnd = isLast && opts.pinnedLast !== undefined ? 1 : 0;
        const j = pass.length - 1 - lockedEnd >= 1 ? 1 : -1;
        if (j > 0) [pass[0], pass[j]] = [pass[j]!, pass[0]!];
        else pass[0] = ids.find((id) => id !== prev && id !== pass[1])!;
      }
      return pass;
    };

    let best = candidate();
    if (opts.order === 'shuffle' && opts.adjacent && opts.maxAdjacentFraction !== undefined) {
      const limit = Math.floor(opts.maxAdjacentFraction * (best.length - (isFirst ? 1 : 0)));
      let bestScore = adjacentPairs(best, opts.adjacent, prev);
      for (let a = 0; a < SHUFFLE_ATTEMPTS && bestScore > limit; a++) {
        const c = candidate();
        const s = adjacentPairs(c, opts.adjacent, prev);
        if (s < bestScore) {
          best = c;
          bestScore = s;
        }
      }
    }
    order.push(...best);
  }
  return order;
}
