/**
 * The stops beyond a star on this stage: the store is told whether the web and the groups are drawn, and which group is
 * in view is worked out and kept.
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { SceneProps } from '../scene-parts';
import { clusterOfStar, groupInView, systemOfPlace } from './groups/group-view';
import type { PlaceGroupsState } from './groups/use-place-groups';
import { STOPS, type GroupStop, type VoyageTarget } from './ladder';
import { clampPan, type Point } from './outer/friend-field';
import { useOuterStopState, webStopOf, type OuterStop } from './outer/outer-stop';
import type { OuterFriends } from './outer/use-outer-friends';
import type { VoyageGroups } from './voyage-control';

/** Whether the web and the groups are stops of this stage, the group in view, and the friends' field's hold. */
export function useStageOuter({
  outerStop,
  hasWeb,
  groups,
  index,
  state,
  friends,
  size,
}: {
  readonly outerStop: OuterStop | undefined;
  readonly hasWeb: boolean;
  /** The superclusters and clusters drawn here; null without them (a friend's Universe, or nothing read). */
  readonly groups: PlaceGroupsState | null;
  readonly index: SceneProps['index'];
  readonly state: SceneProps['state'];
  readonly friends: OuterFriends['friends'] | undefined;
  readonly size: SceneProps['size'];
}) {
  const outer = outerStop ?? null;
  const outerState = useOuterStopState(outer);
  const outerOn = outerState.on;
  const webOn = outerState.web;
  // The store is told whether the web stop is there (the surface says: the web is drawn, and the outer stop is measured from
  // it), and tells the header, the rail and Back; it is not told that a stage that goes has none.
  useEffect(() => outer?.allowWeb(hasWeb), [outer, hasWeb]);
  useEffect(() => () => outer?.allowWeb(false), [outer]);
  // Taken from the surface's render, and not read back from the store the effect above fills: the first frame of a mount has the
  // web stop, the rail's three dots and the web's distances.
  const webAllowed = webStopOf(outer, hasWeb);
  // Your own Universe has group stops while the read holds a star and a web stop is drawn: the store is told (Back reads it).
  const groupsOn = webAllowed && groups !== null;
  useEffect(() => outer?.allowGroups(groupsOn), [outer, groupsOn]);
  useEffect(() => () => outer?.allowGroups(false), [outer]);
  // The group in view: the one the person was last at while the read holds it, else the supercluster of the star they were
  // last at (the Universe keeps that as the last place), else of the newest star. Without groups, none: the universe stop.
  const lastSystemId = systemOfPlace(index.byId, state.lastPlace?.id);
  const inView: GroupStop | null =
    groupsOn && groups !== null ? groupInView(groups.groups, outerState.group, lastSystemId) : null;
  const width = size.width;
  const height = size.height;
  // The field's pan is held where the screen still shows friends: the clamp reads where the universe rests at the stop.
  const clampOuterPan = useCallback(
    (pan: Point) =>
      friends === undefined
        ? pan
        : clampPan(
            friends,
            { viewport: { width, height }, universe: { x: width / 2, y: height * STOPS.outer.heldAt, radiusPx: 0 } },
            pan,
          ),
    [friends, width, height],
  );
  return { outer, outerState, outerOn, webOn, webAllowed, groupsOn, inView, clampOuterPan };
}

/** Remembers the cluster of the star you are in, and gives the camera, the driver and the buttons the groups in view. */
export function useStageGroups({
  outer,
  groups,
  groupsOn,
  here,
  inView,
}: {
  readonly outer: OuterStop | null;
  readonly groups: PlaceGroupsState | null;
  readonly groupsOn: boolean;
  /** Where the person is (`targetOf`). */
  readonly here: VoyageTarget;
  readonly inView: GroupStop | null;
}): VoyageGroups | null {
  // At a star or below, Back must land in the star's cluster: remember it as the person goes in (a star restored from memory
  // too). A star the read does not hold has none, so the cluster of the star before it is forgotten, not carried to it.
  const atGroupedStar = groupsOn && groups !== null && here.systemId !== null;
  const starCluster = atGroupedStar ? clusterOfStar(groups.groups, here.systemId) : undefined;
  const keptCluster = starCluster?.id ?? null;
  useEffect(() => {
    if (outer !== null && atGroupedStar)
      outer.keepGroup(keptCluster === null ? null : { level: 'cluster', id: keptCluster });
  }, [outer, atGroupedStar, keptCluster]);
  // What the camera, the driver and the buttons read of the groups; one object until the read or the group in view changes.
  const viewLevel = inView?.level;
  const viewId = inView?.id;
  const voyageGroups = useMemo<VoyageGroups | null>(
    () =>
      groups === null || viewLevel === undefined || viewId === undefined
        ? null
        : { index: groups.groups, placement: groups.placement, inView: { level: viewLevel, id: viewId } },
    [groups, viewLevel, viewId],
  );
  return voyageGroups;
}
