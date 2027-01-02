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
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30, reaches: 'own-database' },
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
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 5, reaches: 'own-database' },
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
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30, reaches: 'own-database' },
  // 03:00 in India, when few people have the app open.
  schedule: { cron: '30 21 * * *', payload: { v: 1 } },
});

/** The person a job names: universe, epoch, account and the recording generation the match saw. IDs only. */
const PersonSchema = z.strictObject({
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  accountId: z.uuid(),
  recordingGeneration: z.number().int().min(1).max(2147483647),
});

/**
 * One proposed group: the room's topic and its people. IDs only, no name and no reason. `groupId` is the group's own ID, from which
 * the room's ID and the model run's follow, so a redelivery finds the room that was stored and never pays twice. A job holds the
 * universes of several people, so a Clear removes it by the universes it names (`matchmaker/adapters/erasure.ts`).
 */
export const WriteRoomJobSchema = z.strictObject({
  v: z.literal(1),
  groupId: z.uuid(),
  topic: z.strictObject({ kind: z.enum(['planet', 'system']), id: z.string().min(1).max(160) }),
  members: z.array(PersonSchema).min(2).max(20),
});
export type WriteRoomJob = z.infer<typeof WriteRoomJobSchema>;

/**
 * Writes one engine room for a proposed group and asks its people in: one model call that writes the room from the topic's title and
 * description alone, the room stored as `forming`, and one invitation for each person. Only where the worker holds the rooms grant.
 * The model call is made outside any transaction under the room scope, the harness's one repair is the only repair, and a failure
 * leaves no room: the group is made again by the next night's match.
 */
export const writeRoomQueue = defineQueue({
  name: 'matchmaker.write-room',
  purpose: 'Write an engine room for one proposed group of readers with one model call and invite its people.',
  payload: WriteRoomJobSchema,
  policy: {
    // The writer's call and its one repair at the largest provider deadline, plus a visit to each person's scope before and after.
    expireInSeconds: 900,
    retryLimit: 2,
    retryDelaySeconds: 60,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 10, reaches: 'provider' },
});

/**
 * The operator's `matchmaker force` on dev, stage, ci and local: it names the accounts of one room to be made now. The worker checks
 * them like any other group (opt-in, a claimed profile, recording, room for another engine room, blocks, not only friends) and skips
 * only the closeness ranking and the nightly limit. The job names accounts, which only the operator's own people ever are; it is kept a
 * day.
 */
export const ForceRoomJobSchema = z.strictObject({
  v: z.literal(1),
  accountIds: z.array(z.uuid()).min(2).max(20),
});
export type ForceRoomJob = z.infer<typeof ForceRoomJobSchema>;
export const forceRoomQueue = defineQueue({
  name: 'matchmaker.force-room',
  purpose:
    'Make one engine room now for the accounts an operator named, where they qualify (dev, stage, ci and local only).',
  payload: ForceRoomJobSchema,
  policy: {
    expireInSeconds: 900,
    retryLimit: 0,
    retryDelaySeconds: 60,
    retryBackoff: false,
    retentionSeconds: 86400,
    deleteAfterSeconds: 3600,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 10, reaches: 'own-database' },
});

/**
 * Every 15 minutes, and after a person answers an invitation: lets invitations lapse and deletes the rooms nobody opened, opens a room
 * two people said yes to at once, tops up an open room below its minimum with one newly matched person, rests the engine rooms nobody
 * has written in for 21 days, and deletes the rooms that have rested for 60. Safe to run twice or late: every step changes a room
 * only from the state it expects.
 */
export const settleQueue = defineQueue({
  name: 'matchmaker.settle',
  purpose: 'Settle engine rooms: open, lapse, top up, rest and delete; rules only, no model.',
  payload: MatchmakerScanJobSchema,
  policy: {
    expireInSeconds: 600,
    retryLimit: 2,
    retryDelaySeconds: 120,
    retryBackoff: true,
    retentionSeconds: 3600,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30, reaches: 'own-database' },
  schedule: { cron: '*/15 * * * *', payload: { v: 1 } },
});
