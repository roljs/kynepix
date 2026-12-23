import type { Plugin } from 'vite';
/** Runs in the sandboxed frame. */
export const FRAME_SCRIPT: string;
/** The frame's script as a security policy source: its hash. */
export const FRAME_HASH: string;
/** Provides `virtual:kynepix-sandbox`: the template runtime and the frame's script. */
export function kynepixSandbox(): Plugin;
