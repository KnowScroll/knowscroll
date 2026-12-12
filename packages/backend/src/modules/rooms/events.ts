import { z } from 'zod';
import { defineQueue } from '../../infrastructure/jobs/queues.js';
import { ANSWER_CLAIM_SECONDS } from './domain/residents/answer-support.js';

/**
 * One member's ask of an AI inhabitant. IDs only: the worker rechecks the asker's universe and epoch,
 * that they are still a member of an open room and that the ask is still queued before it reads the
 * discussion, so a late or duplicate delivery changes nothing.
 */
export const ContributeJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  requestId: z.uuid(),
});
export type ContributeJob = z.infer<typeof ContributeJobSchema>;

export const contributeQueue = defineQueue({
  name: 'rooms.contribute',
  purpose: 'Let one labelled AI inhabitant answer a member who asked, within the room and daily bounds.',
  payload: ContributeJobSchema,
  policy: {
    // Every paid attempt of an answer at the largest provider deadline (300 s) plus quota and lock waits, one after the other
    // (reasoning/README: 6 x (10 + 300 + 10) + 30, D-303).
    expireInSeconds: ANSWER_CLAIM_SECONDS,
    retryLimit: 2,
    retryDelaySeconds: 15,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 1 },
});

const SpeechTriggerSchema = z.enum([
  'unanswered_question',
  'overstated_claim',
  'answer_overstated',
  'conversation_starter',
]);

/** How many times one check may look again before it is let go. */
export const CAST_DUE_ROUNDS = 24;

/**
 * The check that decides whether a resident answers one message, to run once the wait people are owed is over
 * (D-164). IDs only. The worker acts for the universe of the person whose message set it off, only to take the room
 * lock in the order the blueprint requires and to stop when that person is gone; the model call that may follow is
 * paid by the room scope, not by them. `round` counts how many times the check looked again (a typing hold, a wait
 * that grew); it never looks again more than `CAST_DUE_ROUNDS` times.
 */
export const CastDueJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  roomId: z.uuid(),
  discussionId: z.uuid(),
  causeMessageId: z.uuid(),
  trigger: SpeechTriggerSchema,
  round: z.number().int().min(0).max(CAST_DUE_ROUNDS),
});
export type CastDueJob = z.infer<typeof CastDueJobSchema>;

export const castDueQueue = defineQueue({
  name: 'rooms.cast-due',
  purpose: 'Decide, once the wait people are owed is over, whether a resident answers a message, within the caps.',
  payload: CastDueJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 3,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 2 },
});

/** How many times posting an allowed turn may be put off because someone is typing. */
export const CAST_PASS_ROUNDS = 3;

/**
 * The model call of one allowed unprompted turn. IDs only. As for `rooms.contribute`, the worker rechecks that the
 * room is open, the turn is still queued and nobody has answered before it posts anything. `round` counts how many
 * times posting was put off because someone was typing.
 */
export const CastPassJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  roomId: z.uuid(),
  turnId: z.uuid(),
  round: z.number().int().min(0).max(CAST_PASS_ROUNDS),
});
export type CastPassJob = z.infer<typeof CastPassJobSchema>;

export const castPassQueue = defineQueue({
  name: 'rooms.cast-pass',
  purpose: 'Let one resident answer on its own, once the router allowed the turn, under the room reasoning scope.',
  payload: CastPassJobSchema,
  policy: {
    // As rooms.contribute: every paid attempt of an answer at the largest provider deadline plus quota and lock waits.
    expireInSeconds: ANSWER_CLAIM_SECONDS,
    retryLimit: 2,
    retryDelaySeconds: 15,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 1 },
});

/**
 * The look at whether a scene or a greeting begins in a room (v6 5.4). A presence beat of a member whose room has residents queues it, at
 * most once for each room and two-minute slot, so a room nobody has open queues nothing and a room somebody has open queues one a slot.
 * IDs only. The worker acts for the universe of the member whose beat queued it, only to take the room lock in the blueprint's order
 * and to stop when that person is gone; the router decides from what the room looks like then, and a model is called only by the pass
 * this one may queue. `slot` is the two-minute slot the beat fell in, so a redelivered beat names the same job.
 */
export const SceneDueJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  roomId: z.uuid(),
  slot: z.number().int().min(0),
});
export type SceneDueJob = z.infer<typeof SceneDueJobSchema>;

export const sceneDueQueue = defineQueue({
  name: 'rooms.scene-due',
  purpose:
    'Decide, for a room that has someone in it, whether its residents hold a scene or welcome the room, within the caps.',
  payload: SceneDueJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 2,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retentionSeconds: 3600,
    deleteAfterSeconds: 3600,
    deadLetter: false,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 2 },
});

