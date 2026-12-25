import { createContext, useContext, useSyncExternalStore } from 'react';
import type { GroupStop } from '../ladder';

/**
 * Where the person is above the universe stop: past the rim among their friends' universes (the outer stop), or at the
 * whole web (the web stop, between the two; `web/`), and whether the list of every friend is open over the outer stop.
 * A device-only flag held in memory for one signed-in Universe screen: nothing about it is stored, not in the stored
 * camera, not in the scene-return key, not in the session. It is made once per screen (`createOuterStop`) and handed
 * down by {@link OuterStopContext}; a friend's Universe and the gallery have no provider, so there is no outer stop or
 * web stop there at all, and with the trial off the provider holds null.
 */
export interface OuterStopState {
  /** At the outer stop. Never true together with `web`. */
  readonly on: boolean;
  /** At the web stop: only where {@link OuterStopState.webAllowed}. */
  readonly web: boolean;
  /** The list of every friend is open. Never true while `on` is false. */
  readonly listOpen: boolean;
  /**
   * This Universe has a web stop: the stage draws it (3D, your own Universe) and there is at least one star. The stage
   * says so ({@link OuterStop.allowWeb}); until it does, and wherever it never does, the outer stop is the first stop
   * out, as it was.
   */
  readonly webAllowed: boolean;
  /**
   * The supercluster or cluster the person was last at (#871), for a universe whose stars have groups. It is kept while the
   * person is at a star or below, so Back from a star comes down in its cluster; at the whole universe it is the stop,
   * unless `on` or `web` says the person is farther out. Null until the person has been at one; the stage then falls
   * back to the supercluster of the star they were last at.
   */
  readonly group: GroupStop | null;
  /**
   * This Universe draws the group levels (#871): the stage says so ({@link OuterStop.allowGroups}) when the account has groups
   * and 3D is drawn. Back and Escape read it, so no group stop is ever Back's while the stage is not drawing one (Simple
   * drawing, a drawing that failed, a read that has not come).
   */
  readonly groupsOn: boolean;
  /**
   * At the heart of the galaxy the person is in (#928): its black hole, the one stop of a galaxy that is no place of the map.
   * Only ever true while the camera is at a galaxy (the stage clears it when it is not); moving to any stop above clears it.
   */
  readonly heart: boolean;
}

export interface OuterStop {
  /** The same object until something changes, so a React subscription never renders for nothing. */
  readonly getState: () => OuterStopState;
  /** Go past the rim, from wherever the person is. */
  readonly enter: () => void;
  /** Go out to the web (nothing where there is no web stop). */
  readonly enterWeb: () => void;
  /** Come back to the universe, from either stop; closes the list with it. */
  readonly leave: () => void;
  /** One stop back toward the universe: from the outer stop to the web where there is one, from the web to the universe. */
  readonly down: () => void;
  /** At this supercluster or cluster, from the web or a star: leaves the outer and web stops and closes the list. */
  readonly enterGroup: (group: GroupStop) => void;
  /** To the heart of the galaxy in view; the stage clears it again when the person is not at a galaxy. */
  readonly enterHeart: () => void;
  /** Back from the heart to the galaxy. */
  readonly leaveHeart: () => void;
  /** Remembers the cluster of the star the person is going to, so Back from it comes down there. Moves no stop. */
  readonly keepGroup: (group: GroupStop | null) => void;
  /** Tells the store whether this Universe has a web stop; losing it while at the web leaves it. */
  readonly allowWeb: (allowed: boolean) => void;
  /** Tells the store whether this Universe draws the group levels. Moves no stop. */
  readonly allowGroups: (on: boolean) => void;
  readonly openList: () => void;
  readonly closeList: () => void;
  /** Calls `listener` after each change; returns the way to stop. */
  readonly subscribe: (listener: () => void) => () => void;
}

const AWAY: OuterStopState = {
  on: false,
  web: false,
  listOpen: false,
  webAllowed: false,
  group: null,
  groupsOn: false,
  heart: false,
};
const sameGroup = (a: GroupStop | null, b: GroupStop | null) => a?.level === b?.level && a?.id === b?.id;

/** Makes the flag of one screen: at rest, not past the rim, no list. */
export function createOuterStop(): OuterStop {
  let state = AWAY;
  const listeners = new Set<() => void>();
  const set = (next: Partial<OuterStopState>) => {
    const merged = { ...state, ...next };
    if (
      merged.on === state.on &&
      merged.web === state.web &&
      merged.listOpen === state.listOpen &&
      merged.webAllowed === state.webAllowed &&
      merged.groupsOn === state.groupsOn &&
      merged.heart === state.heart &&
      sameGroup(merged.group, state.group)
    )
      return;
    state = merged;
    for (const listener of [...listeners]) listener();
  };
  return {
    getState: () => state,
    enter: () => set({ on: true, web: false, listOpen: false, heart: false }),
    enterWeb: () => {
      if (state.webAllowed) set({ on: false, web: true, listOpen: false, heart: false });
    },
    leave: () => set({ on: false, web: false, listOpen: false, heart: false }),
    down: () => {
      if (state.on) set({ on: false, web: state.webAllowed, listOpen: false });
      else set({ web: false });
    },
    enterGroup: (group) => set({ on: false, web: false, listOpen: false, group, heart: false }),
    enterHeart: () => set({ heart: true }),
    leaveHeart: () => set({ heart: false }),
    keepGroup: (group) => set({ group }),
    allowWeb: (allowed) => set(allowed ? { webAllowed: true } : { webAllowed: false, web: false }),
    allowGroups: (on) => set({ groupsOn: on }),
    openList: () => {
      if (state.on) set({ listOpen: true });
    },
    closeList: () => set({ listOpen: false }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The outer stop of the signed-in Universe screen this is under; null for a visit, the gallery, or with the trial off. */
export const OuterStopContext = createContext<OuterStop | null>(null);

/** The screen's outer stop, or null: every branch the outer stop adds checks for it. */
export const useOuterStop = (): OuterStop | null => useContext(OuterStopContext);

/**
 * Whether the stage draws the web stop: the surface says `hasWeb` (your own Universe, 3D drawn, a star on the map), but the web
 * stop is the outer stop's neighbour and lives in its store, so with no store (a friend's Universe, the gallery, the trial off)
 * there is none, whatever `hasWeb` says. Everything that follows the web (its distances, its rail, the group stops) reads this,
 * never `hasWeb` alone.
 */
export const webStopOf = (outer: OuterStop | null, hasWeb: boolean): boolean => outer !== null && hasWeb;

const noop = () => () => undefined;
const getAway = () => AWAY;

/** Where the person is at the outer stop, re-rendering on a change; at rest (away) when there is none. */
export function useOuterStopState(outer: OuterStop | null): OuterStopState {
  return useSyncExternalStore(outer?.subscribe ?? noop, outer?.getState ?? getAway, getAway);
}
