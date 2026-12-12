import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EnqueueInTransaction } from '../../../infrastructure/jobs/enqueue.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import type { SweepInputsStore } from '../application/ports.js';
import { refreshInputsQueue } from '../events.js';

interface DueUniverse {
  readonly universeId: string;
  readonly privacyEpoch: number;
  readonly recordingGeneration: number | null;
  readonly refreshable: boolean;
}

/**
 * The sweep's one query: the first `limit` opted-in universes whose `next_check_at` has passed, oldest first, through the partial
 * index `matchmaker_opt_ins_due`. A universe that is active, whose account is active, that is not being cleared and whose
 * recording is on gets a refresh job and a short lease; any other waits a day. Either way each leaves the head of the index, so a
 * page reads at most `limit` rows however many are refused. It holds no personal root: it only reads and writes the opt-in
 * rows it looked at, skips rows another transaction holds, and leaves every decision to the refresh's own authority recheck.
 */
export function sweepInputsStore(deps: {
  readonly db: Kysely<Database>;
  readonly enqueueInTransaction: EnqueueInTransaction;
}): SweepInputsStore {
  return {
    handOverDue: ({ now, limit, leaseUntil, parkUntil }) =>
      withTransaction(deps.db, 'matchmaker.sweep-inputs', async (trx) => {
        await sql`select set_config('statement_timeout','5000ms',true),set_config('lock_timeout','250ms',true)`.execute(
          trx,
        );
        const due = await sql<DueUniverse>`
          with due as (
            select o.universe_id, o.next_check_at
            from matchmaker.opt_ins o
            where o.enabled and o.next_check_at <= ${now.toISOString()}::timestamptz
            order by o.next_check_at, o.universe_id
            limit ${limit}
            for update of o skip locked)
          select due.universe_id as "universeId", u.privacy_epoch as "privacyEpoch",
            u.recording_generation as "recordingGeneration",
            coalesce(u.status = 'active' and a.status = 'active' and u.clear_operation_id is null and u.recording_on, false)
              as "refreshable"
          from due
          left join identity.universes u on u.id = due.universe_id
          left join identity.accounts a on a.id = u.account_id
          order by due.next_check_at, due.universe_id`.execute(trx);
        const leased: string[] = [];
        const parked: string[] = [];
        for (const universe of due.rows) {
          if (!universe.refreshable || universe.recordingGeneration === null) {
            parked.push(universe.universeId);
            continue;
          }
          await deps.enqueueInTransaction(trx, refreshInputsQueue, {
            v: 1,
            universeId: universe.universeId,
            privacyEpoch: universe.privacyEpoch,
            recordingGeneration: universe.recordingGeneration,
          });
          leased.push(universe.universeId);
        }
        // A lease moves the next look a short way on: the refresh sets the real one, and a lost job is found again.
        const move = async (ids: readonly string[], at: Date) => {
          if (ids.length === 0) return;
          await sql`update matchmaker.opt_ins set next_check_at = ${at.toISOString()}::timestamptz
            where universe_id = any(${[...ids]}::uuid[])`.execute(trx);
        };
        await move(leased, leaseUntil);
        await move(parked, parkUntil);
        return { looked: due.rows.length, handedOver: leased.length };
      }),
  };
}
