/**
 * Where Back and Escape go at the whole universe of a person with groups (#871), one stop at a time: the list of friends
 * closes, the outer stop comes down to the web, a cluster goes out to its supercluster, a supercluster goes out to the web.
 * The web is the end of it: Back there does nothing, because it would otherwise come down to the group Back has just left
 * and the browser's history marker would never be taken off. The web is left by a step in, a supercluster's name, "You are
 * here" or the rail. Pure: the screen carries the step out (`universe-screen.tsx`).
 */
import type { GroupStop } from '../ladder';
import type { OuterStopState } from '../outer/outer-stop';
import { outwardOfGroup, type GroupIndex } from './group-view';

export type BackStep =
  | { readonly kind: 'closeList' }
  /** One stop down from the outer stop (to the web, where there is one), or from the web of an account without groups. */
  | { readonly kind: 'down' }
  | { readonly kind: 'group'; readonly group: GroupStop }
  | { readonly kind: 'web' }
  | { readonly kind: 'outer' }
  | { readonly kind: 'none' };

/**
 * The step Back takes. `inView` is the group in view at the whole universe (null where there are none); the stops are drawn
 * only where the stage says so (`OuterStopState.groupsOn`). `sessionHasMore` is the session having something open to close
 * (a formation story, a sheet, a card, a pick; not the camera history, which only remembers a place the person has left): at
 * a group stop and at the web that comes first, as it did at the whole universe, so Escape closes what is open before it climbs a stop.
 */
export function backStepOf(
  state: OuterStopState,
  groups: GroupIndex | null,
  inView: GroupStop | null,
  sessionHasMore = false,
): BackStep {
  if (state.listOpen) return { kind: 'closeList' };
  const stops = state.groupsOn && groups !== null && inView !== null ? { groups, inView } : null;
  if (state.on) return { kind: 'down' };
  // The web is reachable with a card, a sheet or a pick open over it: those close first, as they do at a group stop, and the
  // stop is left by the press after.
  if (state.web) return stops === null && !sessionHasMore ? { kind: 'down' } : { kind: 'none' };
  if (stops === null || sessionHasMore) return { kind: 'none' };
  const above = outwardOfGroup(stops.groups, stops.inView);
  if (above !== null) return { kind: 'group', group: above };
  return state.webAllowed ? { kind: 'web' } : { kind: 'outer' };
}

/** Whether Back has a step at all: the screen's `canBack`. */
export const hasBackStep = (step: BackStep): boolean => step.kind !== 'none';
