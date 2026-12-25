/** Your stars' groups and galaxies as the chrome reads them: the group in view, the fall, and the black hole's card. */
import { useContext, type ReactNode } from 'react';
import type { UniverseIndex, UniverseView } from '../universe-layout';
import type { UniverseViewState } from '../universe-session';
import { GalaxyFallDoorContext, useFallDoorState } from '../voyage/galaxy/galaxy-fall-door';
import { HoleCard } from '../voyage/galaxy/galaxy-heart';
import { groupInView, nameOfGroup, ownGalaxies, systemOfPlace } from '../voyage/groups/group-view';
import { usePlaceGroups } from '../voyage/groups/use-place-groups';
import type { FriendsBeyond } from './use-friends-beyond';

export function useGalaxies({
  hasWeb,
  view,
  index,
  state,
  outerState,
  visitor,
}: {
  /** Your own Universe, 3D drawn, a star on the map. */
  readonly hasWeb: boolean;
  readonly view: UniverseView;
  readonly index: UniverseIndex;
  readonly state: UniverseViewState;
  readonly outerState: FriendsBeyond['outerState'];
  /** Given on a friend's universe. */
  readonly visitor: object | undefined;
}) {
  // Your stars have groups (#871), and the stage that draws them is up: the group in view is the stop at the whole universe.
  const groupsRead = usePlaceGroups();
  const groupStop =
    hasWeb && groupsRead !== null && view.kind === 'universe' && !outerState.on && !outerState.web
      ? groupInView(groupsRead.groups, outerState.group, systemOfPlace(index.byId, state.lastPlace?.id))
      : null;
  // From a star of a universe with groups, Back lands in the star's cluster and is named for it (#871).
  const starBackName =
    hasWeb && groupsRead !== null && view.kind === 'system'
      ? nameOfGroup(groupsRead.groups, groupsRead.groups.starIn.get(view.system.objectId)?.cluster ?? '')
      : undefined;
  // The fall into a black hole (#983), where the screen gives one: the card begins it, and while it runs the card, the chips and the
  // hints are put away and the header says what the fall says.
  const fallDoor = useContext(GalaxyFallDoorContext);
  const fall = useFallDoorState(fallDoor);
  // Inside a galaxy (#928; your own Universe, 3D drawn, the groups read naming one): the header says what the gallery's did.
  const galaxies = hasWeb ? ownGalaxies(groupsRead?.groups ?? null, Boolean(visitor)) : null;
  return { groupsRead, groupStop, starBackName, fallDoor, fall, galaxies };
}

export type Galaxies = ReturnType<typeof useGalaxies>;

/**
 * The black hole's card (#928): it is the heart of a galaxy, so it is open exactly while the person is there, in the stack of
 * sheets above the chips, and closing it goes back out to the galaxy.
 */
export function heartCardOf({
  outer,
  outerState,
  read: { galaxies, fallDoor, fall },
  view,
  card,
  sheet,
  searching,
}: {
  readonly outer: FriendsBeyond['outer'];
  readonly outerState: FriendsBeyond['outerState'];
  readonly read: Galaxies;
  readonly view: UniverseView;
  readonly card: ReactNode;
  readonly sheet: ReactNode;
  readonly searching: boolean;
}): ReactNode {
  return outer !== null &&
    galaxies !== null &&
    outerState.heart &&
    view.kind === 'system' &&
    galaxies.has(view.system.objectId) &&
    !card &&
    !sheet &&
    !searching &&
    !fall.running ? (
    // The catalogue's question for the hole has no client read yet (D-490): the card says what the hole is without one.
    <HoleCard
      name={view.system.label}
      question={null}
      inStack
      onClose={outer.store.leaveHeart}
      {...(fallDoor !== null && fall.ready ? { onFall: fallDoor.begin } : {})}
    />
  ) : null;
}
