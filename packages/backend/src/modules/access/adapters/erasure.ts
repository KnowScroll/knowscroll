import { sql } from 'kysely';
import { declareErasure } from '../../../infrastructure/erasure/declaration.js';
import { exportReading } from '../../../infrastructure/erasure/registry.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';

/**
 * A membership says what a person may use. It goes with the account, and "Clear exploration" keeps it: it holds nothing they read or
 * did. The history of feature control stays, without the account: an admin's own saves and the times somebody was added or removed.
 *
 * The export names the groups the person is in and since when.
 */
export const accessErasure = declareErasure({
  module: 'access',
  tables: [],
  accountTables: [{ schema: 'access', table: 'members', ownerColumn: 'account_id' }],
  accountColumns: [
    { schema: 'access', table: 'members', column: 'account_id' },
    { schema: 'access', table: 'changes', column: 'actor_account_id' },
    { schema: 'access', table: 'change_items', column: 'account_id' },
  ],
  nonRowStores: [],

  /** Nothing is keyed by universe. */
  erase() {
    return Promise.resolve({ module: 'access', status: 'completed', removed: 0 });
  },

  /** Idempotent: a second run finds nothing. */
  async eraseAccount(scope) {
    const trx = transactionOf(scope.personal);
    const account = sql`${scope.accountId}::uuid`;
    const removed = await sql`delete from access.members where account_id = ${account}`.execute(trx);
    await sql`update access.changes set actor_account_id = null where actor_account_id = ${account}`.execute(trx);
    await sql`update access.change_items set account_id = null where account_id = ${account}`.execute(trx);
    return { module: 'access', status: 'completed', removed: Number(removed.numAffectedRows ?? 0) };
  },

  clear: {
    dispositions: {
      'access.members': 'preserve' as const,
      'access.changes': 'preserve' as const,
      'access.change_items': 'preserve' as const,
    },
    erase() {
      return Promise.resolve({ module: 'access', status: 'completed', removed: 0 });
    },
  },

  export: (declaration) =>
    exportReading(
      declaration,
      ['access.members'],
      'The history of feature control is about the app: it says which admin saved what, and when somebody was added or removed.',
      async (scope, person) => {
        const rows = await sql<{ name: string; added_at: Date }>`
          select grouped.name, member.added_at from access.members member
          join access.groups grouped using (group_id)
          where member.account_id = ${person.accountId}::uuid
          order by member.added_at, grouped.name`.execute(transactionOf(scope));
        if (rows.rows.length === 0) return {};
        return { groups: rows.rows.map((row) => ({ name: row.name, since: row.added_at.toISOString() })) };
      },
    ),
});
