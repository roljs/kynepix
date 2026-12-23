// When a photo was taken (specs/photo-import: Photo dates). Reads only what is
// needed from the photo's EXIF block: JPEG, PNG and HEIC files all carry the
// same TIFF structure, in different wrappers.

/** Where the TIFF structure starts, or -1. */
function tiffStart(b: Uint8Array): number {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0xff && b[1] === 0xd8) {
    // JPEG: segments up to the image data.
    for (let i = 2; i + 4 <= b.length && b[i] === 0xff && b[i + 1] !== 0xda; i += 2 + view.getUint16(i + 2)) {
      if (b[i + 1] === 0xe1 && ascii(b, i + 4, 6) === 'Exif\0\0') return i + 10;
    }
    return -1;
  }
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') {
    for (let i = 8; i + 12 <= b.length; i += 12 + view.getUint32(i)) if (ascii(b, i + 4, 4) === 'eXIf') return i + 8;
    return -1;
  }
  // HEIC: the block is an item somewhere in the file; its signature is unmistakable.
  for (let i = b.indexOf(0x45); i >= 0 && i + 10 < b.length; i = b.indexOf(0x45, i + 1)) {
    if (b[i + 1] !== 0x78 || ascii(b, i, 6) !== 'Exif\0\0') continue;
    const order = ascii(b, i + 6, 4);
    if (order === 'II*\0' || order === 'MM\0*') return i + 6;
  }
  return -1;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

/** The date a photo was taken, in milliseconds since the epoch; undefined if the photo does not say. */
export function dateTaken(bytes: Uint8Array): number | undefined {
  try {
    const start = tiffStart(bytes);
    if (start < 0) return undefined;
    const tiff = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start);
    const little = tiff.getUint16(0) === 0x4949;
    /** Where each tag of a directory is described. */
    const directory = (at: number) => {
      const entries = new Map<number, number>();
      const n = tiff.getUint16(at, little);
      for (let i = 0; i < n; i++) entries.set(tiff.getUint16(at + 2 + i * 12, little), at + 2 + i * 12);
      return entries;
    };
    const pointer = directory(tiff.getUint32(4, little)).get(0x8769);
    if (pointer === undefined) return undefined;
    const exif = directory(tiff.getUint32(pointer + 8, little));
    const text = (tag: number) => {
      const entry = exif.get(tag);
      if (entry === undefined) return '';
      const n = tiff.getUint32(entry + 4, little);
      const at = n <= 4 ? entry + 8 : tiff.getUint32(entry + 8, little);
      return n > 64
        ? ''
        : ascii(bytes, start + at, n)
            .replace(/\0.*$/s, '')
            .trim();
    };
    // DateTimeOriginal, or the date the photo was digitised.
    for (const [date, zone, fraction] of [
      [0x9003, 0x9011, 0x9291],
      [0x9004, 0x9012, 0x9292],
    ] as const) {
      const m = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(text(date));
      if (!m) continue;
      const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
      if (y < 1800 || mo < 1 || mo > 12 || d < 1 || d > 31) continue; // a camera whose clock was never set
      const ms = Math.round(Number(`0.${/^\d+/.exec(text(fraction))?.[0] ?? 0}`) * 1000);
      const offset = /^([+-])(\d\d):(\d\d)$/.exec(text(zone));
      // Without a time zone, the camera's clock is taken to be this computer's.
      if (!offset) return new Date(y, mo - 1, d, h, mi, s, ms).getTime();
      return Date.UTC(y, mo - 1, d, h, mi, s, ms) - (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60_000;
    }
  } catch {
    // Damaged metadata: the photo itself may still be fine.
  }
  return undefined;
}
