import { z } from 'zod';
import { defineQueue } from '../../../infrastructure/jobs/queues.js';
import { MAX_TAKE_NUMBER, STORY_PRODUCTION_VERSION } from './topics.js';

/**
 * One request to produce the Scroll of a library recipe.
 * IDs only: the recipe key names code-owned or stored data, so no brief, research or person is in
 * the payload. `policyVersion` is the recipe version the
 * sender knew; a worker running another version drops the job instead of producing under it. `take`
 * says which attempt at the recipe this is: 1, or the next after every earlier one was rejected or refused (D-439).
 */
export const ProduceScrollJobSchema = z.strictObject({
  v: z.literal(1),
  recipe: z
    .string()
    .regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/)
    .max(64),
  policyVersion: z.string().min(1).max(64),
  take: z.number().int().min(1).max(MAX_TAKE_NUMBER),
});
export type ProduceScrollJob = z.infer<typeof ProduceScrollJobSchema>;

/**
 * How long a delivery may take for one story. Its questions follow one another and each may think for minutes, so a story takes about an hour and
 * one with many repairs longer. The worst case of every question (`STORY_REQUEST_BOUND`) would be more than a day, which says nothing. A story
 * that is cut off here goes on in the next delivery with the answers it has.
 */
export const PRODUCE_SCROLL_CLAIM_SECONDS = 6 * 3600;

/** A worker that makes a story says so this often. One that died is noticed after this time, and not after the whole claim. */
const PRODUCE_SCROLL_HEARTBEAT_SECONDS = 120;

export const productionPolicy = (expireInSeconds: number) =>
  ({
    expireInSeconds,
    retryLimit: 2,
    retryDelaySeconds: 60,
    retryBackoff: true,
    retentionSeconds: 7 * 86400,
    deleteAfterSeconds: 2 * 86400,
    deadLetter: true,
  }) as const;

/**
 * Shared, nonpersonal work: one story for one recipe (D-526). Retries cover an unavailable database or a lost claim. Every delivery goes on with
 * the same business run under a lock of its recipe, so two of them never ask at the same time, and an attempt whose outcome is unknown is never
 * resent.
 */
export const produceScrollQueue = defineQueue({
  name: 'content.produce-scroll',
  purpose: 'Produce the Scroll of one library recipe through research, the writer and publication.',
  payload: ProduceScrollJobSchema,
  policy: { ...productionPolicy(PRODUCE_SCROLL_CLAIM_SECONDS), heartbeatSeconds: PRODUCE_SCROLL_HEARTBEAT_SECONDS },
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 2, reaches: 'provider' },
  exclusive: true,
});

/** The job a sender enqueues for `take` of `recipe` under the current production version. */
export function produceScrollJob(recipe: string, take = 1): ProduceScrollJob {
  return { v: 1, recipe, policyVersion: STORY_PRODUCTION_VERSION, take };
}

/**
 * The key that keeps one production job per recipe, version and take in flight (the queue is
 * `exclusive`): every sender that asks for the same take reaches that job while it is queued or
 * running, and a finished or failed one never blocks a new send, which resumes the same business run.
 */
export function produceScrollSingletonKey(job: ProduceScrollJob): string {
  return `${job.recipe}:${job.policyVersion}:${job.take}`;
}
