/**
 * The level rail of this stage: the stops it lists, what its group dots do, and the boxes it takes from the names and
 * the buttons.
 */
import { useMemo } from 'react';
import type { SceneProps } from '../scene-parts';
import { groupForRail } from './groups/group-view';
import type { PlaceGroupsState } from './groups/use-place-groups';
import type { GalaxyAt, GroupStop, Stop } from './ladder';
import { railBoxes, railTargets } from './level-rail';
import type { OuterStop } from './outer/outer-stop';
import { railOf, type OuterSwitch } from './rail-stops';
import { safeStrips } from './stage-room';
import { useSideInsets } from './use-side-insets';

/** The rail's stops and switch, the side insets, and where the rail stands. */
export function useStageRail({
  stop,
  systemId,
  galaxyAt,
  visitor,
  outer,
  webAllowed,
  groupsOn,
  groups,
  inView,
  size,
  desktop,
}: {
  readonly stop: Stop;
  readonly systemId: string | null;
  readonly galaxyAt: GalaxyAt | null;
  readonly visitor: boolean;
  readonly outer: OuterStop | null;
  readonly webAllowed: boolean;
  readonly groupsOn: boolean;
  readonly groups: PlaceGroupsState | null;
  readonly inView: GroupStop | null;
  readonly size: SceneProps['size'];
  readonly desktop: boolean;
}) {
  // In a galaxy the rail lists "Galaxy", and a star of one has no ground to land on.
  const inGalaxy =
    galaxyAt !== null &&
    systemId !== null &&
    galaxyAt.galaxies.has(systemId) &&
    (stop === 'galaxy' || stop === 'star' || stop === 'planet');
  const rail = useMemo(
    () =>
      railOf(stop, {
        otherUniverses: outer !== null,
        ground: !visitor && !inGalaxy,
        web: webAllowed,
        groups: groupsOn,
        galaxy: inGalaxy,
      }),
    [stop, outer, visitor, webAllowed, groupsOn, inGalaxy],
  );
  // The rail's switch: with groups, "Supercluster" and "Cluster" go to those of where the person is (the star in view, else
  // the group in view). Without, none, as the rail was.
  const railSwitch = useMemo<OuterSwitch | null>(() => {
    if (outer === null) return null;
    const base = { enter: outer.enter, leave: outer.leave, enterWeb: outer.enterWeb, leaveHeart: outer.leaveHeart };
    if (!groupsOn || groups === null || inView === null) return base;
    return {
      ...base,
      enterGroup: (level) => {
        const group = groupForRail(groups.groups, level, { systemId, group: inView });
        if (group !== null) outer.enterGroup(group);
      },
    };
  }, [outer, groupsOn, groups, inView, systemId]);
  // A notch or cutout at a side (landscape) takes that strip: the sky draws under it, but the rail, the names and the buttons
  // stand inside it.
  const insets = useSideInsets();
  const strips = useMemo(
    () => safeStrips(size, { left: insets.left, right: insets.right }),
    [size, insets.left, insets.right],
  );
  const railMarks = useMemo(
    () => [...railBoxes(rail, size, desktop, insets.right), ...strips],
    [rail, size, desktop, insets.right, strips],
  );
  const railHits = useMemo(
    () => [...railTargets(rail, size, desktop, insets.right), ...strips],
    [rail, size, desktop, insets.right, strips],
  );
  return { rail, railSwitch, insets, railMarks, railHits };
}
