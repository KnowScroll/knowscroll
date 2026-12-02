import { clearCoreTransactionOf } from '../../../infrastructure/postgres/privacy-scope.js';
import { sql } from 'kysely';
import { declareErasure } from '../../../infrastructure/erasure/declaration.js';
import { EXPORT_LIST_LIMIT, boundedSection, exportReading } from '../../../infrastructure/erasure/registry.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { deleteJobPayloads, deleteClearJobPayloads } from '../../../infrastructure/jobs/erasure.js';
import { backfillGroupsQueue, cartographyQueue, publishDeltaQueue, settleQuietQueue } from '../events.js';
// Memberships and groups go before the places they name.
const tables = ['group_members', 'place_groups', 'deltas', 'relations', 'objects', 'state', 'runs'] as const;
export const geographyErasure = declareErasure({
  module: 'geography',
  tables: tables.map((table) => ({ schema: 'geography', table, ownerColumn: 'universe_id' })),
  accountColumns: [{ schema: 'geography', table: 'runs', column: 'recording_account_id' }],
  nonRowStores: [cartographyQueue, publishDeltaQueue, settleQuietQueue, backfillGroupsQueue].map((q) => ({
    name: `pgboss/${q.name}`,
    description: 'All queued, active, settled and dead-lettered private geography IDs.',
  })),
  async erase(scope) {
    let removed = 0;
    for (const table of tables) {
      const r =
        await sql`delete from ${sql.table(`geography.${table}`)} where universe_id=${scope.authority.universeId}::uuid`.execute(
          transactionOf(scope),
        );
      removed += Number(r.numAffectedRows ?? 0);
    }
    removed += await deleteJobPayloads(scope, [
      cartographyQueue.name,
      publishDeltaQueue.name,
      settleQuietQueue.name,
      backfillGroupsQueue.name,
    ]);
    return { module: 'geography', status: 'completed', removed };
  },
  clear: {
    defaultDisposition: 'erase',
    async erase(scope) {
      let removed = 0;
      for (const table of tables) {
        const r =
          await sql`delete from ${sql.table(`geography.${table}`)} where universe_id=${scope.binding.universeId}::uuid`.execute(
            clearCoreTransactionOf(scope),
          );
        removed += Number(r.numAffectedRows ?? 0);
      }
      removed += await deleteClearJobPayloads(scope, [
        cartographyQueue.name,
        publishDeltaQueue.name,
        settleQuietQueue.name,
        backfillGroupsQueue.name,
      ]);
      return { module: 'geography', status: 'completed', removed };
    },
  },
  /**
   * The places of the universe as the person sees them, a kind and a name, and their superclusters and clusters, a level and a
   * name. Never IDs, support, routes or which cluster holds which star.
   */
  export: (declaration) =>
    exportReading(
      declaration,
      ['geography.objects', 'geography.place_groups'],
      'Runs, relations, deltas, state, the stars each cluster holds and queue jobs are internal bookkeeping behind the places and groups listed.',
      async (scope) => {
        const places = await sql<{ kind: string; label: string }>`
          select payload ->> 'kind' as kind, payload ->> 'label' as label
          from geography.objects
          where universe_id = ${scope.authority.universeId}::uuid and payload ? 'label'
          order by id
          limit ${EXPORT_LIST_LIMIT + 1}`.execute(transactionOf(scope));
        const groups = await sql<{ level: string; name: string }>`
          select level, name
          from geography.place_groups
          where universe_id = ${scope.authority.universeId}::uuid
          order by privacy_epoch, formed_order
          limit ${EXPORT_LIST_LIMIT + 1}`.execute(transactionOf(scope));
        return { places: boundedSection(places.rows), groups: boundedSection(groups.rows) };
      },
    ),
});
