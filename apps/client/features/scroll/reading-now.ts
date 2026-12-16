import { useEffect, useSyncExternalStore } from 'react';

/** How many readers are on the screen with nothing over them: one, or none. */
let readers = 0;
const listeners = new Set<() => void>();
function change(by: number) {
  readers += by;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** For the reader of a Scroll: while `reading`, the rest of the app knows that somebody reads. */
export function useReadingNow(reading: boolean): void {
  useEffect(() => {
    if (!reading) return;
    change(1);
    return () => change(-1);
  }, [reading]);
}

/** Whether a Scroll is being read. The page's address can't say it: a Scroll is read in Explore at Explore's own address. */
export const useIsReading = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => readers > 0,
    () => false,
  );
