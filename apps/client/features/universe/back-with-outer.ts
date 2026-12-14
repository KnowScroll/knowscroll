import { atHeart, escapeOneStop, type GroupStop } from './voyage/ladder';
import { backStepOf, hasBackStep, type BackStep } from './voyage/groups/group-back';
import type { GroupIndex } from './voyage/groups/group-view';
import type { OuterStop } from './voyage/outer/outer-stop';
import type { OverStop } from './voyage/over-stop';
import type { UniverseViewSession } from './universe-session';

/**
 * Something the session's own Back and Escape close before they climb: a formation story, a sheet, a card or a pick. The
 * camera history is not one: it only remembers a place the person has left (Back from a star pushes the star), and a stop out
 * of a group is not a step back to it.
 */
function somethingOpen(session: UniverseViewSession): boolean {
  const { overlay, selectedId } = session.getState();
  return Boolean(session.formation.getState().fact) || overlay !== null || selectedId !== null;
}

/** Where the person's groups stand for Back: the groups read and the group in view, or null where there are none. */
export type GroupsAt = () => { readonly groups: GroupIndex; readonly inView: GroupStop } | null;

/**
 * The Back of the new look with an outer stop: the list of every friend first, then the stops above your universe a stop at
 * a time (the outer stop, then the web), then the session's own. With groups (#871) a cluster goes out to its supercluster
 * and a supercluster to the web, where Back ends (`voyage/groups/group-back.ts`). The
 * web's history marker (`use-universe-back.web.ts`) follows `canBack`, so browser Back leaves the stop too. With the
 * switch off none of this is made: the session is handed on as it is.
 */
export function backWithOuter(
  session: UniverseViewSession,
  outer: OuterStop,
  groupsAt: GroupsAt,
  overStop: OverStop,
  galaxies: ReadonlySet<string> | null,
  momentStop: OverStop,
  fallStop: Pick<OverStop, 'close'>,
): UniverseViewSession {
  // The step Back takes now. A group stop is the whole universe's: at a star or below Back is the session's own.
  const stepOf = (): BackStep => {
    const at = session.getState().focusId === null ? groupsAt() : null;
    return backStepOf(outer.getState(), at?.groups ?? null, at?.inView ?? null, somethingOpen(session));
  };
  // One stop at a time: the list, then the outer stop down to the web (where there is one), then the web down to your stars.
  /** At the heart of a galaxy: the flag, and a galaxy in focus. */
  const heartHere = (): boolean => atHeart(outer.getState().heart, session.getState().focusId, galaxies);
  const stepBack = (): boolean => {
    // The moment a star becomes a galaxy goes to its end first: the galaxy is there already, so Back cancels nothing.
    if (momentStop.close()) return true;
    // A fall into the black hole takes Back first, while it runs: one step back or ahead (`use-galaxy-fall.ts`'s `back`).
    if (fallStop.close()) return true;
    // The heart of a galaxy (its black hole) is a stop of the galaxy: Back comes out of it to the galaxy first.
    if (heartHere()) {
      outer.leaveHeart();
      return true;
    }
    // The web is reachable with the ship's sheet open over it, which the surface holds: it is put away before the stop is left.
    if (outer.getState().web && overStop.close()) return true;
    const step = stepOf();
    switch (step.kind) {
      case 'closeList':
        outer.closeList();
        return true;
      case 'down':
        outer.down();
        return true;
      case 'group':
        outer.enterGroup(step.group);
        return true;
      case 'web':
        outer.enterWeb();
        return true;
      case 'outer':
        outer.enter();
        return true;
      case 'none':
        return false;
    }
  };
  return {
    ...session,
    canBack: () => heartHere() || hasBackStep(stepOf()) || session.canBack(),
    back: () => stepBack() || session.back(),
    escape: () => stepBack() || escapeOneStop(session, galaxies),
    subscribe: (listener) => {
      const stopSession = session.subscribe(listener);
      const stopOuter = outer.subscribe(listener);
      return () => {
        stopSession();
        stopOuter();
      };
    },
  };
}
