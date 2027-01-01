import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { Actor, SavedChange } from '../application/ports.js';
import type { ChangedItem } from '../domain/changes.js';
import type { FeatureMark, WithoutFeature } from '../domain/state.js';

/** A changed thing as `access.change_items` stores it: `on` and `off` for a yes or no, else the word or the name itself. */
export interface ItemRow {
  readonly thing: ChangedItem['thing'];
  readonly feature: string | null;
  readonly group_id: string | null;
  readonly group_name: string | null;
  readonly account_id: string | null;
  readonly before: string | null;
  readonly after: string | null;
}

const stored = (value: boolean | string | null): string | null =>
  typeof value === 'boolean' ? (value ? 'on' : 'off') : value;

export function rowOfItem(item: ChangedItem): ItemRow {
  return {
    thing: item.thing,
    feature: 'feature' in item ? item.feature : null,
    group_id: 'groupId' in item ? item.groupId : null,
    group_name: 'groupName' in item ? item.groupName : null,
    account_id: item.thing === 'member' ? item.accountId : null,
    before: stored(item.before),
    after: stored(item.after),
  };
}

/** The checks of the table hold what each kind of thing has, so its columns are read as they are. */
export function itemOfRow(row: ItemRow): ChangedItem {
  const feature = row.feature ?? '';
  const group = { groupId: row.group_id ?? '', groupName: row.group_name ?? '' };
  const flags = { before: row.before === 'on', after: row.after === 'on' };
  switch (row.thing) {
    case 'feature_group':
      return { thing: row.thing, feature, ...group, ...flags };
    case 'feature_everybody':
      return { thing: row.thing, feature, ...flags };
    case 'feature_others':
      return { thing: row.thing, feature, before: row.before as WithoutFeature, after: row.after as WithoutFeature };
    case 'feature_mark':
      return { thing: row.thing, feature, before: row.before as FeatureMark, after: row.after as FeatureMark };
    case 'group':
      return { thing: row.thing, groupId: group.groupId, before: row.before, after: row.after };
    case 'member':
      return { thing: row.thing, ...group, accountId: row.account_id, ...flags };
  }
}

interface ChangeRow {
  readonly revision: number;
  readonly saved_at: Date;
  readonly actor_kind: 'admin' | 'server';
  readonly actor_account_id: string | null;
  readonly actor_name: string | null;
  readonly puts_back: number | null;
  readonly items: readonly ItemRow[];
}

/** Saved changes with what they changed, newest first. */
export async function readChanges(
  db: Kysely<Database>,
  query: { readonly after?: number; readonly before?: number; readonly limit: number },
): Promise<readonly SavedChange[]> {
  const rows = await sql<ChangeRow>`
    select change.revision, change.saved_at, change.actor_kind, change.actor_account_id, change.actor_name, change.puts_back,
      (select json_agg(row_to_json(item) order by item.item_no) from access.change_items item where item.revision = change.revision) as items
    from access.changes change
    where change.revision > ${query.after ?? 0} and change.revision < ${query.before ?? 2_147_483_647}
    order by change.revision desc
    limit ${query.limit}`.execute(db);
  return rows.rows.map((row) => ({
    revision: row.revision,
    savedAt: row.saved_at,
    actor: actorOf(row),
    putsBack: row.puts_back,
    items: row.items.map(itemOfRow),
  }));
}

function actorOf(row: ChangeRow): SavedChange['actor'] {
  return row.actor_name === null
    ? { kind: 'admin', accountId: row.actor_account_id }
    : { kind: 'server', name: row.actor_name };
}

/** Putting back a save that made a group takes the group away, so everything that was done with it since goes too. */
export async function readLaterChangesOfSameThings(db: Kysely<Database>, revision: number): Promise<readonly number[]> {
  const rows = await sql<{ revision: number }>`
    select distinct later.revision
    from access.change_items item
    join access.change_items later on later.revision > item.revision and (
      (later.thing = item.thing and later.feature is not distinct from item.feature
        and later.group_id is not distinct from item.group_id and later.account_id is not distinct from item.account_id)
      or (item.thing = 'group' and item.before is null and later.group_id = item.group_id))
    where item.revision = ${revision}
    order by later.revision desc`.execute(db);
  return rows.rows.map((row) => row.revision);
}

export function columnsOfActor(actor: Actor): {
  readonly actor_kind: 'admin' | 'server';
  readonly actor_account_id: string | null;
  readonly actor_name: string | null;
} {
  return actor.kind === 'admin'
    ? { actor_kind: actor.kind, actor_account_id: actor.accountId, actor_name: null }
    : { actor_kind: actor.kind, actor_account_id: null, actor_name: actor.name };
}
