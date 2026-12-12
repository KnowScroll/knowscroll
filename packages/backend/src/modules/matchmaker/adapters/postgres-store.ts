import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { MatchmakerStore, OptInRow, PoolRow, PoolStore } from '../application/ports.js';
import { inviteOf } from './invite-row.js';

const optInOf = (row: {
  enabled: boolean;
  notify_match: boolean;
  changed_at: Date | string;
  next_check_at: Date | string | null;
}): OptInRow => ({
  enabled: row.enabled,
  notifyMatch: row.notify_match,
  changedAt: new Date(row.changed_at),
  nextCheckAt: row.next_check_at === null ? null : new Date(row.next_check_at),
});

/**
 * Matchmaker's rows of one universe (migration 0147). Every method runs inside the caller's open personal scope, so a write
 * happens under the personal root; it reads only Matchmaker's own tables.
 */
export const matchmakerStore: MatchmakerStore = {
  async readOptIn(scope) {
    const row = await transactionOf(scope)
      .selectFrom('matchmaker.opt_ins')
      .select(['enabled', 'notify_match', 'changed_at', 'next_check_at'])
      .where('universe_id', '=', scope.authority.universeId)
      .executeTakeFirst();
    return row === undefined ? undefined : optInOf(row);
  },

  async saveOptIn(scope, accountId, row) {
    await transactionOf(scope)
      .insertInto('matchmaker.opt_ins')
      .values({
        universe_id: scope.authority.universeId,
        account_id: accountId,
        enabled: row.enabled,
        notify_match: row.notifyMatch,
        changed_at: row.changedAt,
        next_check_at: row.nextCheckAt,
      })
      .onConflict((conflict) =>
        conflict.column('universe_id').doUpdateSet({
          enabled: row.enabled,
          notify_match: row.notifyMatch,
          changed_at: row.changedAt,
          next_check_at: row.nextCheckAt,
        }),
      )
      .execute();
  },

  async writeInputs(scope, inputs, now) {
    const planetKeys = [...inputs.planetKeys];
    const systemKeys = [...inputs.systemKeys];
    await transactionOf(scope)
      .insertInto('matchmaker.inputs')
      .values({
        universe_id: scope.authority.universeId,
        planet_keys: planetKeys,
        system_keys: systemKeys,
        refreshed_at: now,
      })
      .onConflict((conflict) =>
        conflict
          .column('universe_id')
          .doUpdateSet({ planet_keys: planetKeys, system_keys: systemKeys, refreshed_at: now }),
      )
      .execute();
  },

  async deleteInputs(scope) {
    await transactionOf(scope)
      .deleteFrom('matchmaker.inputs')
      .where('universe_id', '=', scope.authority.universeId)
      .execute();
  },

  async scheduleCheck(scope, at) {
    await transactionOf(scope)
      .updateTable('matchmaker.opt_ins')
      .set({ next_check_at: at })
      .where('universe_id', '=', scope.authority.universeId)
      .where('enabled', '=', true)
      .execute();
  },

  async readInputs(scope) {
    const row = await transactionOf(scope)
      .selectFrom('matchmaker.inputs')
      .select(['planet_keys', 'system_keys'])
      .where('universe_id', '=', scope.authority.universeId)
      .executeTakeFirst();
    return row === undefined ? undefined : { planetKeys: row.planet_keys, systemKeys: row.system_keys };
  },

  async waitingInvites(scope, accountId, now) {
    const rows = await transactionOf(scope)
      .selectFrom('matchmaker.invites')
      .selectAll()
      .where('account_id', '=', accountId)
      .where('expires_at', '>', now)
      .where((builder) => builder.or([builder('answer', 'is', null), builder('answer', '=', 'yes')]))
      .where('joined_at', 'is', null)
      .orderBy('sent_at')
      .orderBy('invite_id')
      .execute();
    return rows.map(inviteOf);
  },

  async readAvoided(scope, now) {
    const rows = await transactionOf(scope)
      .selectFrom('matchmaker.avoided_topics')
      .select(['topic_kind', 'topic_id'])
      .where('universe_id', '=', scope.authority.universeId)
      .where((builder) => builder.or([builder('lifts_at', 'is', null), builder('lifts_at', '>', now)]))
      .execute();
    return rows.map((row) => ({ kind: row.topic_kind === 'planet' ? 'planet' : 'system', id: row.topic_id }));
  },

  async noteAvoided(scope, notes, now) {
    const trx = transactionOf(scope);
    const universeId = scope.authority.universeId;
    await trx
      .deleteFrom('matchmaker.avoided_topics')
      .where('universe_id', '=', universeId)
      .where('lifts_at', '<=', now)
      .execute();
    for (const { topic, liftsAt } of notes)
      // A topic that never lifts stays so; a cooldown only moves later; a note that never lifts makes any cooldown permanent.
      await sql`
        insert into matchmaker.avoided_topics (universe_id, topic_kind, topic_id, lifts_at, noted_at)
        values (${universeId}::uuid, ${topic.kind}, ${topic.id}, ${liftsAt}, ${now})
        on conflict (universe_id, topic_kind, topic_id) do update set
          lifts_at = case
            when matchmaker.avoided_topics.lifts_at is null or excluded.lifts_at is null then null
            else greatest(matchmaker.avoided_topics.lifts_at, excluded.lifts_at) end,
          noted_at = excluded.noted_at`.execute(trx);
  },
};

/**
 * The nightly pool: opted-in universes with inputs fresh enough, as one indexed query over Matchmaker's two tables. The universe's
 * epoch and recording generation come from its Identity row, the way Geography's own sweeps read them, so the person's own scope
 * can recheck exactly what this saw. It takes the people considered longest ago first, so a pool larger than one pass reads is read
 * over several nights (`markConsidered` says who was read). A universe that is not active, is being cleared or has recording off is not in the pool, and
 * neither is one whose inputs name no planet.
 */
export function poolStore(db: Kysely<Database>): PoolStore {
  return {
    async readPool({ freshSince, limit }) {
      const rows = await sql<{
        universe_id: string;
        account_id: string;
        privacy_epoch: number;
        recording_generation: number;
        planet_keys: string[];
        system_keys: string[];
      }>`
        select o.universe_id, o.account_id, u.privacy_epoch, u.recording_generation, i.planet_keys, i.system_keys
        from matchmaker.opt_ins o
        join matchmaker.inputs i on i.universe_id = o.universe_id
        join identity.universes u on u.id = o.universe_id
        join identity.accounts a on a.id = u.account_id
        where o.enabled and i.refreshed_at >= ${freshSince.toISOString()}::timestamptz and cardinality(i.planet_keys) > 0
          and u.status = 'active' and a.status = 'active' and u.clear_operation_id is null and u.recording_on
        order by o.last_considered_at nulls first, o.universe_id
        limit ${limit}`.execute(db);
      return rows.rows.map((row): PoolRow => ({
        universeId: row.universe_id,
        accountId: row.account_id,
        privacyEpoch: row.privacy_epoch,
        recordingGeneration: row.recording_generation,
        planetKeys: row.planet_keys,
        systemKeys: row.system_keys,
      }));
    },

    async markConsidered(universeIds, at) {
      if (universeIds.length === 0) return;
      // Matchmaker's own bookkeeping about when the pool last read a row: the opt-in's content is not touched.
      await db
        .updateTable('matchmaker.opt_ins')
        .set({ last_considered_at: at })
        .where('universe_id', 'in', [...universeIds])
        .execute();
    },
  };
}
