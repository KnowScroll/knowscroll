import { PlaceGroupsSchema, PlaceGroupsV2Schema, ReadPlaceGroupsSchema } from '@knowscroll/contracts';
import type { GeographyPorts, ReadOwnPlaceGroups } from './ports.js';

/**
 * Own superclusters and clusters (#871, D-446): which cluster each of the person's stars is in, and the groups' names, every
 * list in the order it formed, so the Universe can draw the levels between the web and a star and keep each group where it is.
 * A read that asks for `universe-place-groups.v2` (#975, D-492) also gets the subjects that became the person's galaxies, in the order
 * they formed; any other read gets `universe-place-groups.v1` as it always was, since a client built before galaxies would refuse
 * the new field.
 *
 * Authority: the caller's current personal scope and an active owner. Side effects: none. It reads the stored groups and the
 * system ids they name; it never wakes a run, calls a model, or forms, moves or renames anything. A star that formed before
 * grouping existed is absent until the person's next Cartographer run or the operator's backfill, so an empty answer is a normal answer.
 */
export function makeReadOwnPlaceGroups(
  p: Pick<GeographyPorts, 'withScope' | 'ownerActive' | 'store'>,
): ReadOwnPlaceGroups {
  return async (authority, input) => {
    const asked = ReadPlaceGroupsSchema.parse(input);
    const result = await p.withScope(authority, async (scope) => {
      if (!(await p.ownerActive(scope))) return undefined;
      const state = await p.store.state(scope);
      const { groups, members } = await p.store.grouping(scope);
      const answer = {
        universeId: scope.authority.universeId,
        privacyEpoch: scope.authority.privacyEpoch,
        personalWatermark: scope.revisionAtEntry,
        geography: {
          revision: state.revision,
          structureRevision: state.structureRevision,
          activityRevision: state.activityRevision,
        },
        superclusters: groups
          .filter((group) => group.level === 'supercluster')
          .map((group) => ({ id: group.id, name: group.name })),
        clusters: groups.flatMap((group) =>
          group.level === 'cluster' && group.superclusterId !== undefined
            ? [{ id: group.id, name: group.name, superclusterId: group.superclusterId }]
            : [],
        ),
        stars: members.map((member) => ({ systemId: member.systemObjectId, clusterId: member.clusterId })),
      };
      if (asked.version !== 'universe-place-groups.v2')
        return PlaceGroupsSchema.parse({ version: 'universe-place-groups.v1', ...answer });
      const galaxies = await p.store.galaxies(scope);
      return PlaceGroupsV2Schema.parse({
        version: 'universe-place-groups.v2',
        ...answer,
        galaxies: galaxies.map((galaxy) => ({ systemId: galaxy.systemObjectId, formedAt: galaxy.formedAt })),
      });
    });
    return result.kind === 'entered' && result.value
      ? ({ kind: 'read', groups: result.value } as const)
      : ({ kind: 'refused', reason: 'scope_refused' } as const);
  };
}
