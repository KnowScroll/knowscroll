import type { FeatureName } from '@knowscroll/contracts';
import type { Kysely, Transaction } from 'kysely';
import { notifyFeaturesChanged } from '../../../infrastructure/notices/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import type { AccessTransaction, InAccessTransaction } from '../application/ports.js';
import type { ChangedItem } from '../domain/changes.js';
import { settingOf, type AccessState } from '../domain/state.js';
import { columnsOfActor, readChanges, readLaterChangesOfSameThings, rowOfItem } from './postgres-history.js';
import { readAccessState } from './postgres-state.js';

/**
 * What a feature needs when people start to have it, such as a job that builds what they missed. Bound by the composition root,
 * because this module knows no feature. It runs in the transaction of the save.
 */
export type AnnounceGained = (trx: Transaction<Database>, gained: readonly FeatureName[]) => Promise<void>;

/** For the server's own commands and for reads: jobs that look for missed work by themselves find it later. */
export const announceNothing: AnnounceGained = () => Promise.resolve();

/** Feature control over PostgreSQL. A save holds `access.head` until it ends, so saves run one after another. */
export function makeInAccessTransaction(db: Kysely<Database>, announceGained: AnnounceGained): InAccessTransaction {
  return (purpose, work) =>
    withTransaction(db, `access.${purpose}`, async (trx) => {
      if (purpose === 'save')
        await trx.selectFrom('access.head').select('revision').forUpdate().executeTakeFirstOrThrow();
      return work(accessTransaction(trx, purpose, announceGained));
    });
}

function accessTransaction(
  trx: Transaction<Database>,
  purpose: 'look' | 'save',
  announceGained: AnnounceGained,
): AccessTransaction {
  return {
    state: () => readAccessState(trx),
    async countPeople() {
      const row = await trx
        .selectFrom('identity.accounts')
        .select((eb) => eb.fn.countAll().as('people'))
        .where('status', '=', 'active')
        .executeTakeFirstOrThrow();
      return Number(row.people);
    },
    async holdActive(accountIds) {
      if (accountIds.length === 0) return new Set();
      const accounts = trx
        .selectFrom('identity.accounts')
        .select('id')
        .where('id', 'in', [...new Set(accountIds)])
        .where('status', '=', 'active')
        .orderBy('id');
      const rows = await (purpose === 'save' ? accounts.forShare() : accounts).execute();
      return new Set(rows.map((row) => row.id));
    },
    changes: (query) => readChanges(trx, query),
    laterChangesOfSameThings: (revision) => readLaterChangesOfSameThings(trx, revision),
    async save({ after, items, actor, putsBack, gained, now }) {
      const revision = after.revision + 1;
      await trx.updateTable('access.head').set({ revision }).execute();
      await trx
        .insertInto('access.changes')
        .values({ revision, saved_at: now, ...columnsOfActor(actor), puts_back: putsBack })
        .execute();
      await trx
        .insertInto('access.change_items')
        .values(items.map((item, n) => ({ revision, item_no: n, ...rowOfItem(item) })))
        .execute();
      await writeState(trx, after, items, { revision, now });
      await notifyFeaturesChanged(trx);
      await announceGained(trx, gained);
      return revision;
    },
  };
}

/** Brings the tables to the planned state, touching only what the items name: groups first, deleted groups last. */
async function writeState(
  trx: Transaction<Database>,
  after: AccessState,
  items: readonly ChangedItem[],
  saved: { readonly revision: number; readonly now: Date },
): Promise<void> {
  for (const item of items)
    if (item.thing === 'group' && item.after !== null)
      await trx
        .insertInto('access.groups')
        .values({ group_id: item.groupId, name: item.after })
        .onConflict((conflict) => conflict.column('group_id').doUpdateSet({ name: item.after ?? undefined }))
        .execute();

  const features = new Set(items.flatMap((item) => ('feature' in item ? [item.feature] : [])));
  for (const feature of features) {
    const { everybody, others, mark, since } = settingOf(after, feature);
    const row = { everybody, others, mark, since: since ?? saved.now };
    await trx
      .insertInto('access.features')
      .values({ feature, ...row })
      .onConflict((conflict) => conflict.column('feature').doUpdateSet(row))
      .execute();
  }

  const members: { readonly group_id: string; readonly account_id: string }[] = [];
  for (const item of items)
    if (item.thing === 'feature_group') {
      const key = { feature: item.feature, group_id: item.groupId };
      if (item.after) await trx.insertInto('access.feature_groups').values(key).execute();
      else
        await trx
          .deleteFrom('access.feature_groups')
          .where('feature', '=', key.feature)
          .where('group_id', '=', key.group_id)
          .execute();
    } else if (item.thing === 'member' && item.accountId !== null) {
      if (item.after) members.push({ group_id: item.groupId, account_id: item.accountId });
      else
        await trx
          .deleteFrom('access.members')
          .where('group_id', '=', item.groupId)
          .where('account_id', '=', item.accountId)
          .execute();
    }
  if (members.length > 0)
    await trx
      .insertInto('access.members')
      .values(members.map((member) => ({ ...member, added_at: saved.now, added_in: saved.revision })))
      // A closed account that was in the group before is not among the members a plan sees, and its row is still there.
      .onConflict((conflict) => conflict.columns(['group_id', 'account_id']).doNothing())
      .execute();

  for (const item of items)
    if (item.thing === 'group' && item.after === null) {
      await trx.deleteFrom('access.members').where('group_id', '=', item.groupId).execute();
      await trx.deleteFrom('access.groups').where('group_id', '=', item.groupId).execute();
    }
}
