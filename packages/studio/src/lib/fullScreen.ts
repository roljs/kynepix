// Showing the preview on the whole screen (specs/scene-rendering: Full-screen preview).
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/** Milliseconds without a movement after which the controls disappear while the video plays. */
const IDLE_AFTER = 2500;

/**
 * Shows an element on the whole screen. Where the browser cannot do that for
 * anything but a video (iPhone), the element fills the window instead: the
 * caller's style for `on` covers everything else.
 */
export function useFullScreen(ref: RefObject<HTMLElement | null>, playing: boolean, onSpace: () => void) {
  const [on, setOn] = useState(false);
  const [resting, setResting] = useState(false);
  const space = useRef(onSpace);
  space.current = onSpace;

  const leave = useCallback(() => {
    setOn(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    if (on) return leave();
    setOn(true);
    void ref.current?.requestFullscreen?.().catch(() => undefined);
  }, [on, leave, ref]);

  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    const stir = () => {
      setResting(false);
      clearTimeout(timer);
      timer = setTimeout(() => setResting(true), IDLE_AFTER);
    };
    const changed = () => {
      if (!document.fullscreenElement) setOn(false);
    };
    const key = (e: KeyboardEvent) => {
      stir();
      if (e.key === 'Escape') leave();
      // Space plays and pauses wherever the focus is, like in any video player.
      else if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) space.current();
      }
    };
    // A button that has the focus acts when the space bar is let go.
    const keyUp = (e: KeyboardEvent) => e.key === ' ' && e.preventDefault();
    stir();
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', key, true);
    document.addEventListener('keyup', keyUp, true);
    document.addEventListener('pointermove', stir);
    document.addEventListener('pointerdown', stir);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('keyup', keyUp, true);
      document.removeEventListener('pointermove', stir);
      document.removeEventListener('pointerdown', stir);
    };
  }, [on, leave]);

  return { on, idle: on && playing && resting, toggle };
}
