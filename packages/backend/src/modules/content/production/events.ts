import { z } from 'zod';
import { defineQueue } from '../../../infrastructure/jobs/queues.js';
import { MINIMAX_REQUEST_TIMEOUT_MAX_MS } from '../../../infrastructure/config/index.js';
import {
  MAX_TAKE_NUMBER,
  productionVersionOf,
  REQUEST_BOUND_ASK_ORDER,
  REQUEST_BOUND_V3_PER_TOPIC,
  type WriterArm,
} from './topics.js';

/**
 * One request to produce the Scroll of a library recipe, or of an order placed from code (`order-…`).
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

/** Per paid request: the quota preflight (10 s) and the two personal-scope lock waits (5 s each), as the reasoning README counts them. */
const REQUEST_OVERHEAD_SECONDS = 20;

/** Time for the research fetch and the short database steps of a take, besides its model requests. */
const TAKE_MARGIN_SECONDS = 180;

/**
 * How long a delivery may hold its claim for a take that sends at most `requests` paid requests: every one of them, one
 * after the other, each running to the largest request timeout the transport accepts plus the waits around it (reasoning
 * README, "Queue settings for a job that calls `propose`"), plus a margin for the research and the database steps (D-198).
 * A shorter claim would be lost while the take was still working, and the redelivery would then wait on the same ledger.
 */
export const claimSecondsFor = (requests: number): number =>
  requests * (MINIMAX_REQUEST_TIMEOUT_MAX_MS / 1000 + REQUEST_OVERHEAD_SECONDS) + TAKE_MARGIN_SECONDS;

/**
 * A library recipe's worst case is sixteen requests (D-484): the writer and its two repairs (3), the support repair and its one repair (2) and
 * the two support checks (7 and 4, each with the harness's one repair of an unusable reply, `REQUEST_BOUND_V3_PER_TOPIC`): 16 x 320 s + 180 s =
 * 5,300 s. It was six (2,100 s) until the support repair. A take rarely needs a tenth of that; the claim only says how long a delivery may run
 * before pg-boss treats it as lost, so a worker that dies in the middle of a take is retried after 88 minutes, not 35.
 */
export const PRODUCE_SCROLL_CLAIM_SECONDS = claimSecondsFor(REQUEST_BOUND_V3_PER_TOPIC);

/** The answer to a question sends up to fourteen requests, its support check in batches (D-267, D-297): 14 x 320 s + 180 s = 4,660 s. */
export const PRODUCE_ANSWER_CLAIM_SECONDS = claimSecondsFor(REQUEST_BOUND_ASK_ORDER);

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
 * Shared, nonpersonal work. A take of a library recipe is claimed for sixteen model requests (the document v3 writer sends three at most: the
 * writer and its two repairs, D-445, then the support repair and the support checks, D-484) and also fetches research, so a claim runs as long as the worst case
 * before pg-boss treats it as lost. Retries cover an unavailable database or a lost claim; every delivery resumes the
 * same business run, and an attempt whose outcome is unknown is never resent.
 */
export const produceScrollQueue = defineQueue({
  name: 'content.produce-scroll',
  purpose: 'Produce the Scroll of one library recipe or order through research, the writer and publication.',
  payload: ProduceScrollJobSchema,
  policy: productionPolicy(PRODUCE_SCROLL_CLAIM_SECONDS),
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 2, reaches: 'provider' },
  exclusive: true,
});

/**
 * The same job for the answer to a person's question (an ask order, D-218), on a queue of its own because its claim is
 * longer: the support check of the answer runs in batches, so a take may send fourteen requests (D-267, D-297). Library recipes keep
 * the shorter claim of `content.produce-scroll`, so a worker that dies in the middle of one is retried sooner. The payload,
 * the singleton key and the consumer are the same.
 */
export const produceAnswerQueue = defineQueue({
  name: 'content.produce-answer',
  purpose:
    "Produce the answer to one person's question through research, the writer, the support check and publication.",
  payload: ProduceScrollJobSchema,
  policy: productionPolicy(PRODUCE_ANSWER_CLAIM_SECONDS),
  consumer: { localConcurrency: 2, pollingIntervalSeconds: 2, reaches: 'provider' },
  exclusive: true,
});

/** The job a sender enqueues for `take` of `recipe` under the current recipe version, of the writer's arm (MiniMax's unless named; D-477). */
export function produceScrollJob(recipe: string, take = 1, arm: WriterArm = 'minimax'): ProduceScrollJob {
  return { v: 1, recipe, policyVersion: productionVersionOf(recipe, arm), take };
}

/**
 * The key that keeps one production job per recipe, version and take in flight (each queue is
 * `exclusive`): every sender that asks for the same take reaches that job while it is queued or
 * running, and a finished or failed one never blocks a new send, which resumes the same business run.
 */
export function produceScrollSingletonKey(job: ProduceScrollJob): string {
  return `${job.recipe}:${job.policyVersion}:${job.take}`;
}
