declare module 'libheif-js/wasm-bundle' {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(target: { data: Uint8ClampedArray; width: number; height: number }, cb: (result: unknown) => void): void;
    free?(): void;
  }
  const libheif: { HeifDecoder: new () => { decode(data: Uint8Array | ArrayBuffer): HeifImage[] } };
  export default libheif;
}
