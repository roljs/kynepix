// Photo order (specs/scene-planning: Photo order).
import { describe, expect, it } from 'vitest';
import { stream } from '../random/pcg';
import { buildVisitOrder } from './order';
import type { PhotoInfo, PhotoOrder } from './types';

const photo = (id: string, takenAt: number | undefined, modifiedAt: number): PhotoInfo => ({ id, width: 3, height: 2, takenAt, modifiedAt });
const photos = [photo('a', 400, 10), photo('b', 100, 60), photo('c', undefined, 250), photo('d', 300, 20), photo('e', 200, 30)];
const order = (o: PhotoOrder, visits = 5, pins: { pinnedFirst?: string; pinnedLast?: string } = {}) =>
  buildVisitOrder(photos, visits, stream(3, 'order'), { order: o, maxAdjacentFraction: 1, ...pins }).join('');

describe('photo order', () => {
  // Scenarios: By date taken, Photo without a capture date
  it('follows the date taken, using the date modified where a photo has none', () => expect(order('date-taken')).toBe('becda'));

  // Scenario: By date modified
  it('follows the date modified', () => expect(order('date-modified')).toBe('adebc'));

  it('starts again from the earliest photo in a longer video', () => expect(order('date-taken', 8)).toBe('becdabec'));

  // Scenario: Pinned photos in a dated order
  it('keeps pinned photos first and last', () => expect(order('date-taken', 5, { pinnedFirst: 'a', pinnedLast: 'e' })).toBe('abcde'));

  it('shuffles every photo once', () => expect([...order('shuffle')].sort().join('')).toBe('abcde'));
});