/** How many times posting one line of a scene may be put off because someone is typing. */
export const SCENE_PASS_ROUNDS = 3;

/**
 * The planning call of a scene, and each of its lines (v6 5.4). IDs only. `line` 0 is the plan: one model call that writes up to four
 * lines, checked by code and against library passages. `line` 1 to 4 posts that line, a short wait after the one before; each rechecks
 * that the room is open, that a person is still here, that nobody has written or is typing, and posts nothing otherwise. `turnId` is the
 * scene's first row; `round` counts how many times posting was put off because someone was typing.
 */
export const ScenePassJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  roomId: z.uuid(),
  turnId: z.uuid(),
  line: z.number().int().min(0).max(4),
  round: z.number().int().min(0).max(SCENE_PASS_ROUNDS),
  /**
   * For the plan (line 0): the residents who may speak, as their IDs, and the most lines the hour and the allowance leave, as the
   * router decided them. The plan is judged against these and against nothing the model wrote. A line carries neither.
   */
  speakers: z
    .array(z.string().regex(/^r[1-9]$/))
    .max(3)
    .default([]),
  maxLines: z.number().int().min(1).max(4).default(4),
});
export type ScenePassJob = z.infer<typeof ScenePassJobSchema>;

export const scenePassQueue = defineQueue({
  name: 'rooms.scene-pass',
  purpose: 'Let the residents of a room say the lines of one scene, one at a time, under the room reasoning scope.',
  payload: ScenePassJobSchema,
  policy: {
    // The plan is the writer's call and the check of it, each with the harness's one repair: four paid attempts (D-303).
    expireInSeconds: ANSWER_CLAIM_SECONDS,
    retryLimit: 2,
    retryDelaySeconds: 15,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 1 },
});

/**
 * The model call that writes one window's "while you were away" (D-169). IDs only. The worker acts for the universe of
 * the member whose return opened the window, only to take the room lock in order and to stop when that person is gone;
 * the call itself is paid by the room scope. A redelivery finds the summary settled and does nothing.
 */
export const SummariseJobSchema = z.strictObject({
  v: z.literal(1),
  universeId: z.uuid(),
  privacyEpoch: z.number().int().positive(),
  roomId: z.uuid(),
  summaryId: z.uuid(),
});
export type SummariseJob = z.infer<typeof SummariseJobSchema>;

export const summariseQueue = defineQueue({
  name: 'rooms.summarise',
  purpose: "Let a resident write one window's 'while you were away' for a room, under the room reasoning scope.",
  payload: SummariseJobSchema,
  policy: {
    // As rooms.cast-pass: two attempts at the largest provider deadline plus quota and lock waits.
    expireInSeconds: 700,
    retryLimit: 2,
    retryDelaySeconds: 15,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 2 },
});

/**
 * The residents' look (v3 R-8, D-248; v6 5.5): every ten minutes, every open room that has a resident and a person who has it open
 * right now gets one look. A room nobody has open is not looked at, so it costs nothing. A look writes the room's memory again when it
 * is due and posts a find about a library asset the room has not seen when a resident's rest is over and the caps allow it (news for
 * the person who is here: it is decided again, and rechecked right before it is posted, while someone is here); a room with nothing
 * new and nothing due costs no model call. No payload but its version: the rooms are read when it runs. Every turn a look makes is
 * unique by (room, kind, one-hour slot), and the model run's ID is fixed by it, so a late, repeated or retried delivery changes
 * nothing and pays for nothing twice. Nothing here names a person or a universe.
 */
export const FeedHeartbeatJobSchema = z.strictObject({ v: z.literal(1) });
export type FeedHeartbeatJob = z.infer<typeof FeedHeartbeatJobSchema>;

export const feedHeartbeatQueue = defineQueue({
  name: 'rooms.feed-heartbeat',
  purpose:
    "Let each room's residents look for something new in the library to post, and keep the room's memory current.",
  payload: FeedHeartbeatJobSchema,
  policy: {
    // Up to two calls a room, each up to two attempts at the largest provider deadline: three hours cover a handful of rooms. The next
    // look is queued behind this one (one consumer), so a long look only delays the next.
    expireInSeconds: 10_800,
    retryLimit: 2,
    retryDelaySeconds: 300,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30 },
  schedule: { cron: '*/10 * * * *', payload: { v: 1 } },
});

/**
 * The deletion of a deleted room's rows. The room is hidden the moment it is deleted (status `deleted`, which every read and command
 * treats as a room that is not there); this job then removes what it held. The payload is the room's ID and nothing else: the room is
 * the data of its members, no person's own, so the job names no universe and no account and acts as a system actor without a personal
 * scope. It does nothing for a room that is not deleted. Safe to run twice, late or at the same time as another: it deletes in small
 * batches, children before parents, and skips rows another transaction holds.
 */
