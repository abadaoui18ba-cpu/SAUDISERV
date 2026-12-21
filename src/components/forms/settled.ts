import { useEffect, useState } from 'react';

/** How long typing pauses before what follows it catches up: about a keystroke's gap. */
export const TYPING_PAUSE_MS = 300;

/**
 * A value that follows another once it has stopped changing for a moment. The measurement
 * sheets' figure and warnings follow what is typed this way, so a number on its way (16 for
 * 160) neither shrinks the figure nor flashes a warning.
 */
export function useSettled<T>(value: T, ms: number = TYPING_PAUSE_MS): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, settled, ms]);
  return settled;
}
