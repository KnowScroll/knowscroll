import { useEffect, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
/** How many screens want the whole phone now. A screen on its way out and the next one on its way in can both ask for a moment. */
let asked = 0;

function ask(change: 1 | -1): void {
  asked += change;
  for (const listener of listeners) listener();
}

const follow = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const isAway = () => asked > 0;

/** A screen that is read or watched to the edge of the phone puts the floating tab bar away while `away` is true (#1109). */
export function useTabBarAway(away: boolean): void {
  useEffect(() => {
    if (!away) return undefined;
    ask(1);
    return () => ask(-1);
  }, [away]);
}

/** Whether some screen has put the tab bar away. */
export const useIsTabBarAway = (): boolean => useSyncExternalStore(follow, isAway, isAway);
