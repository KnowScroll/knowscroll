import { useSyncExternalStore } from 'react';

/** How often a running countdown looks at the clock: often enough that the seconds never jump. */
const TICK_MS = 200;

/** A steady clock in milliseconds that never goes back and does not care what the date is: how a countdown is counted. */
export const steadyClock = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

const everyTick = (look: () => void) => {
  const timer = setInterval(look, TICK_MS);
  return () => clearInterval(timer);
};

/**
 * What `read` makes of the steady clock: a countdown's words, a bar's percent. The clock is looked at every tick, and the
 * caller is drawn again only when what it reads has changed, so `read` answers with a string or a number, never an object.
 */
export function useSteadyReading<T extends string | number>(read: (now: number) => T): T {
  return useSyncExternalStore(everyTick, () => read(steadyClock()));
}
