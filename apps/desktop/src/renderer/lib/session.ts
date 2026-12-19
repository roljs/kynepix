// The open project: autosave (specs/project-storage: Automatic saving),
// decoded photos and music.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project } from '@kynepix/core';
import { bridge } from './bridge';

export const AUTOSAVE_DELAY_MS = 400;

/** Holds a project and saves every change shortly after it is made, and before the window closes. */
export function useAutosavedProject(initial: Project) {
  const [project, setProject] = useState(initial);
  const latest = useRef(initial);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await bridge.projects.save(latest.current);
      setSaveError(null);
    } catch (err) {
      dirty.current = true;
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const update = useCallback(
    (fn: (p: Project) => Project) => {
      const next = { ...fn(latest.current), updatedAt: Date.now() };
      latest.current = next;
      dirty.current = true;
      setProject(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    bridge.onBeforeClose(flush);
    return () => void flush();
  }, [flush]);

  return { project, update, flush, saveError };
}
