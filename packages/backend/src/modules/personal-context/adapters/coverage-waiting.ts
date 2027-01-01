import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { ReadWaitingUniverses, WaitingUniverse } from '../application/coverage-ports.js';

/**
 * People with topics that a map run could take now, in the order of their universe, whatever holds them back. Reads which topics are
 * marked and nothing about them; whoever acts on it checks the person again under their own root.
 */
export function waitingUniversesReaderFor(db: Kysely<Database>): ReadWaitingUniverses {
  return async ({ after, limit }) =>
    (
      await sql<WaitingUniverse>`
        select universe.id as "universeId", universe.privacy_epoch as "privacyEpoch",
          universe.recording_generation as "recordingGeneration", universe.account_id as "accountId"
        from identity.universes universe
        join identity.accounts account on account.id = universe.account_id and account.status = 'active'
        where universe.status = 'active' and universe.recording_on and universe.clear_operation_id is null
          and ${after === null ? sql`true` : sql`universe.id > ${after}::uuid`}
          and exists (select 1 from personal_context.coverage_dirty_topics topic
            where topic.universe_id = universe.id and topic.privacy_epoch = universe.privacy_epoch
              and (topic.retry_after is null or topic.retry_after <= now()))
        order by universe.id limit ${limit}`.execute(db)
    ).rows;
}
