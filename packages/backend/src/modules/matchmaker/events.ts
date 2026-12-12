import { z } from 'zod';
import { defineQueue } from '../../infrastructure/jobs/queues.js';

/** Payload of a scheduled scan or pass: nothing to name, it finds the work itself. */
export const MatchmakerScanJobSchema = z.strictObject({ v: z.literal(1) });
export type MatchmakerScanJob = z.infer<typeof MatchmakerScanJobSchema>;

/**
 * Every 30 minutes: finds the opted-in people whose copy of what matching reads is due and hands each universe's to
 * `matchmaker.refresh-inputs`, moving the next look 20 hours on. Names no person. Safe to run late or twice.
 */
export const sweepInputsQueue = defineQueue({
  name: 'matchmaker.sweep-inputs',
  purpose: 'Find opted-in universes whose matching inputs are due and enqueue one refresh for each; no model.',
  payload: MatchmakerScanJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 1,
    retryDelaySeconds: 60,
    retryBackoff: false,
    retentionSeconds: 3600,
    deleteAfterSeconds: 86400,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30 },
  schedule: { cron: '*/30 * * * *', payload: { v: 1 } },
});

/**
 * One universe's matching inputs, bound to the recording generation the sweep saw. IDs only. The refresh runs as a system actor
 * inside the person's own scope and rechecks all three, so a Clear, a pause or a restart that came after the sweep leaves
 * nothing written.
 */
export const RefreshInputsJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  recordingGeneration: z.number().int().min(1).max(2147483647),
});
export type RefreshInputsJob = z.infer<typeof RefreshInputsJobSchema>;

/**
 * Copies the library topics of one opted-in person's formed planets and stars from their own Geography into
 * `matchmaker.inputs`, inside their personal scope, while their reading is recorded. No model, no network wait.
 */
export const refreshInputsQueue = defineQueue({
  name: 'matchmaker.refresh-inputs',
  purpose: "Refresh one opted-in person's copy of what matching reads, inside their own scope; no model.",
  payload: RefreshInputsJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 3,
    retryDelaySeconds: 30,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 5 },
});

/**
 * The nightly match: reads only `matchmaker.inputs` (and each person's own scope for their blocks, friends and rooms), groups
 * strangers who read the same thing and proposes the groups. It names no person. A pass that runs twice, or late, proposes the
 * same groups from the same inputs and writes nothing itself.
 */
export const matchQueue = defineQueue({
  name: 'matchmaker.match',
  purpose: 'Group opted-in readers who formed the same planet or star into proposed engine rooms, once a night.',
  payload: MatchmakerScanJobSchema,
  policy: {
    expireInSeconds: 900,
    retryLimit: 1,
    retryDelaySeconds: 300,
    retryBackoff: false,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30 },
  // 03:00 in India, when few people have the app open.
  schedule: { cron: '30 21 * * *', payload: { v: 1 } },
});
