import { sql } from 'kysely';
import { declareErasure } from '../../../infrastructure/erasure/declaration.js';
import { exportReading } from '../../../infrastructure/erasure/registry.js';
import { deleteClearJobPayloads, deleteJobPayloads } from '../../../infrastructure/jobs/erasure.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { clearCoreTransactionOf } from '../../../infrastructure/postgres/privacy-scope.js';
import { refreshInputsQueue } from '../events.js';

/**
 * Invitations first, then the opt-in and the inputs: none refers to another, but the order is the order they were made in.
 */
const tables = ['invites', 'inputs', 'opt_ins'] as const;

/**
 * Everything matching keeps of a person is keyed by their universe: whether they opted in and whether they are told, the copy of
 * the library topics of their planets and stars, and the invitations they were sent. A Clear and a full erasure delete all three
 * and the queued refresh of the universe, so a Clear also cancels every invitation the person had not answered. A room is not
 * Matchmaker's: the person's membership of an engine room survives a Clear, as every room does, and they stay in it until they
 * leave it themselves. Account deletion deletes the same rows through the universe eraser, so there is nothing account-keyed left
 * for `eraseAccount` to remove: the `account_id` columns are rows of the universe's own tables.
 *
 * The export holds whether matching is on and whether the person is told. The copy of their planets is a copy of their own map,
 * which the Geography export lists in words; an invitation points at a room, which belongs to the people in it.
 */
export const matchmakerErasure = declareErasure({
  module: 'matchmaker',
  tables: tables.map((table) => ({ schema: 'matchmaker', table, ownerColumn: 'universe_id' })),
  accountColumns: [
    { schema: 'matchmaker', table: 'opt_ins', column: 'account_id' },
    { schema: 'matchmaker', table: 'invites', column: 'account_id' },
  ],
  nonRowStores: [
    {
      name: `pgboss/${refreshInputsQueue.name}`,
      description: 'Queued, active, settled and dead-lettered refreshes of one universe, by universe ID.',
    },
  ],

  async erase(scope) {
    let removed = 0;
    for (const table of tables) {
      const result =
        await sql`delete from ${sql.table(`matchmaker.${table}`)} where universe_id = ${scope.authority.universeId}::uuid`.execute(
          transactionOf(scope),
        );
      removed += Number(result.numAffectedRows ?? 0);
    }
    removed += await deleteJobPayloads(scope, [refreshInputsQueue.name]);
    return { module: 'matchmaker', status: 'completed', removed };
  },

  clear: {
    defaultDisposition: 'erase',
    async erase(scope) {
      let removed = 0;
      for (const table of tables) {
        const result =
          await sql`delete from ${sql.table(`matchmaker.${table}`)} where universe_id = ${scope.binding.universeId}::uuid`.execute(
            clearCoreTransactionOf(scope),
          );
        removed += Number(result.numAffectedRows ?? 0);
      }
      removed += await deleteClearJobPayloads(scope, [refreshInputsQueue.name]);
      return { module: 'matchmaker', status: 'completed', removed };
    },
  },

  export: (declaration) =>
    exportReading(
      declaration,
      ['matchmaker.opt_ins'],
      'Inputs are a copy of the planets and stars of your own map, which the places export lists; an invitation points at a room, which belongs to the people in it.',
      async (scope) => {
        const rows = await sql<{ enabled: boolean; notify_match: boolean }>`
          select enabled, notify_match from matchmaker.opt_ins
          where universe_id = ${scope.authority.universeId}::uuid`.execute(transactionOf(scope));
        const row = rows.rows[0];
        return row === undefined ? {} : { matching: { on: row.enabled, tellMeWhenMatched: row.notify_match } };
      },
    ),
});
