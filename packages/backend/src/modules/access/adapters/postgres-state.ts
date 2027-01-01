import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { AccessState, FeatureMark, WithoutFeature } from '../domain/state.js';

interface StateRow {
  readonly revision: number;
  readonly features:
    | readonly {
        readonly feature: string;
        readonly everybody: boolean;
        readonly others: WithoutFeature;
        readonly mark: FeatureMark;
        readonly since: string;
        readonly groups: readonly string[];
      }[]
    | null;
  readonly groups:
    | readonly {
        readonly id: string;
        readonly name: string;
        readonly members: Readonly<Record<string, string>> | null;
      }[]
    | null;
}

/**
 * Everything feature control stores, in one statement, so that it fits together whoever saves meanwhile. With `accountId`, only that
 * person is among the members. Members are active accounts.
 */
export async function readAccessState(db: Kysely<Database>, accountId?: string): Promise<AccessState> {
  const one = accountId === undefined ? sql`` : sql`and member.account_id = ${accountId}::uuid`;
  const result = await sql<StateRow>`
    select head.revision,
      (select json_agg(json_build_object(
          'feature', feature.feature, 'everybody', feature.everybody, 'others', feature.others, 'mark', feature.mark,
          'since', feature.since,
          'groups', array(select chosen.group_id from access.feature_groups chosen where chosen.feature = feature.feature)))
        from access.features feature) as features,
      (select json_agg(json_build_object(
          'id', grouped.group_id, 'name', grouped.name,
          'members', (select json_object_agg(member.account_id, member.added_at)
            from access.members member
            join identity.accounts account on account.id = member.account_id and account.status = 'active'
            where member.group_id = grouped.group_id ${one})))
        from access.groups grouped) as groups
    from access.head head`.execute(db);
  const row = result.rows[0];
  if (row === undefined) throw new Error('access.head has no row');
  return {
    revision: row.revision,
    features: new Map(
      (row.features ?? []).map(({ feature, everybody, others, mark, since, groups }) => [
        feature,
        { everybody, others, mark, since: new Date(since), groups: new Set(groups) },
      ]),
    ),
    groups: new Map(
      (row.groups ?? []).map(({ id, name, members }) => [
        id,
        { name, members: new Map(Object.entries(members ?? {}).map(([account, added]) => [account, new Date(added)])) },
      ]),
    ),
  };
}

/** How many changes were saved: the cheapest question that tells whether a state read before is still right. */
export async function readAccessRevision(db: Kysely<Database>): Promise<number> {
  const row = await db.selectFrom('access.head').select('revision').executeTakeFirstOrThrow();
  return row.revision;
}
