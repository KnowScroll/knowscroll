import { useEffect, useState } from 'react';

/** How often a running countdown redraws: often enough that the seconds never jump, rare enough to cost nothing. */
const TICK_MS = 200;

/** A steady clock in milliseconds that never goes back and does not care what the date is: how a countdown is counted. */
export const steadyClock = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/** The steady clock, redrawn while `active`, so a countdown on screen counts. */
export function useSteadyNow(active: boolean): number {
  const [now, setNow] = useState(steadyClock);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(steadyClock()), TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
