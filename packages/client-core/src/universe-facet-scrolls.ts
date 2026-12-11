import { FacetScrollsSchema, type FacetScroll } from '@knowscroll/contracts';
import { apiProblem } from './api-client';
import type { AccountScope } from './account-scope';

export type { FacetScroll } from '@knowscroll/contracts';

export type FacetScrollsRead =
  | { readonly status: 'ready'; readonly scrolls: readonly FacetScroll[]; readonly more: boolean }
  | {
      readonly status: 'unavailable';
      readonly reason: 'not_found' | 'network' | 'authority' | 'invalid' | 'temporarily_unavailable';
    };

const AUTHORITY_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'SCOPE_MISMATCH',
  'PRIVACY_EPOCH_CHANGED',
  'UNIVERSE_UNAVAILABLE',
];

/**
 * Reads the Scrolls the person read under one of their own regions' facet (`POST /v1/universe/region/scrolls/read`, #977): for a
 * galaxy, where a facet is a planet and each Scroll read under it is a region. At most 24, in the order first read; each is the
 * address that opens it (the Scroll route's `assetId`) and a title. `more` says only that a released Scroll of the facet is unread:
 * no unread Scroll is named and none counted (D-078, D-491), so a client draws "more to find" and nothing else.
 *
 * Authority: the actual scope's own session; the reply must name the same universe, epoch and region. Side effects: none, and nothing
 * is kept here. Opening a Scroll records nothing in this read; it goes through its own address. Failure: a typed `unavailable`
 * outcome, never retried here. `not_found` is a region that is not the person's own, or no longer is; the caller reads again when its
 * screen opens or the geography changes.
 */
export async function readFacetScrolls(
  scope: AccountScope,
  input: { readonly regionId: string },
  signal?: AbortSignal,
): Promise<FacetScrollsRead> {
  if (!scope.active) return { status: 'unavailable', reason: 'authority' };
  try {
    const raw = await scope.api.geography.facetScrolls(
      { version: 'universe-facet-scrolls.v1', regionId: input.regionId },
      signal ? { signal } : undefined,
    );
    const parsed = FacetScrollsSchema.safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.universeId !== scope.account.universeId ||
      parsed.data.privacyEpoch !== scope.account.privacyEpoch ||
      parsed.data.regionId !== input.regionId
    )
      return { status: 'unavailable', reason: 'invalid' };
    return parsed.data.status === 'ready'
      ? { status: 'ready', scrolls: parsed.data.scrolls, more: parsed.data.more }
      : { status: 'unavailable', reason: parsed.data.reason };
  } catch (error) {
    const problem = apiProblem(error);
    if (problem)
      return {
        status: 'unavailable',
        reason: AUTHORITY_CODES.includes(problem.code)
          ? 'authority'
          : problem.code === 'NOT_FOUND'
            ? 'not_found'
            : 'temporarily_unavailable',
      };
    return { status: 'unavailable', reason: error instanceof TypeError ? 'network' : 'invalid' };
  }
}
