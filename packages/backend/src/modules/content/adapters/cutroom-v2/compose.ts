import { createHash, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import type { LogEvent } from '../../../../infrastructure/observability/index.js';
import { makeCutroomV2Operator, type CutroomV2Operator } from '../../application/cutroom-v2/operator.js';
import type { CutroomV2Ports } from '../../application/cutroom-v2/ports.js';
import { makeReelOrders, type ReelOrders } from '../../application/cutroom-v2/reel-orders.js';
import { cutroomV2Client, DISPATCH_MARGIN_MS, POST_TIMEOUT_MS } from './http-client.js';
import { postgresCutroomV2Ledger } from './ledger.js';
import { cutroomV2Media } from './media.js';
import { postgresCutroomV2Publisher } from './publisher.js';
import { postgresCutroomV2World } from './world.js';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

export interface CutroomV2Settings {
  readonly world: string;
  readonly origin: string;
  readonly token: string;
  readonly mediaRoot: string;
  readonly ffprobePath?: string | undefined;
  readonly logEvent?: LogEvent | undefined;
  /** `KS_REELS_PUBLISH_UNAPPROVED` (D-517): publish a playable cut whatever the engine's verdict was. Default: no. */
  readonly publishUnapproved?: boolean | undefined;
  /** Tests only: how old a dispatch must be before `follow` may call it unknown. Default: the POST's timeout plus a margin. */
  readonly dispatchGraceMs?: number | undefined;
  /** Tests only: the POST's own timeout. */
  readonly postTimeoutMs?: number | undefined;
  /** Tests only: the clock of the rule that a recipe whose job ended after the engine ran is not ordered again the same UTC day (`composeReelOrders`). */
  readonly now?: (() => Date) | undefined;
}

/** The ports of cutroom-v2 over real adapters: this world's database, the engine's loopback HTTP API and the world's media folder. */
function cutroomV2PortsOf(db: Kysely<Database>, settings: CutroomV2Settings): CutroomV2Ports {
  return {
    world: settings.world,
    ledger: postgresCutroomV2Ledger(db, randomUUID),
    client: cutroomV2Client({
      origin: settings.origin,
      token: settings.token,
      ...(settings.postTimeoutMs === undefined ? {} : { postTimeoutMs: settings.postTimeoutMs }),
    }),
    media: cutroomV2Media({ mediaRoot: settings.mediaRoot, ffprobePath: settings.ffprobePath }),
    publisher: postgresCutroomV2Publisher(db),
    worldFacts: postgresCutroomV2World(db),
    sha256,
    newId: randomUUID,
    publishUnapproved: settings.publishUnapproved === true,
    dispatchGraceMs: settings.dispatchGraceMs ?? POST_TIMEOUT_MS + DISPATCH_MARGIN_MS,
    emit: (_event, job) =>
      settings.logEvent?.('content.cutroom_v2_job_finished', {
        attemptId: job.attemptId,
        jobId: job.jobId,
        outcome: job.status === 'failed' ? 'failed' : job.approved ? 'done_approved' : 'done_not_approved',
        ...(job.costUsd === null
          ? { reasonCode: 'cost_not_reported' }
          : { costMicros: Math.round(job.costUsd * 1_000_000) }),
      }),
  };
}

/**
 * The worker operator's `cutroom2` commands over real adapters: this world's database, cutroom-v2's loopback HTTP API and the world's
 * media folder. The caller owns the database handle and closes it.
 */
export function composeCutroomV2Operator(db: Kysely<Database>, settings: CutroomV2Settings): CutroomV2Operator {
  return makeCutroomV2Operator(cutroomV2PortsOf(db, settings));
}

/**
 * The same order, follow, copy and publication as the operator's, as the closed port Rooms' Reel queue calls (#966): the worker binds
 * it where cutroom-v2 is configured. It shares the ledger with the operator, so one job at a time holds across both.
 */
export function composeReelOrders(db: Kysely<Database>, settings: CutroomV2Settings): ReelOrders {
  return makeReelOrders(cutroomV2PortsOf(db, settings), settings.now);
}
