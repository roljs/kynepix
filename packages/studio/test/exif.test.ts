// Photo dates (specs/photo-import: Photo dates).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dateTaken } from '../src/lib/exif';
import { exif, jpeg, tiff } from './fixtures/exif';

const png = (t: Uint8Array) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(t.length);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), length, Buffer.from('eXIf'), t, Buffer.alloc(4)]));
};
const heic = (t: Uint8Array) => new Uint8Array(Buffer.concat([Buffer.from('\0\0\0\x18ftypheic....mif1heicExif iinf Exif\0'), Buffer.from([0, 0, 0, 6]), exif(t), Buffer.alloc(9)]));

const local = new Date(2023, 6, 14, 18, 30, 5).getTime();

describe('date taken', () => {
  // Scenario: Date read from a photo
  it.each([
    ['JPEG', jpeg],
    ['PNG', png],
    ['HEIC', heic],
  ])('is read from %s files, in either byte order', (_, wrap) => {
    for (const little of [true, false]) expect(dateTaken(wrap(tiff({ 0x9003: '2023:07:14 18:30:05' }, little)))).toBe(local);
  });

  it('uses the time zone and fraction of a second where the camera wrote them', () => {
    expect(dateTaken(jpeg(tiff({ 0x9003: '2023:07:14 18:30:05', 0x9011: '+02:00', 0x9291: '25' })))).toBe(Date.UTC(2023, 6, 14, 16, 30, 5, 250));
  });

  it('is unknown for photos without a usable date', () => {
    expect(dateTaken(jpeg(tiff({ 0x9003: '0000:00:00 00:00:00' })))).toBeUndefined();
    expect(dateTaken(jpeg(tiff({})))).toBeUndefined();
    expect(dateTaken(jpeg(tiff({ 0x9003: '2023:07:14 18:30:05' })).subarray(0, 40))).toBeUndefined();
    expect(dateTaken(new Uint8Array(0))).toBeUndefined();
    const fixtures = path.resolve(import.meta.dirname, '../../../apps/desktop/test/fixtures/photos');
    for (const f of ['photo-01.jpg', 'corrupted.jpg', 'phone.heic', 'square.png']) expect(() => dateTaken(new Uint8Array(readFileSync(path.join(fixtures, f))))).not.toThrow();
  });
});
