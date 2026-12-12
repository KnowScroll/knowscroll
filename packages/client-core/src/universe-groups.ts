import { PlaceGroupsV2Schema, type PlaceGroupsV2 } from '@knowscroll/contracts';
import { apiProblem } from './api-client';
import type { AccountScope } from './account-scope';

/** The read as the device asks for it (`universe-place-groups.v2`, #975): the groups, and the subjects that became the person's galaxies. */
export type PlaceGroups = PlaceGroupsV2;

export type PlaceGroupsRead =
  | { readonly status: 'ready'; readonly groups: PlaceGroups }
  | {
      readonly status: 'unavailable';
      readonly reason: 'network' | 'authority' | 'invalid' | 'temporarily_unavailable';
    };

const AUTHORITY_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'SCOPE_MISMATCH',
  'PRIVACY_EPOCH_CHANGED',
  'UNIVERSE_UNAVAILABLE',
];

/**
 * Reads the person's own superclusters and clusters (`POST /v1/universe/places/groups/read`, #871): which cluster each of
 * their stars is in, and each group's name, and the subjects that became their galaxies (#975; the device parses them and draws
 * nothing for them yet). An empty answer is "no groups yet", not a failure.
 *
 * Authority: the actual scope's own session; the reply must name the same universe and epoch, so an answer meant for
 * another account or an earlier epoch is never returned. Side effects: none, and nothing is kept here: a star never
 * changes cluster, but the caller owns whatever it lays out from this read and drops it with its scope. Failure: a typed
 * `unavailable` outcome, never retried here; the caller reads again when its screen opens or the geography changes.
 */
export async function readPlaceGroups(scope: AccountScope, signal?: AbortSignal): Promise<PlaceGroupsRead> {
  if (!scope.active) return { status: 'unavailable', reason: 'authority' };
  try {
    const raw = await scope.api.geography.placeGroups(
      { version: 'universe-place-groups.v2' },
      signal ? { signal } : undefined,
    );
    const parsed = PlaceGroupsV2Schema.safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.universeId !== scope.account.universeId ||
      parsed.data.privacyEpoch !== scope.account.privacyEpoch
    )
      return { status: 'unavailable', reason: 'invalid' };
    return { status: 'ready', groups: parsed.data };
  } catch (error) {
    const problem = apiProblem(error);
    if (problem)
      return {
        status: 'unavailable',
        reason: AUTHORITY_CODES.includes(problem.code) ? 'authority' : 'temporarily_unavailable',
      };
    return { status: 'unavailable', reason: error instanceof TypeError ? 'network' : 'invalid' };
  }
}
