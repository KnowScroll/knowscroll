import { sql } from 'kysely';
import { declareErasure } from '../../../infrastructure/erasure/declaration.js';
import { EXPORT_LIST_LIMIT, boundedSection, exportReading } from '../../../infrastructure/erasure/registry.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
interface ExportRow {
  readonly kind: string;
  readonly created_at: Date;
  readonly read_at: Date | null;
}

/**
 * Notices are account-keyed and are communication from other people, like a room: selective Clear keeps all of them. They
 * hold no message text, only a pointer to the message and who wrote it.
 *
 * Account deletion deletes every notice the person was left, and every notice whose actor is that account, because the notice
 * names them and the room is no longer theirs to point at. A notice the person left for others therefore goes with them.
 * Nothing else keeps their account ID: a notice points at a message that becomes a tombstone in the same deletion.
 *
 * The export holds the kind, the day and whether it was read, for the notices the person was left. It names no room and no other
 * person: those are other people's words and places.
 */
export const noticesErasure = declareErasure({
  module: 'notices',
  tables: [],
  accountTables: [{ schema: 'notices', table: 'notices', ownerColumn: 'account_id,actor_account_id' }],
  accountColumns: [
    { schema: 'notices', table: 'notices', column: 'account_id' },
    { schema: 'notices', table: 'notices', column: 'actor_account_id' },
  ],
  nonRowStores: [],

  /** Notices are account-keyed, so the universe eraser has nothing to remove. */
  erase() {
    return Promise.resolve({ module: 'notices', status: 'completed', removed: 0 });
  },

  /** Idempotent: a second run finds nothing. */
  async eraseAccount(scope) {
    const account = scope.accountId;
    const removed = await sql`
      delete from notices.notices where account_id = ${account}::uuid or actor_account_id = ${account}::uuid`.execute(
      transactionOf(scope.personal),
    );
    return { module: 'notices', status: 'completed', removed: Number(removed.numAffectedRows ?? 0) };
  },

  clear: {
    dispositions: { 'notices.notices': 'preserve' as const },
    erase() {
      return Promise.resolve({ module: 'notices', status: 'completed', removed: 0 });
    },
  },

  export: (declaration) =>
    exportReading(declaration, ['notices.notices'], 'Nothing else is declared.', async (scope, person) => {
      const rows = await sql<ExportRow>`
          select kind, created_at, read_at from notices.notices
          where account_id = ${person.accountId}::uuid
          order by created_at desc, notice_id desc
          limit ${EXPORT_LIST_LIMIT + 1}`.execute(transactionOf(scope));
      if (rows.rows.length === 0) return {};
      return {
        notices: boundedSection(
          rows.rows.map((row) => ({
            kind: row.kind,
            at: row.created_at.toISOString(),
            read: row.read_at !== null,
          })),
        ),
      };
    }),
});
