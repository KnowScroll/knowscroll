import { createHash, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import type { LogEvent } from '../../../../infrastructure/observability/index.js';
import { makeCutroomV2Operator, type CutroomV2Operator } from '../../application/cutroom-v2/operator.js';
import { cutroomV2Client } from './http-client.js';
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
}

/**
 * The worker operator's `cutroom2` commands over real adapters: this world's database, cutroom-v2's loopback HTTP API and the world's
 * media folder. The caller owns the database handle and closes it.
 */
export function composeCutroomV2Operator(db: Kysely<Database>, settings: CutroomV2Settings): CutroomV2Operator {
  return makeCutroomV2Operator({
    world: settings.world,
    ledger: postgresCutroomV2Ledger(db, randomUUID),
    client: cutroomV2Client({ origin: settings.origin, token: settings.token }),
    media: cutroomV2Media({ mediaRoot: settings.mediaRoot, ffprobePath: settings.ffprobePath }),
    publisher: postgresCutroomV2Publisher(db),
    worldFacts: postgresCutroomV2World(db),
    sha256,
    newId: randomUUID,
    emit: (_event, job) =>
      settings.logEvent?.('content.cutroom_v2_job_finished', {
        attemptId: job.attemptId,
        jobId: job.jobId,
        outcome: job.status === 'failed' ? 'failed' : job.approved ? 'done_approved' : 'done_not_approved',
        ...(job.costUsd === null
          ? { reasonCode: 'cost_not_reported' }
          : { costMicros: Math.round(job.costUsd * 1_000_000) }),
      }),
  });
}
