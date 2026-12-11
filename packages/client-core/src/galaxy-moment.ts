import {
  GalaxyMomentsReadSchema,
  GalaxyMomentClaimSchema,
  GalaxyMomentFinishedSchema,
  GALAXY_MOMENT_POLICY,
  type ClaimGalaxyMoment,
  type FinishGalaxyMoment,
  type GalaxyMomentsRead,
  type GalaxyMomentClaim,
  type GalaxyMomentFinished,
} from '@knowscroll/contracts';
import { apiProblem } from './api-client';
import type { AccountScope } from './account-scope';

/**
 * The calls for "the moment" a subject becomes a galaxy (`galaxy-moment.v1`, #982, D-493), next to a birth's claim and
 * acknowledgement in `formation-presentation.ts`. They are calls only: nothing here plays, draws or remembers anything, and the
 * caller owns what it does with an answer and drops it with its scope. The owner's rule: the moment waits for the person with no
 * time limit and plays once, on whichever device opens the Universe first.
 *
 * Authority: the actual scope's own session; an answer must name the same universe and epoch, so an answer meant for another
 * account or an earlier epoch is never returned. Failure: a typed `unavailable` outcome, never retried here. A device keeps one
 * `deviceToken` of its own and sends it with every claim and finish.
 */
export type GalaxyMomentOutcome<T> =
  | { readonly status: 'ready'; readonly value: T }
  | {
      readonly status: 'unavailable';
      /** `conflict` is a finish by a device or claim that no longer holds the moment. */
      readonly reason: 'network' | 'authority' | 'invalid' | 'temporarily_unavailable' | 'conflict';
    };

const AUTHORITY_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'SCOPE_MISMATCH',
  'PRIVACY_EPOCH_CHANGED',
  'UNIVERSE_UNAVAILABLE',
];

async function call<T extends { readonly scope: { readonly universeId: string; readonly privacyEpoch: number } }>(
  scope: AccountScope,
  ask: () => Promise<unknown>,
  parse: (raw: unknown) => { success: true; data: T } | { success: false },
): Promise<GalaxyMomentOutcome<T>> {
  if (!scope.active) return { status: 'unavailable', reason: 'authority' };
  try {
    const parsed = parse(await ask());
    if (
      !parsed.success ||
      parsed.data.scope.universeId !== scope.account.universeId ||
      parsed.data.scope.privacyEpoch !== scope.account.privacyEpoch
    )
      return { status: 'unavailable', reason: 'invalid' };
    return { status: 'ready', value: parsed.data };
  } catch (error) {
    const problem = apiProblem(error);
    if (problem)
      return {
        status: 'unavailable',
        reason: AUTHORITY_CODES.includes(problem.code)
          ? 'authority'
          : problem.code === 'CONFLICT'
            ? 'conflict'
            : 'temporarily_unavailable',
      };
    return { status: 'unavailable', reason: error instanceof TypeError ? 'network' : 'invalid' };
  }
}

/** The galaxies whose moment is still to come (`POST /v1/universe/galaxy-moments/read`). Writes nothing. */
export function readGalaxyMoments(
  scope: AccountScope,
  readId: string,
  signal?: AbortSignal,
): Promise<GalaxyMomentOutcome<GalaxyMomentsRead>> {
  return call(
    scope,
    () =>
      scope.api.galaxyMoment.read({ version: GALAXY_MOMENT_POLICY.version, readId }, signal ? { signal } : undefined),
    (raw) => GalaxyMomentsReadSchema.safeParse(raw),
  );
}

/**
 * Asks to play a galaxy's moment (`/claim`). Only `outcome: 'claimed'` is permission to play it, once; asking again with the same
 * device token during the live claim returns that same claim. Another device's live claim, a finished moment and a system with
 * no galaxy are `not_claimed`.
 */
export function claimGalaxyMoment(
  scope: AccountScope,
  input: Omit<ClaimGalaxyMoment, 'version'>,
): Promise<GalaxyMomentOutcome<GalaxyMomentClaim>> {
  return call(
    scope,
    () => scope.api.galaxyMoment.claim({ version: GALAXY_MOMENT_POLICY.version, ...input }),
    (raw) => GalaxyMomentClaimSchema.safeParse(raw),
  );
}

/**
 * Ends the moment this device was granted (`/finish`): `shown` after it played to its end or its reduced-motion still, `skipped`
 * after a skip, leaving or an interruption. Sending the same answer again is safe and answers `already_finished`.
 */
export function finishGalaxyMoment(
  scope: AccountScope,
  input: Omit<FinishGalaxyMoment, 'version'>,
): Promise<GalaxyMomentOutcome<GalaxyMomentFinished>> {
  return call(
    scope,
    () => scope.api.galaxyMoment.finish({ version: GALAXY_MOMENT_POLICY.version, ...input }),
    (raw) => GalaxyMomentFinishedSchema.safeParse(raw),
  );
}
