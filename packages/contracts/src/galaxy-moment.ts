import { oc } from '@orpc/contract';
import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { FORMATION_PRESENTATION_POLICY } from './formation-presentation.js';
import { PLACE_GROUPS_LIMIT } from './geography.js';

/**
 * "The moment" a subject becomes a galaxy for a person (#982, D-493): the one-time animation the app plays when a row of
 * `geography.galaxies` (D-492) first reaches the person. The owner's rule is that it waits for the person with no time limit and
 * plays once, on whichever device opens the Universe first; a second device draws the galaxy as already formed.
 *
 * It is the same claim-then-finish as a birth's presentation (`formation-presentation.v1`) with one difference: nothing lapses.
 * A claim lasts as long as a birth's (`claimSeconds`), and one that ran out can be taken over, but a moment never goes late.
 * Neither answer is consumption, learning or formation evidence, and neither changes the map.
 */
export const GALAXY_MOMENT_POLICY = {
  version: 'galaxy-moment.v1',
  claimSeconds: FORMATION_PRESENTATION_POLICY.claimSeconds,
} as const;
const Version = z.literal(GALAXY_MOMENT_POLICY.version);
const Time = z.iso.datetime();
/** The own scope the answer was made for; the caller compares it with its actual account scope. */
const Scope = z.strictObject({ universeId: UuidSchema, privacyEpoch: z.number().int().min(1).max(2147483647) });
/** A device's own token, made once by the client and kept with the device; it is what makes a claim idempotent for its claimant. */
const DeviceToken = UuidSchema;
const Disposition = z.enum(['shown', 'skipped']);

/** Read only: no claim, no row, no job. */
export const ReadGalaxyMomentsSchema = z.strictObject({ version: Version, readId: UuidSchema });
/**
 * The galaxies of the person that still await their moment, in the order they formed. A galaxy whose moment was finished on any
 * device, shown or skipped, is not listed: draw it as already formed. A galaxy listed here may hold a live claim from another
 * device; claiming it then answers `already_claimed`.
 */
export const GalaxyMomentsReadSchema = z.strictObject({
  version: Version,
  readId: UuidSchema,
  scope: Scope,
  recordedAt: Time,
  awaiting: z
    .array(z.strictObject({ systemId: UuidSchema, formedAt: Time }))
    .max(PLACE_GROUPS_LIMIT)
    .refine((awaiting) => new Set(awaiting.map((galaxy) => galaxy.systemId)).size === awaiting.length, {
      message: 'A galaxy awaits its moment once.',
    }),
});

/**
 * One deliberate claim of a galaxy's moment. Repeating it with the same `deviceToken` while its claim is live returns that same
 * claim and does not renew it. A different device during a live claim is refused. A claim that ran out can be taken over.
 */
export const ClaimGalaxyMomentSchema = z.strictObject({
  version: Version,
  systemId: UuidSchema,
  deviceToken: DeviceToken,
});
const ClaimFields = { version: Version, scope: Scope, systemId: UuidSchema, recordedAt: Time };
/**
 * `claimed` is permission to play the moment once; `not_claimed` is not: `already_claimed` (another device holds a live claim),
 * `finished` (it was already shown or skipped) and `unavailable` (the person has no such galaxy; an unknown id answers the same).
 */
export const GalaxyMomentClaimSchema = z
  .discriminatedUnion('outcome', [
    z.strictObject({
      ...ClaimFields,
      outcome: z.literal('claimed'),
      claimId: UuidSchema,
      claimedAt: Time,
      expiresAt: Time,
      replayed: z.boolean(),
    }),
    z.strictObject({
      ...ClaimFields,
      outcome: z.literal('not_claimed'),
      reason: z.enum(['already_claimed', 'finished', 'unavailable']),
    }),
  ])
  .refine(
    (claim) =>
      claim.outcome !== 'claimed' ||
      Date.parse(claim.expiresAt) === Date.parse(claim.claimedAt) + GALAXY_MOMENT_POLICY.claimSeconds * 1000,
    { message: 'A claim lasts exactly the claim window.' },
  );

/**
 * The claimant's end of the moment. `shown` follows the moment played to its end, or its reduced-motion still; `skipped` follows a
 * skip, leaving or an interruption. Only the device and claim that were granted may finish it. Sending the same answer again
 * changes nothing and answers `already_finished`.
 */
export const FinishGalaxyMomentSchema = z.strictObject({
  version: Version,
  systemId: UuidSchema,
  claimId: UuidSchema,
  deviceToken: DeviceToken,
  disposition: Disposition,
});
export const GalaxyMomentFinishedSchema = z
  .strictObject({
    version: Version,
    scope: Scope,
    systemId: UuidSchema,
    claimId: UuidSchema,
    recordedAt: Time,
    requestedDisposition: Disposition,
    disposition: Disposition,
    outcome: z.enum(['recorded', 'already_finished']),
  })
  .refine(
    (finished) => finished.outcome === 'already_finished' || finished.requestedDisposition === finished.disposition,
    {
      message: 'A recorded answer is the one asked for.',
    },
  );

/** Own scope only. A visitor's contract carries none of this. */
const route = { method: 'POST', successStatus: 200, tags: ['universe'] } as const;
export const galaxyMomentContract = {
  read: oc
    .route({ ...route, path: '/v1/universe/galaxy-moments/read' })
    .input(ReadGalaxyMomentsSchema)
    .output(GalaxyMomentsReadSchema),
  claim: oc
    .route({ ...route, path: '/v1/universe/galaxy-moments/claim' })
    .input(ClaimGalaxyMomentSchema)
    .output(GalaxyMomentClaimSchema),
  finish: oc
    .route({ ...route, path: '/v1/universe/galaxy-moments/finish' })
    .input(FinishGalaxyMomentSchema)
    .output(GalaxyMomentFinishedSchema),
};
export type ReadGalaxyMoments = z.infer<typeof ReadGalaxyMomentsSchema>;
export type GalaxyMomentsRead = z.infer<typeof GalaxyMomentsReadSchema>;
export type ClaimGalaxyMoment = z.infer<typeof ClaimGalaxyMomentSchema>;
export type GalaxyMomentClaim = z.infer<typeof GalaxyMomentClaimSchema>;
export type FinishGalaxyMoment = z.infer<typeof FinishGalaxyMomentSchema>;
export type GalaxyMomentFinished = z.infer<typeof GalaxyMomentFinishedSchema>;
