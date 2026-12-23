// EXIF blocks for tests.

/** A minimal EXIF block with the given text tags in its Exif directory. */
export function tiff(tags: Record<number, string>, little = true): Uint8Array {
  const entries = Object.entries(tags).map(([k, v]) => ({ tag: Number(k), text: `${v}\0` }));
  const data = 26 + 2 + entries.length * 12 + 4;
  const b = new Uint8Array(data + entries.reduce((n, e) => n + e.text.length, 0));
  const v = new DataView(b.buffer);
  b.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  v.setUint16(2, 42, little);
  v.setUint32(4, 8, little);
  v.setUint16(8, 1, little);
  v.setUint16(10, 0x8769, little);
  v.setUint16(12, 4, little);
  v.setUint32(14, 1, little);
  v.setUint32(18, 26, little);
  v.setUint16(26, entries.length, little);
  let at = data;
  entries.forEach((e, i) => {
    const o = 28 + i * 12;
    v.setUint16(o, e.tag, little);
    v.setUint16(o + 2, 2, little);
    v.setUint32(o + 4, e.text.length, little);
    if (e.text.length <= 4) b.set(Buffer.from(e.text), o + 8);
    else {
      v.setUint32(o + 8, at, little);
      b.set(Buffer.from(e.text), at);
      at += e.text.length;
    }
  });
  return b;
}

export const exif = (t: Uint8Array) => Buffer.concat([Buffer.from('Exif\0\0'), t]);
/** Just enough of a JPEG to carry the block. */
export const jpeg = (t: Uint8Array) => {
  const block = exif(t);
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(block.length + 2, 10);
  return new Uint8Array(Buffer.concat([head, block, Buffer.from([0xff, 0xda, 0, 0])]));
};

/** A JPEG file with the date it was taken added. */
export function withDate(file: Buffer, date: string): Buffer {
  const block = exif(tiff({ 0x9003: date }));
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(block.length + 2, 2);
  return Buffer.concat([file.subarray(0, 2), head, block, file.subarray(2)]);
}
