// Decodes HEIC/HEIF photos with libheif (WebAssembly), off the UI thread.
// libheif applies the photo's rotation and mirroring as it decodes.
import libheif from 'libheif-js/wasm-bundle';

interface Request {
  id: number;
  bytes: Uint8Array;
}

const decoder = new libheif.HeifDecoder();

self.onmessage = (e: MessageEvent<Request>) => {
  const { id, bytes } = e.data;
  try {
    const images = decoder.decode(bytes);
    const image = images[0];
    if (!image) throw new Error('the file holds no image');
    const width = image.get_width();
    const height = image.get_height();
    const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
    image.display(target, (result: unknown) => {
      for (const im of images) im.free?.();
      if (!result) {
        self.postMessage({ id, error: 'the HEIC image could not be decoded' });
        return;
      }
      self.postMessage({ id, width, height, data: target.data.buffer }, { transfer: [target.data.buffer] });
    });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
