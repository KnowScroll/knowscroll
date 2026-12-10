import { oc } from '@orpc/contract';
import { z } from 'zod';
import { AssetIdSchema } from './ids.js';

/**
 * The operator's list of Reel orders made by cutroom-v2 (#913, #906): each order with every attempt the ledger kept for it, what it cost,
 * whether the verdict approved it, which cut was selected, the codes the publish and the coverage step recorded, and the published
 * Reel when there is one. Read-only: there is no action here (ordering and resending are the CLI's). Like every operator route it answers
 * `NOT_FOUND` (404) unless the signed-in account is an operator of this world. Shared production records only; never the request text,
 * the facts, a job address or a file path.
 */

const Time = z.iso.datetime();

/** One attempt: a request to cutroom-v2, or an adopted test cut, and how it ended. */
export const ReelAttemptItemSchema = z.strictObject({
  take: z.number().int().min(1),
  origin: z.enum(['sent', 'adopted']),
  /** The ledger's state (`reserved`, `dispatched`, `accepted`, `unknown`, `refused`, `done`, `failed`, `written_off`, ...), as stored. */
  state: z.string().min(1).max(40),
  jobStatus: z.string().min(1).max(40).nullable(),
  outcomeCode: z.string().min(1).max(120).nullable(),
  reservedAt: Time,
  finishedAt: Time.nullable(),
  /** What the job cost in US dollars; `null` until it is known. */
  costUsd: z.number().min(0).nullable(),
  /** The verdict's answer; `null` until there is one. */
  approved: z.boolean().nullable(),
  selectedCut: z.number().int().min(0).nullable(),
  publishCode: z.string().min(1).max(120).nullable(),
  coverageCode: z.string().min(1).max(120).nullable(),
  publishedAt: Time.nullable(),
  /** The published Reel, when the attempt became one. */
  asset: z.strictObject({ assetId: AssetIdSchema, revision: z.number().int().min(1) }).nullable(),
});
export type ReelAttemptItem = z.infer<typeof ReelAttemptItemSchema>;

/** One order and its attempts, oldest take first. */
export const ReelOrderItemSchema = z.strictObject({
  orderId: z.string().min(1).max(64),
  recipe: z.string().min(1).max(80),
  /** The twin Scroll's title, when the order names one. */
  twinTitle: z.string().min(1).max(200).nullable(),
  research: z.boolean(),
  fixture: z.boolean(),
  createdAt: Time,
  attempts: z.array(ReelAttemptItemSchema).max(50),
});
export type ReelOrderItem = z.infer<typeof ReelOrderItemSchema>;

export const ReelOrdersSchema = z.strictObject({
  /** The newest orders first, at most 200. */
  orders: z.array(ReelOrderItemSchema).max(200),
  /** The cost of every attempt listed, in US dollars. */
  totalCostUsd: z.number().min(0),
});
export type ReelOrders = z.infer<typeof ReelOrdersSchema>;

/** The Reel orders of cutroom-v2. `NOT_FOUND` (404) for anyone who is not an operator. */
export const reelOrdersContract = oc
  .route({ method: 'GET', path: '/v1/operator/reels', successStatus: 200, tags: ['operator'] })
  .output(ReelOrdersSchema);

export const operatorReelsContract = { reelOrders: reelOrdersContract };
