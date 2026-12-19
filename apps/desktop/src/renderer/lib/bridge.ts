import type { KynepixBridge } from '../../shared/bridge';

declare global {
  interface Window {
    kynepix: KynepixBridge;
    /** Counters the end-to-end tests read. */
    kynepixStats: { analyses: number; decodes: number };
  }
}

window.kynepixStats = { analyses: 0, decodes: 0 };
export const bridge: KynepixBridge = window.kynepix;

/** The message of an error from the main process, without Electron's "Error invoking remote method" prefix. */
export function messageOf(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  return m.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