export const PurgeRoomJobSchema = z.strictObject({ v: z.literal(1), roomId: z.uuid() });
export type PurgeRoomJob = z.infer<typeof PurgeRoomJobSchema>;

export const purgeRoomQueue = defineQueue({
  name: 'rooms.purge-room',
  purpose:
    'Delete the rows of a private room that was deleted, in small batches, once it has been hidden from its members.',
  payload: PurgeRoomJobSchema,
  policy: {
    // A room of twenty people and a few years of talk is some tens of thousands of rows, a few hundred at a time.
    expireInSeconds: 900,
    retryLimit: 5,
    retryDelaySeconds: 60,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 5 },
});

/** No payload but its version: the deleted rooms are read when it runs. */
export const SweepDeletedRoomsJobSchema = z.strictObject({ v: z.literal(1) });
export type SweepDeletedRoomsJob = z.infer<typeof SweepDeletedRoomsJobSchema>;

/**
 * A sweep that hands every deleted room that still holds rows to its purge. A room deleted by a person's own command is queued at
 * the moment it is deleted; one deleted when an account is deleted (the last other member's account, or the maker's) is not, and a
 * job that was lost is not either. Every ten minutes it sends one purge job for each such room, so none waits for a person to
 * notice. A room that is already queued may be sent again: the purge is safe to run twice. Names no person.
 */
export const sweepDeletedRoomsQueue = defineQueue({
  name: 'rooms.sweep-deleted-rooms',
  purpose: 'Hand every deleted private room that still holds rows to its purge job.',
  payload: SweepDeletedRoomsJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 2,
    retryDelaySeconds: 120,
    retryBackoff: false,
    retentionSeconds: 60 * 60,
    deleteAfterSeconds: 24 * 60 * 60,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30 },
  schedule: { cron: '*/10 * * * *', payload: { v: 1 } },
});

/**
 * The deletion of a deleted room's rows. The room is hidden the moment it is deleted (status `deleted`, which every read and command
 * treats as a room that is not there); this job then removes what it held. The payload is the room's ID and nothing else: the room is
 * the data of its members, no person's own, so the job names no universe and no account and acts as a system actor without a personal
 * scope. It does nothing for a room that is not deleted. Safe to run twice, late or at the same time as another: it deletes in small
 * batches, children before parents, and skips rows another transaction holds.
 */
export const PurgeRoomJobSchema = z.strictObject({ v: z.literal(1), roomId: z.uuid() });
export type PurgeRoomJob = z.infer<typeof PurgeRoomJobSchema>;

export const purgeRoomQueue = defineQueue({
  name: 'rooms.purge-room',
  purpose:
    'Delete the rows of a private room that was deleted, in small batches, once it has been hidden from its members.',
  payload: PurgeRoomJobSchema,
  policy: {
    // A room of twenty people and a few years of talk is some tens of thousands of rows, a few hundred at a time.
    expireInSeconds: 900,
    retryLimit: 5,
    retryDelaySeconds: 60,
    retryBackoff: true,
    retentionSeconds: 3 * 86400,
    deleteAfterSeconds: 86400,
    deadLetter: true,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 5 },
});

/** No payload but its version: the deleted rooms are read when it runs. */
export const SweepDeletedRoomsJobSchema = z.strictObject({ v: z.literal(1) });
export type SweepDeletedRoomsJob = z.infer<typeof SweepDeletedRoomsJobSchema>;

/**
 * A sweep that hands every deleted room that still holds rows to its purge. A room deleted by a person's own command is queued at
 * the moment it is deleted; one deleted when an account is deleted (the last other member's account, or the maker's) is not, and a
 * job that was lost is not either. Every ten minutes it sends one purge job for each such room, so none waits for a person to
 * notice. A room that is already queued may be sent again: the purge is safe to run twice. Names no person.
 */
export const sweepDeletedRoomsQueue = defineQueue({
  name: 'rooms.sweep-deleted-rooms',
  purpose: 'Hand every deleted private room that still holds rows to its purge job.',
  payload: SweepDeletedRoomsJobSchema,
  policy: {
    expireInSeconds: 120,
    retryLimit: 2,
    retryDelaySeconds: 120,
    retryBackoff: false,
    retentionSeconds: 60 * 60,
    deleteAfterSeconds: 24 * 60 * 60,
    deadLetter: false,
  },
  consumer: { localConcurrency: 1, pollingIntervalSeconds: 30 },
  schedule: { cron: '*/10 * * * *', payload: { v: 1 } },
});
