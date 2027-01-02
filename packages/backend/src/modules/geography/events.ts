import { z } from 'zod';
import { defineQueue } from '../../infrastructure/jobs/queues.js';
const Scope = { v: z.literal(1), universeId: z.uuid(), privacyEpoch: z.number().int().positive() };
export const CartographyJobSchema = z
  .strictObject({
    v: z.union([z.literal(1), z.literal(2)]),
    universeId: z.uuid(),
    privacyEpoch: z.number().int().positive(),
    runId: z.uuid(),
    kind: z.literal('retire').optional(),
    recordingGeneration: z.number().int().min(1).max(2147483647).nullable().optional(),
    wakeId: z.uuid().optional(),
    expectedClaimId: z.uuid().optional(),
  })
  .superRefine((r, c) => {
    const own = (k: 'kind' | 'recordingGeneration' | 'wakeId' | 'expectedClaimId') => Object.hasOwn(r, k);
    const invalid =
      r.v === 1
        ? own('kind') ||
          own('recordingGeneration') ||
          own('wakeId') ||
          (own('expectedClaimId') && r.expectedClaimId === undefined)
        : r.kind === 'retire'
          ? r.recordingGeneration === undefined ||
            (r.recordingGeneration !== null && r.recordingGeneration % 2 !== 1) ||
            !r.wakeId ||
            own('expectedClaimId')
          : own('kind') ||
            r.recordingGeneration === null ||
            r.recordingGeneration === undefined ||
            r.recordingGeneration % 2 !== 1 ||
            own('wakeId') === own('expectedClaimId') ||
            (own('wakeId') && r.wakeId === undefined) ||
            (own('expectedClaimId') && r.expectedClaimId === undefined);
    if (invalid) c.addIssue({ code: 'custom', message: 'Invalid original recording wake' });
  });
export const PublishDeltaJobSchema = z.strictObject({
  ...Scope,
  transitionId: z.uuid(),
  geographyRevision: z.number().int().positive(),
});
export type CartographyJob = z.infer<typeof CartographyJobSchema>;
export type PublishDeltaJob = z.infer<typeof PublishDeltaJobSchema>;
export const cartographyQueue = defineQueue({
  name: 'geography.cartograph',
  purpose: 'Prepare one bounded current-coverage Cartographer proposal; no supply or scene generation.',
  payload: CartographyJobSchema,
  policy: {
    expireInSeconds: 1200,
    retryLimit: 3,
    retryDelaySeconds: 30,
    retryBackoff: true,
    retentionSeconds: 7 * 86400,
    deleteAfterSeconds: 2 * 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 1, reaches: 'provider' },
});
export const publishDeltaQueue = defineQueue({
  name: 'geography.publish-delta',
  purpose: 'Publish a disposable hint for an already committed durable geography delta; no scene projection.',
  payload: PublishDeltaJobSchema,
  policy: {
    expireInSeconds: 180,
    retryLimit: 3,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retentionSeconds: 7 * 86400,
    deleteAfterSeconds: 2 * 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 1, reaches: 'own-database' },
});

export const BackfillGroupsJobSchema = z.strictObject(Scope);
export type BackfillGroupsJob = z.infer<typeof BackfillGroupsJobSchema>;
/**
 * Sent by the operator command for a person whose stars formed before grouping existed (#871, D-446): their groups would
 * otherwise wait for a Cartographer run, which needs new reading. Rules only, so no model and no run.
 */
export const backfillGroupsQueue = defineQueue({
  name: 'geography.backfill-groups',
  purpose: 'Group the stars of one person that no group holds yet, by code alone; no model, no run, no supply.',
  payload: BackfillGroupsJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 3,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retentionSeconds: 7 * 86400,
    deleteAfterSeconds: 2 * 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 1, reaches: 'own-database' },
});

/** Payload of `geography.build-waiting-maps`: nothing to name, it finds the people itself. */
export const BuildWaitingMapsJobSchema = z.strictObject({ v: z.literal(1) });
/**
 * Starts the map of everybody who has the Universe and whose reading waits (D-522). A save of feature control sends it when somebody
 * gains the Universe, and it runs every 15 minutes for what a save could not see. Names no person. Safe to run late or twice.
 */
export const buildWaitingMapsQueue = defineQueue({
  name: 'geography.build-waiting-maps',
  purpose: 'Start one paced map run for each person who has the Universe and whose reading waits for one; no model.',
  payload: BuildWaitingMapsJobSchema,
  policy: {
    expireInSeconds: 600,
    retryLimit: 1,
    retryDelaySeconds: 60,
    retryBackoff: false,
    retentionSeconds: 3600,
    deleteAfterSeconds: 86400,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 5, reaches: 'own-database' },
  schedule: { cron: '7,22,37,52 * * * *', payload: { v: 1 } },
});

/** Payload of the scheduled scan: nothing to name, it finds the work itself. */
export const SweepQuietJobSchema = z.strictObject({ v: z.literal(1) });
/**
 * Every 15 minutes: finds the places due to go quiet and hands each universe's to `geography.settle-quiet`
 * (D-104, D-416). Names no person. Safe to run late or twice.
 */
export const sweepQuietQueue = defineQueue({
  name: 'geography.sweep-quiet',
  purpose: 'Find places due to go quiet and enqueue one rules-only settle for each universe that holds some; no model.',
  payload: SweepQuietJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 1,
    retryDelaySeconds: 60,
    retryBackoff: false,
    retentionSeconds: 3600,
    deleteAfterSeconds: 86400,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30, reaches: 'own-database' },
  schedule: { cron: '*/15 * * * *', payload: { v: 1 } },
});

/**
 * The places of one universe that are due, bound to the recording generation the sweep saw. IDs only (D-416). A job
 * from before per-place quiet (`v: 1`) names no place: it is read and ignored, and the sweep finds the places again.
 */
export const SettleQuietJobSchema = z.union([
  z.strictObject({
    v: z.literal(1),
    universeId: z.uuid(),
    privacyEpoch: z.number().int().positive(),
    recordingGeneration: z.number().int().min(1).max(2147483647),
  }),
  z.strictObject({
    v: z.literal(2),
    universeId: z.uuid(),
    privacyEpoch: z.number().int().positive(),
    recordingGeneration: z.number().int().min(1).max(2147483647),
    objectIds: z.array(z.uuid()).min(1).max(32),
  }),
]);
export type SettleQuietJob = z.infer<typeof SettleQuietJobSchema>;
/**
 * Settles the activity of the named places of one universe by the rules: a short transaction under the
 * personal root that rechecks authority, epoch and recording, reads current support of only their topics, and applies
 * only the activity changes that support implies. Makes no model call and no network wait.
 */
export const settleQuietQueue = defineQueue({
  name: 'geography.settle-quiet',
  purpose: 'Apply the activity changes the rules require for one universe; no model, no supply, no scene generation.',
  payload: SettleQuietJobSchema,
  policy: {
    expireInSeconds: 300,
    retryLimit: 3,
    retryDelaySeconds: 30,
    retryBackoff: true,
    retentionSeconds: 7 * 86400,
    deleteAfterSeconds: 2 * 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 5, reaches: 'own-database' },
});
