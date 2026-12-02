import { sql, type Kysely } from 'kysely';
import type { PgBoss } from 'pg-boss';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { backfillGroupsQueue } from '../events.js';

export interface BackfillGroupsSent {
  /** Universes picked this run: a star that no group holds. */
  readonly found: number;
  /** Jobs sent now (none in a dry run). */
  readonly queued: number;
  /** More universes were left over the limit; run the command again. */
  readonly more: boolean;
}

/**
 * The operator's backfill for stars that formed before grouping existed (#871, D-446). It finds universes with a star that
 * no group holds and sends one `geography.backfill-groups` job for each, oldest id first, at most `limit` per run. A star is
 * what `hasUngroupedStars` in the store calls one: a factual system object that is in no cluster. The worker groups under
 * each universe's own lock and rechecks authority; nothing is grouped here. Running it again is harmless: a universe whose
 * stars are all grouped is no longer found, and a second job for one still queued groups nothing. Reads personal tables across
 * universes for IDs only, and the jobs name only the universe and its epoch.
 */
export async function sendBackfillGroups(
  db: Kysely<Database>,
  boss: PgBoss,
  options: { readonly dryRun: boolean; readonly limit: number },
): Promise<BackfillGroupsSent> {
  const rows = await sql<{ universe_id: string; privacy_epoch: number }>`
    select o.universe_id, o.privacy_epoch
    from geography.objects o
    join identity.universes u on u.id = o.universe_id and u.privacy_epoch = o.privacy_epoch
    where o.semantic_key like 'system:%:factual'
      and not exists (
        select 1 from geography.group_members m where m.universe_id = o.universe_id and m.system_id = o.id
      )
    group by o.universe_id, o.privacy_epoch
    order by o.universe_id
    limit ${options.limit + 1}`.execute(db);
  const found = rows.rows.slice(0, options.limit);
  if (!options.dryRun)
    for (const row of found)
      await boss.send(
        backfillGroupsQueue.name,
        backfillGroupsQueue.payload.parse({ v: 1, universeId: row.universe_id, privacyEpoch: row.privacy_epoch }),
      );
  return { found: found.length, queued: options.dryRun ? 0 : found.length, more: rows.rows.length > options.limit };
}
