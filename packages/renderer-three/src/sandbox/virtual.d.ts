// The module the sandbox plugin provides (sandbox-plugin.mjs).
declare module 'virtual:kynepix-sandbox' {
  /** The template runtime, bundled with Three.js, as the text of a classic script. */
  export const runtime: string;
  /** The script that runs in the sandboxed frame. */
  export const frameScript: string;
  /** Its hash, as a security policy source. */
  export const frameHash: string;
}
