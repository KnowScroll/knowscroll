/** Which stars of your Universe are galaxies on this stage, and what the driver draws of them. */
import { useMemo, useState } from 'react';
import type { SceneProps } from '../scene-parts';
import type { UniverseSpace } from '../space/space-model';
import type { UniverseView } from '../universe-layout';
import { galaxyWorldsOf } from './galaxy/galaxy-data';
import { ownGalaxies } from './groups/group-view';
import type { PlaceGroupsState } from './groups/use-place-groups';
import type { GalaxyAt } from './ladder';
import type { VoyageGalaxies } from './voyage-control';

/** Which stars are galaxies here, and whether the camera is to be at this one's heart. */
export function useGalaxyAt({
  groupsOn,
  groups,
  visitor,
  outerState,
  view,
}: {
  readonly groupsOn: boolean;
  readonly groups: PlaceGroupsState | null;
  readonly visitor: boolean;
  /** The outer stop's store says whether a galaxy's heart was asked for. */
  readonly outerState: { readonly heart: boolean };
  readonly view: UniverseView;
}) {
  // Your galaxies (#928): the systems the groups read names as one, where this Universe draws groups (your own, 3D). At the heart
  // only while the view is that galaxy's own: a flag left set never moves a star.
  const galaxySet = groupsOn ? ownGalaxies(groups?.groups ?? null, visitor) : null;
  const heartOn =
    outerState.heart && galaxySet !== null && view.kind === 'system' && galaxySet.has(view.system.objectId);
  const galaxyAt = useMemo<GalaxyAt | null>(
    () => (galaxySet === null ? null : { galaxies: galaxySet, heart: heartOn }),
    [galaxySet, heartOn],
  );
  return { galaxySet, heartOn, galaxyAt };
}

/** What the driver draws of the galaxies: their worlds, from the read and the layout. */
export function useGalaxyWorlds({
  groups,
  galaxySet,
  space,
  index,
}: {
  readonly groups: PlaceGroupsState | null;
  readonly galaxySet: ReadonlySet<string> | null;
  readonly space: UniverseSpace;
  readonly index: SceneProps['index'];
}): VoyageGalaxies | null {
  // The galaxies as drawn: kept the same object while nothing drawn of them changes, so the driver builds none again.
  const galaxyIds = useMemo(() => groups?.groups.read.galaxies.map((galaxy) => galaxy.systemId) ?? [], [groups]);
  const nextWorlds = useMemo<VoyageGalaxies | null>(
    () => (galaxySet === null ? null : galaxyWorldsOf(galaxyIds, space.definition.systems, index.regions, galaxySet)),
    [galaxySet, galaxyIds, space, index],
  );
  const galaxyWorlds = useKeptWorlds(nextWorlds);
  return galaxyWorlds;
}

/** The galaxies as drawn, kept the same object while nothing drawn of them changes (by their key), so the driver builds none again. */
function useKeptWorlds(next: VoyageGalaxies | null): VoyageGalaxies | null {
  const [kept, setKept] = useState(next);
  const same = (next?.key ?? null) === (kept?.key ?? null);
  // A change is taken while rendering, as React asks for a value worked out from the last render's: it settles in one more.
  if (!same) setKept(next);
  return same ? kept : next;
}
