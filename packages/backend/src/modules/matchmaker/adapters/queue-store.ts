import type { Kysely } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { EnqueueInTransaction } from '../../../infrastructure/jobs/enqueue.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { forceRoomQueue, matchQueue, writeRoomQueue, type WriteRoomJob } from '../events.js';

/**
 * Queues rooms to be written, in one transaction: each job with the ID it must have, so a second pass the same night, or a retry,
 * queues nothing twice. No personal scope is held: the jobs name people by ID and each job's own work enters their scopes.
 */
export function queueWriteRooms(deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction: EnqueueInTransaction;
}) {
  return (jobs: readonly { readonly id: string; readonly job: WriteRoomJob }[]): Promise<void> =>
    withTransaction(deps.db, 'matchmaker.queue-rooms', async (trx) => {
      for (const { id, job } of jobs) await deps.enqueueInTransaction(trx, writeRoomQueue, job, { jobId: id });
    });
}

/** Queues one forced room: a fresh job each time. */
export function queueForcedRoom(deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction: EnqueueInTransaction;
}) {
  return (job: WriteRoomJob): Promise<void> => queueWriteRooms(deps)([{ id: randomUUID(), job }]);
}

/** What the operator's `matchmaker run-now` and `matchmaker force` send: a job for the worker to run now. */
export function sendOperatorJobs(deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction: EnqueueInTransaction;
}) {
  return {
    /** Runs tonight's match now: the same job the cron sends. The nightly limit still holds. */
    runNow: () =>
      withTransaction(deps.db, 'matchmaker.run-now', (trx) => deps.enqueueInTransaction(trx, matchQueue, { v: 1 })),
    /** Asks the worker to make one room now for these accounts. */
    force: (accountIds: readonly string[]) =>
      withTransaction(deps.db, 'matchmaker.force', (trx) =>
        deps.enqueueInTransaction(trx, forceRoomQueue, { v: 1, accountIds: [...accountIds] }),
      ),
  };
}
