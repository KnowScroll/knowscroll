import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Staging } from '@knowscroll/scroll-model/stage';
import { needsMoreThings } from '@knowscroll/scroll-stage/more-names';
import type { MoreArt } from '@knowscroll/scroll-stage/more-things';
import type { Late } from './late';
import { lateMoreThings, lateStage } from './stage/load-stage';

/** What is loaded late, or null until it is there. The words of a Scroll never wait for it. */
export function useLate<Value>(late: Late<Value>): Value | null {
  useEffect(() => late.load(), [late]);
  return useSyncExternalStore(late.follow, late.now, late.now);
}

const useNeedsMoreThings = (staging: Staging): boolean => useMemo(() => needsMoreThings(staging), [staging]);

/**
 * The drawings of the objects and machines, or null while they are not here or nothing in this staging needs them. They are asked for as
 * soon as the staging is known, long before the reader comes to the picture that shows one.
 */
export function useMoreThings(staging: Staging): MoreArt | null {
  const needed = useNeedsMoreThings(staging);
  useEffect(() => {
    if (needed) lateMoreThings.load();
  }, [needed]);
  const things = useSyncExternalStore(lateMoreThings.follow, lateMoreThings.now, lateMoreThings.now);
  return needed ? things : null;
}

/** Whether it was given up, although the network is there. */
const useMissing = (late: Late<unknown>): boolean => useSyncExternalStore(late.follow, late.missing, late.missing);

/** Whether drawings were given up that this staging needs. What another cover on the page lost is nothing to this one. */
export function useMissingDrawings(staging: Staging): boolean {
  const needed = useNeedsMoreThings(staging);
  const stage = useMissing(lateStage);
  const things = useMissing(lateMoreThings);
  return stage || (needed && things);
}

/** Loads the drawings before they are needed: a Scroll is being opened. */
export const prepareStage = (): void => lateStage.load();
