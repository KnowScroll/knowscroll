import { useEffect, useSyncExternalStore } from 'react';
import type { Late } from './late';
import { lateStage } from './stage/load-stage';

/** What is loaded late, or null until it is there. The words of a Scroll never wait for it. */
export function useLate<Value>(late: Late<Value>): Value | null {
  useEffect(() => late.load(), [late]);
  return useSyncExternalStore(late.follow, late.now, late.now);
}

/** Whether it was given up, although the network is there. */
export const useMissing = (late: Late<unknown>): boolean =>
  useSyncExternalStore(late.follow, late.missing, late.missing);

/** Loads the drawings before they are needed: a cover will be shown soon. */
export const prepareStage = (): void => lateStage.load();
