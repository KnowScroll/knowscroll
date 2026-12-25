import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { UniverseDeltaSchema, GeographyAliasSchema } from '@knowscroll/contracts';
import { recordingTransactionOf } from '../../../infrastructure/postgres/recording-scope.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type {
  GeographyStore,
  GeographyRun,
  GeographyRunHeader,
  GeographySource,
  GeographyContext,
  RegionConstraintPorts,
} from '../application/ports.js';
import { type Place, type Route } from '../domain/policy.js';
import { QUIET_SWEEP } from '../domain/quiet.js';
const owner = (s: Parameters<GeographyStore['state']>[0]) => ({
  tx: transactionOf(s),
  u: s.authority.universeId,
  e: s.authority.privacyEpoch,
});
type OriginRow = {
  recording_account_id: string | null;
  recording_generation: number | null;
  recording_origin_kind: string | null;
  recording_origin_command_id: string | null;
  recording_origin_source_revision: number | null;
};
function source(g: number | null, k: string | null, c: string | null, r: number | null): GeographySource | undefined {
  if (g === null) {
    if (k !== null || c !== null || r !== null) throw new Error('GEOGRAPHY_STORED_ORIGIN');
    return undefined;
  }
  if (k === 'command' && c !== null && r === null) return { generation: g, kind: k, commandId: c };
  if (k === 'material' && r !== null && r > 0 && c === null) return { generation: g, kind: k, sourceRevision: r };
  if (k === 'legacy1' && g === 1 && r === null && c === null) return { generation: 1, kind: k };
  throw new Error('GEOGRAPHY_STORED_ORIGIN');
}
type HeaderRow = OriginRow & {
  id: string;
  desired_revision: number;
  status: GeographyRun['status'];
  claim_id: string | null;
  claim_until: Date | null;
  normal_wake_id: string | null;
  claim_wake_claim_id: string | null;
  recording_context_sha256: string | null;
  recording_model_context_sha256: string | null;
  has_context: boolean;
  outcome: string | null;
};
function header(r: HeaderRow): GeographyRunHeader {
  const origin = source(
    r.recording_generation,
    r.recording_origin_kind,
    r.recording_origin_command_id,
    r.recording_origin_source_revision,
  );
  if (origin ? !r.recording_account_id : r.recording_account_id !== null) throw new Error('GEOGRAPHY_STORED_ACCOUNT');
  return {
    id: r.id,
    desiredRevision: r.desired_revision,
    status: r.status,
    hasContext: r.has_context,
    ...(origin ? { recording: { accountId: r.recording_account_id!, source: origin } } : {}),
    ...(r.claim_id ? { claimId: r.claim_id } : {}),
    ...(r.claim_until ? { claimUntil: r.claim_until.toISOString() } : {}),
    ...(r.normal_wake_id ? { normalWakeId: r.normal_wake_id } : {}),
    ...(r.claim_wake_claim_id ? { claimWakeClaimId: r.claim_wake_claim_id } : {}),
    ...(r.recording_context_sha256 ? { contextSha256: r.recording_context_sha256 } : {}),
    ...(r.recording_model_context_sha256 ? { modelContextSha256: r.recording_model_context_sha256 } : {}),
    ...(r.outcome ? { outcome: r.outcome } : {}),
  };
}
/** Exact indexed selectors under the existing live personal scope; no private support refs. */
export const readRegionPlace: RegionConstraintPorts['object'] = async (scope, selector) => {
  const { tx, u, e } = owner(scope);
  const predicate = 'id' in selector ? sql`id=${selector.id}::uuid` : sql`semantic_key=${selector.key}`;
  const row = (
    await sql<{ id: string; semantic_key: string; payload: unknown }>`
    select id,semantic_key,payload from geography.objects
    where universe_id=${u}::uuid and privacy_epoch=${e} and ${predicate} limit 1`.execute(tx)
  ).rows[0];
  if (!row) return undefined;
  if (
    !row.payload ||
    typeof row.payload !== 'object' ||
    !('id' in row.payload) ||
    !('key' in row.payload) ||
    row.payload.id !== row.id ||
    row.payload.key !== row.semantic_key
  )
    throw new Error('GEOGRAPHY_STORED_IDENTITY');
  return row.payload;
};
/** Every private lookup retains universe and epoch predicates; IDs grant no access. */
export const geographyStore: GeographyStore = {
  async root(cap) {
    const r = await recordingTransactionOf(cap)
      .selectFrom('identity.universes')
      .select(['account_id', 'revision'])
      .where('id', '=', cap.personal.authority.universeId)
      .executeTakeFirstOrThrow();
    return { accountId: r.account_id, revision: r.revision };
  },
  async header(scope, id) {
    const { tx, u, e } = owner(scope);
    const r = (
      await sql<HeaderRow>`select id,desired_revision,status,claim_id,claim_until,normal_wake_id,claim_wake_claim_id,recording_account_id,recording_generation,recording_origin_kind,recording_origin_command_id,recording_origin_source_revision,recording_context_sha256,recording_model_context_sha256,(context is not null) as has_context,outcome from geography.runs where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid`.execute(
        tx,
      )
    ).rows[0];
    return r ? header(r) : undefined;
  },
  async accountingHeader(scope, id) {
    const { tx, u, e } = owner(scope);
    const r = (
      await sql<{
        id: string;
        status: GeographyRun['status'];
        recording_account_id: string | null;
        recording_generation: number | null;
        normal_wake_id: string | null;
        legacy_origin: boolean;
        claim_id: string | null;
        claim_until: Date | null;
        claim_wake_claim_id: string | null;
      }>`select id,status,recording_account_id,recording_generation,normal_wake_id,claim_id,claim_until,claim_wake_claim_id,(recording_account_id is null and recording_generation is null and recording_origin_kind is null and recording_origin_command_id is null and recording_origin_source_revision is null and recording_context_sha256 is null and recording_model_context_sha256 is null) as legacy_origin from geography.runs where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid`.execute(
        tx,
      )
    ).rows[0];
    return r
      ? {
          id: r.id,
          status: r.status,
          legacyOrigin: r.legacy_origin,
          ...(r.claim_id ? { claimId: r.claim_id } : {}),
          ...(r.claim_until ? { claimUntil: r.claim_until.toISOString() } : {}),
          ...(r.claim_wake_claim_id ? { claimWakeClaimId: r.claim_wake_claim_id } : {}),
          ...(r.normal_wake_id ? { normalWakeId: r.normal_wake_id } : {}),
          ...(r.recording_account_id ? { accountId: r.recording_account_id } : {}),
          ...(r.recording_generation === null ? {} : { generation: r.recording_generation }),
        }
      : undefined;
  },
  async context(cap, id) {
    const r = await recordingTransactionOf(cap)
      .selectFrom('geography.runs')
      .select('context')
      .where('universe_id', '=', cap.personal.authority.universeId)
      .where('privacy_epoch', '=', cap.personal.authority.privacyEpoch)
      .where('id', '=', id)
      .executeTakeFirst();
    return r?.context as unknown as GeographyContext | undefined;
  },
  async consumeNormalWake(scope, id, wakeId) {
    const { tx, u, e } = owner(scope);
    const result =
      await sql`update geography.runs set normal_wake_id=null,updated_at=now() where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid and normal_wake_id=${wakeId}::uuid returning id`.execute(
        tx,
      );
    return result.rows.length === 1;
  },
  async setNormalWake(scope, id, wakeId) {
    const { tx, u, e } = owner(scope);
    const result =
      await sql`update geography.runs set normal_wake_id=${wakeId}::uuid,updated_at=now() where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid and normal_wake_id is null and status in('queued','prepared','blocked','unknown') returning id`.execute(
        tx,
      );
    return result.rows.length === 1;
  },
  async finishUnadmitted(scope, id, claimId, settlement) {
    const { tx, u, e } = owner(scope);
    const result =
      await sql`update geography.runs set status=${settlement.status},outcome=${settlement.outcome},claim_id=null,claim_until=null,claim_wake_claim_id=null,updated_at=now() where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid and status='prepared' and claim_id=${claimId}::uuid and claim_wake_claim_id=${claimId}::uuid and normal_wake_id is null returning id`.execute(
        tx,
      );
    if (result.rows.length !== 1) throw new Error('GEOGRAPHY_UNADMITTED_CLAIM_CHANGED');
  },
  async retire(scope, id, outcome = 'recording_revoked') {
    const { tx, u, e } = owner(scope);
    await sql`update geography.runs set status='stale',outcome=${outcome},claim_id=null,claim_until=null,normal_wake_id=null,claim_wake_claim_id=null,updated_at=now() where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid and status in('queued','prepared','blocked','unknown')`.execute(
      tx,
    );
  },
  async state(scope) {
    const { tx, u, e } = owner(scope);
    const row = (
      await sql<{
        revision: number;
        structure_revision: number;
        activity_revision: number;
        desired_revision: number;
        material_revision: number;
        published_revision: number;
        active_run_id: string | null;
        desired_recording_generation: number | null;
        desired_origin_kind: string | null;
        desired_origin_command_id: string | null;
        desired_origin_source_revision: number | null;
        next_run_not_before: Date | null;
      }>`select revision,structure_revision,activity_revision,desired_revision,material_revision,published_revision,active_run_id,desired_recording_generation,desired_origin_kind,desired_origin_command_id,desired_origin_source_revision,next_run_not_before from geography.state where universe_id=${u}::uuid and privacy_epoch=${e}`.execute(
        tx,
      )
    ).rows[0];
    return row
      ? {
          revision: row.revision,
          structureRevision: row.structure_revision,
          activityRevision: row.activity_revision,
          desiredRevision: row.desired_revision,
          materialRevision: row.material_revision,
          publishedRevision: row.published_revision,
          ...(source(
            row.desired_recording_generation,
            row.desired_origin_kind,
            row.desired_origin_command_id,
            row.desired_origin_source_revision,
          )
            ? {
                desiredSource: source(
                  row.desired_recording_generation,
                  row.desired_origin_kind,
                  row.desired_origin_command_id,
                  row.desired_origin_source_revision,
                ),
              }
            : {}),
          ...(row.active_run_id ? { activeRunId: row.active_run_id } : {}),
          ...(row.next_run_not_before ? { nextRunNotBefore: row.next_run_not_before.toISOString() } : {}),
        }
      : {
          revision: 0,
          structureRevision: 0,
          activityRevision: 0,
          desiredRevision: 0,
          materialRevision: 0,
          publishedRevision: 0,
        };
  },
  async writeState(scope, s) {
    const { tx, u, e } = owner(scope);
    await sql`insert into geography.state(universe_id,privacy_epoch,revision,structure_revision,activity_revision,desired_revision,material_revision,published_revision,active_run_id,desired_recording_generation,desired_origin_kind,desired_origin_command_id,desired_origin_source_revision,next_run_not_before)
 values(${u}::uuid,${e},${s.revision},${s.structureRevision},${s.activityRevision},${s.desiredRevision},${s.materialRevision},${s.publishedRevision},${s.activeRunId ?? null}::uuid,${s.desiredSource?.generation ?? null},${s.desiredSource?.kind ?? null},${s.desiredSource?.kind === 'command' ? s.desiredSource.commandId : null}::uuid,${s.desiredSource?.kind === 'material' ? s.desiredSource.sourceRevision : null},${s.nextRunNotBefore ?? null}::timestamptz)
 on conflict(universe_id,privacy_epoch) do update set revision=excluded.revision,structure_revision=excluded.structure_revision,activity_revision=excluded.activity_revision,desired_revision=excluded.desired_revision,material_revision=excluded.material_revision,published_revision=excluded.published_revision,active_run_id=excluded.active_run_id,desired_recording_generation=excluded.desired_recording_generation,desired_origin_kind=excluded.desired_origin_kind,desired_origin_command_id=excluded.desired_origin_command_id,desired_origin_source_revision=excluded.desired_origin_source_revision,next_run_not_before=excluded.next_run_not_before`.execute(
      tx,
    );
  },
  async view(scope) {
    const { tx, u, e } = owner(scope);
    const objects = (
      await sql<{
        id: string;
        semantic_key: string;
        payload: Place;
      }>`select id,semantic_key,payload from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} order by id limit 1001`.execute(
        tx,
      )
    ).rows;
    const relations = (
      await sql<{
        id: string;
        semantic_key: string;
        kind: string;
        payload: unknown;
      }>`select id,semantic_key,kind,payload from geography.relations where universe_id=${u}::uuid and privacy_epoch=${e} order by id limit 1001`.execute(
        tx,
      )
    ).rows;
    if (objects.some((r) => r.id !== r.payload.id || r.semantic_key !== r.payload.key))
      throw new Error('GEOGRAPHY_STORED_IDENTITY');
    return {
      state: await geographyStore.state(scope),
      objects: objects.map((r) => r.payload),
      routes: relations
        .filter((r) => r.kind === 'route')
        .map((r) => {
          const route = r.payload as Route;
          if (route.id !== r.id) throw new Error('GEOGRAPHY_STORED_IDENTITY');
          return route;
        }),
      aliases: relations.filter((r) => r.kind === 'alias').map((r) => GeographyAliasSchema.parse(r.payload)),
    };
  },
  async outline(scope) {
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        id: string;
        semantic_key: string;
        payload_id: string | null;
        payload_key: string | null;
        kind: Place['kind'];
        truth_status: Place['truthStatus'];
        concept_id: string;
      }>`select id,semantic_key,payload->>'id' as payload_id,payload->>'key' as payload_key,payload->>'kind' as kind,
        payload->>'truthStatus' as truth_status,payload->>'conceptId' as concept_id
        from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} order by id limit 1001`.execute(tx)
    ).rows;
    if (rows.some((r) => r.id !== r.payload_id || r.semantic_key !== r.payload_key))
      throw new Error('GEOGRAPHY_STORED_IDENTITY');
    return {
      state: await geographyStore.state(scope),
      places: rows.map((r) => ({ id: r.id, kind: r.kind, truthStatus: r.truth_status, conceptId: r.concept_id })),
    };
  },
  async structure(scope) {
    const { tx, u, e } = owner(scope);
    const row = (
      await sql<{ objects: number; relations: number }>`select
        (select count(*) from (select 1 from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} limit 1001) o)::int as objects,
        (select count(*) from (select 1 from geography.relations where universe_id=${u}::uuid and privacy_epoch=${e} limit 1001) r)::int as relations`.execute(
        tx,
      )
    ).rows[0]!;
    return { objects: row.objects, relations: row.relations };
  },
  async places(scope, keys) {
    if (!keys.length) return [];
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        id: string;
        semantic_key: string;
        payload: Place;
        last_support_at: Date | null;
      }>`select id,semantic_key,payload,last_support_at from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} and semantic_key=any(${[...keys]}::text[]) order by semantic_key`.execute(
        tx,
      )
    ).rows;
    return rows.map((r) => {
      if (r.id !== r.payload.id || r.semantic_key !== r.payload.key) throw new Error('GEOGRAPHY_STORED_IDENTITY');
      return { place: r.payload, lastSupportAt: r.last_support_at?.toISOString() };
    });
  },
  async placesById(scope, ids) {
    if (!ids.length) return [];
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        id: string;
        semantic_key: string;
        payload: Place;
      }>`select id,semantic_key,payload from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} and id=any(${[...ids]}::uuid[]) order by id`.execute(
        tx,
      )
    ).rows;
    return rows.map((r) => {
      if (r.id !== r.payload.id || r.semantic_key !== r.payload.key) throw new Error('GEOGRAPHY_STORED_IDENTITY');
      return r.payload;
    });
  },
  async routes(scope, keys) {
    if (!keys.length) return [];
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        id: string;
        payload: Route;
      }>`select id,payload from geography.relations where universe_id=${u}::uuid and privacy_epoch=${e} and kind='route' and semantic_key=any(${[...keys]}::text[]) order by semantic_key`.execute(
        tx,
      )
    ).rows;
    return rows.map((r) => {
      if (r.payload.id !== r.id) throw new Error('GEOGRAPHY_STORED_IDENTITY');
      return r.payload;
    });
  },
  async placeSecret(scope, create) {
    const { tx, u, e } = owner(scope);
    if (!create) {
      const row = (
        await sql<{
          place_secret: string | null;
        }>`select place_secret from geography.state where universe_id=${u}::uuid and privacy_epoch=${e}`.execute(tx)
      ).rows[0];
      return row?.place_secret ?? undefined;
    }
    const row = (
      await sql<{
        place_secret: string;
      }>`insert into geography.state(universe_id,privacy_epoch,place_secret) values(${u}::uuid,${e},${randomBytes(32).toString('hex')})
 on conflict(universe_id,privacy_epoch) do update set place_secret=coalesce(geography.state.place_secret,excluded.place_secret) returning place_secret`.execute(
        tx,
      )
    ).rows[0]!;
    return row.place_secret;
  },
  async saveSchedule(scope, schedules) {
    if (!schedules.length) return;
    const { tx, u, e } = owner(scope);
    await sql`update geography.objects o set last_support_at=x.last_support_at,quiet_check_at=x.quiet_check_at,quiet_attempts=0
 from unnest(${schedules.map((s) => s.key)}::text[],${schedules.map((s) => s.lastSupportAt)}::timestamptz[],${schedules.map((s) => s.quietCheckAt)}::timestamptz[]) as x(semantic_key,last_support_at,quiet_check_at)
 where o.universe_id=${u}::uuid and o.privacy_epoch=${e} and o.semantic_key=x.semantic_key`.execute(tx);
  },
  async deferQuiet(scope, ids, at) {
    if (!ids.length) return;
    const { tx, u, e } = owner(scope);
    await sql`update geography.objects set quiet_check_at=${at.toISOString()}::timestamptz where universe_id=${u}::uuid and privacy_epoch=${e} and id=any(${[...ids]}::uuid[])`.execute(
      tx,
    );
  },
  async backOffQuiet(scope, ids, now) {
    if (!ids.length) return;
    const { tx, u, e } = owner(scope);
    const base = QUIET_SWEEP.unreadBaseMs,
      cap = QUIET_SWEEP.parkMs,
      attempts = QUIET_SWEEP.unreadAttempts;
    // The same rule as `unreadRetryMs`: base, doubling, up to the cap, and none after `attempts` looks.
    await sql`update geography.objects set quiet_attempts=quiet_attempts+1,
      quiet_check_at=case when quiet_attempts+1>=${attempts} then null
        else ${now.toISOString()}::timestamptz + least(${cap}::float8,${base}::float8*power(2,quiet_attempts))*interval '1 millisecond' end
      where universe_id=${u}::uuid and privacy_epoch=${e} and id=any(${[...ids]}::uuid[])`.execute(tx);
  },
  async duePlaces(scope, at, limit) {
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        id: string;
        semantic_key: string;
        payload: Place;
      }>`select id,semantic_key,payload from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} and quiet_check_at<=${at.toISOString()}::timestamptz order by quiet_check_at,id limit ${limit}`.execute(
        tx,
      )
    ).rows;
    return rows.map((r) => {
      if (r.id !== r.payload.id || r.semantic_key !== r.payload.key) throw new Error('GEOGRAPHY_STORED_IDENTITY');
      return r.payload;
    });
  },
  async head(scope) {
    const { tx, u, e } = owner(scope);
    const count = (
      await sql<{
        n: string;
      }>`select count(*)::text as n from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e}`.execute(
        tx,
      )
    ).rows[0]!.n;
    return { state: await geographyStore.state(scope), objectCount: Number(count) };
  },
  async systemView(scope, systemIds) {
    const { tx, u, e } = owner(scope);
    if (!systemIds.length) return { objects: [], routes: [], aliases: [] };
    const placesWhere = (column: ReturnType<typeof sql>, values: readonly string[], cast: 'uuid' | 'text') =>
      sql<{ id: string; semantic_key: string; payload: Place }>`select id,semantic_key,payload from geography.objects
        where universe_id=${u}::uuid and privacy_epoch=${e} and ${column} in (${sql.join(values.map((v) => (cast === 'uuid' ? sql`${v}::uuid` : sql`${v}`)))})
        order by id`.execute(tx);
    const systems = (await placesWhere(sql`id`, systemIds, 'uuid')).rows.filter((r) => r.payload.kind === 'system');
    const children = systems.length
      ? (
          await placesWhere(
            sql`payload->>'parentKey'`,
            systems.map((r) => r.semantic_key),
            'text',
          )
        ).rows
      : [];
    const planets = children.filter((r) => r.payload.kind === 'planet');
    const regions = planets.length
      ? (
          await placesWhere(
            sql`payload->>'parentKey'`,
            planets.map((r) => r.semantic_key),
            'text',
          )
        ).rows
      : [];
    const rows = [...systems, ...children, ...regions];
    if (rows.some((r) => r.id !== r.payload.id || r.semantic_key !== r.payload.key))
      throw new Error('GEOGRAPHY_STORED_IDENTITY');
    const planetKeys = planets.map((r) => r.semantic_key);
    const routes = planetKeys.length
      ? (
          await sql<{
            id: string;
            payload: Route;
          }>`select id,payload from geography.relations where universe_id=${u}::uuid and privacy_epoch=${e} and kind='route'
            and payload->>'fromKey' in (${sql.join(planetKeys)}) order by id`.execute(tx)
        ).rows
      : [];
    if (routes.some((r) => r.id !== r.payload.id)) throw new Error('GEOGRAPHY_STORED_IDENTITY');
    const ids = rows.map((r) => r.id);
    const aliases = ids.length
      ? (
          await sql<{
            payload: unknown;
          }>`select payload from geography.relations where universe_id=${u}::uuid and privacy_epoch=${e} and kind='alias'
            and (payload->>'fromObjectId' in (${sql.join(ids)}) or payload->>'toObjectId' in (${sql.join(ids)})) order by id`.execute(
            tx,
          )
        ).rows
      : [];
    return {
      objects: rows.map((r) => r.payload),
      routes: routes.map((r) => r.payload),
      aliases: aliases.map((r) => GeographyAliasSchema.parse(r.payload)),
    };
  },
  async changedSystems(scope, since, after, limit) {
    const { tx, u, e } = owner(scope);
    const floor = after ?? '00000000-0000-0000-0000-000000000000';
    const rows = (
      await sql<{ id: string }>`
        with changed_objects as (
          select payload from geography.objects
          where universe_id=${u}::uuid and privacy_epoch=${e} and (payload->>'objectRevision')::integer>${since}
        ), changed_routes as (
          select payload->>'fromKey' as from_key from geography.relations
          where universe_id=${u}::uuid and privacy_epoch=${e} and kind='route' and (payload->>'relationRevision')::integer>${since}
        ), system_keys as (
          select payload->>'key' as key from changed_objects where payload->>'kind'='system'
          union select payload->>'parentKey' from changed_objects where payload->>'kind' in ('star','planet')
          union select planet.payload->>'parentKey' from changed_objects c
            join geography.objects planet on planet.universe_id=${u}::uuid and planet.privacy_epoch=${e} and planet.semantic_key=c.payload->>'parentKey'
            where c.payload->>'kind'='region'
          union select planet.payload->>'parentKey' from changed_routes r
            join geography.objects planet on planet.universe_id=${u}::uuid and planet.privacy_epoch=${e} and planet.semantic_key=r.from_key
        )
        select s.id from geography.objects s
        where s.universe_id=${u}::uuid and s.privacy_epoch=${e} and s.payload->>'kind'='system' and s.id>${floor}::uuid
          and s.semantic_key in (select key from system_keys)
        order by s.id limit ${limit + 1}`.execute(tx)
    ).rows;
    return { systemIds: rows.slice(0, limit).map((r) => r.id), more: rows.length > limit };
  },
  async pageObjects(scope, after, limit) {
    const { tx, u, e } = owner(scope);
    const floor = after ?? '00000000-0000-0000-0000-000000000000';
    const rows = (
      await sql<{
        id: string;
        semantic_key: string;
        payload: Place;
        parent_id: string | null;
      }>`select o.id,o.semantic_key,o.payload,parent.id as parent_id from geography.objects o
        left join geography.objects parent on parent.universe_id=o.universe_id and parent.privacy_epoch=o.privacy_epoch and parent.semantic_key=o.payload->>'parentKey'
        where o.universe_id=${u}::uuid and o.privacy_epoch=${e} and o.id>${floor}::uuid
        order by o.id limit ${limit}`.execute(tx)
    ).rows;
    if (rows.some((r) => r.id !== r.payload.id || r.semantic_key !== r.payload.key))
      throw new Error('GEOGRAPHY_STORED_IDENTITY');
    return rows.map((r) => ({ place: r.payload, parentId: r.parent_id }));
  },
  async hasObject(scope, id) {
    const { tx, u, e } = owner(scope);
    return (
      (
        await sql`select 1 from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} and id=${id}::uuid`.execute(
          tx,
        )
      ).rows.length === 1
    );
  },
  async writeRun(scope, r) {
    const { tx, u, e } = owner(scope);
    // Updating an existing exact row must not propose an incomplete INSERT tuple: PostgreSQL
    // checks that tuple before ON CONFLICT, even when the old frozen context would be retained.
    const updated = await sql`update geography.runs set
 desired_revision=${r.desiredRevision},status=${r.status},claim_id=${r.claimId ?? null}::uuid,claim_until=${r.claimUntil ?? null}::timestamptz,
 context=coalesce(${r.context ? JSON.stringify(r.context) : null}::jsonb,geography.runs.context),
 proposal=coalesce(${r.proposal ? JSON.stringify(r.proposal) : null}::jsonb,geography.runs.proposal),
 attempt_id=coalesce(${r.attemptId ?? null}::uuid,geography.runs.attempt_id),outcome=${r.outcome ?? null},
 recording_account_id=coalesce(${r.recording?.accountId ?? null}::uuid,geography.runs.recording_account_id),
 recording_generation=coalesce(${r.recording?.source.generation ?? null},geography.runs.recording_generation),
 recording_origin_kind=coalesce(${r.recording?.source.kind ?? null},geography.runs.recording_origin_kind),
 recording_origin_command_id=coalesce(${r.recording?.source.kind === 'command' ? r.recording.source.commandId : null}::uuid,geography.runs.recording_origin_command_id),
 recording_origin_source_revision=coalesce(${r.recording?.source.kind === 'material' ? r.recording.source.sourceRevision : null},geography.runs.recording_origin_source_revision),
 recording_context_sha256=coalesce(${r.contextSha256 ?? null},geography.runs.recording_context_sha256),
 recording_model_context_sha256=coalesce(${r.modelContextSha256 ?? null},geography.runs.recording_model_context_sha256),
 normal_wake_id=${r.normalWakeId ?? null}::uuid,claim_wake_claim_id=${r.claimWakeClaimId ?? null}::uuid,updated_at=now()
 where universe_id=${u}::uuid and privacy_epoch=${e} and id=${r.id}::uuid`.execute(tx);
    if (updated.numAffectedRows === 1n) return;
    if (updated.numAffectedRows !== 0n) throw new Error('GEOGRAPHY_RUN_WRITE_CARDINALITY');
    // Only ensureCartography's new queued marked run can be inserted. A deleted/mismatched
    // metadata header must fail, never recreate a run or fetch/overwrite its private context.
    if (
      'hasContext' in r ||
      r.status !== 'queued' ||
      !r.recording ||
      r.context !== undefined ||
      r.contextSha256 !== undefined ||
      r.modelContextSha256 !== undefined ||
      r.claimId !== undefined ||
      r.claimUntil !== undefined ||
      r.normalWakeId !== undefined ||
      r.claimWakeClaimId !== undefined ||
      r.proposal !== undefined ||
      r.attemptId !== undefined ||
      r.outcome !== undefined
    )
      throw new Error('GEOGRAPHY_NEW_RUN_SHAPE_INVALID');
    await sql`insert into geography.runs(universe_id,privacy_epoch,id,desired_revision,status,claim_id,claim_until,context,proposal,attempt_id,outcome,recording_account_id,recording_generation,recording_origin_kind,recording_origin_command_id,recording_origin_source_revision,recording_context_sha256,recording_model_context_sha256,normal_wake_id,claim_wake_claim_id)
 values(${u}::uuid,${e},${r.id}::uuid,${r.desiredRevision},${r.status},${r.claimId ?? null}::uuid,${r.claimUntil ?? null}::timestamptz,${r.context ? JSON.stringify(r.context) : null}::jsonb,${r.proposal ? JSON.stringify(r.proposal) : null}::jsonb,${r.attemptId ?? null}::uuid,${r.outcome ?? null},${r.recording?.accountId ?? null}::uuid,${r.recording?.source.generation ?? null},${r.recording?.source.kind ?? null},${r.recording?.source.kind === 'command' ? r.recording.source.commandId : null}::uuid,${r.recording?.source.kind === 'material' ? r.recording.source.sourceRevision : null},${r.contextSha256 ?? null},${r.modelContextSha256 ?? null},${r.normalWakeId ?? null}::uuid,${r.claimWakeClaimId ?? null}::uuid)`.execute(
      tx,
    );
  },
  async findDelta(scope, id) {
    const { tx, u, e } = owner(scope);
    const r = (
      await sql<{
        input_sha256: string;
        payload: unknown;
      }>`select input_sha256,payload from geography.deltas where universe_id=${u}::uuid and privacy_epoch=${e} and transition_id=${id}::uuid`.execute(
        tx,
      )
    ).rows[0];
    return r ? { hash: r.input_sha256, delta: UniverseDeltaSchema.parse(r.payload) } : undefined;
  },
  async deltas(scope, after, limit) {
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        payload: unknown;
      }>`select payload from geography.deltas where universe_id=${u}::uuid and privacy_epoch=${e} and revision>${after} order by revision limit ${limit}`.execute(
        tx,
      )
    ).rows;
    return rows.map((r) => UniverseDeltaSchema.parse(r.payload));
  },
  async systems(scope) {
    const { tx, u, e } = owner(scope);
    // The order a system formed in is the revision of the delta that created it; a place keeps that transition for ever.
    const rows = (
      await sql<{ id: string; semantic_key: string; system_id: string; label: string }>`select o.id,o.semantic_key,
        o.payload->>'conceptId' as system_id,o.payload->>'label' as label
      from geography.objects o
      left join geography.deltas d on d.universe_id=o.universe_id and d.privacy_epoch=o.privacy_epoch
        and d.transition_id=case when o.payload->>'originTransitionId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (o.payload->>'originTransitionId')::uuid end
      where o.universe_id=${u}::uuid and o.privacy_epoch=${e} and o.semantic_key like 'system:%:factual'
      order by d.revision asc nulls first,o.semantic_key limit 1001`.execute(tx)
    ).rows;
    return rows.map((row) => ({ id: row.id, key: row.semantic_key, systemId: row.system_id, label: row.label }));
  },
  async hasUngroupedStars(scope) {
    const { tx, u, e } = owner(scope);
    const row = (
      await sql<{ waiting: boolean }>`select exists(select 1 from geography.objects o
        where o.universe_id=${u}::uuid and o.privacy_epoch=${e} and o.semantic_key like 'system:%:factual'
          and not exists(select 1 from geography.group_members m where m.universe_id=o.universe_id and m.system_id=o.id)) as waiting`.execute(
        tx,
      )
    ).rows[0]!;
    return row.waiting;
  },
  async grouping(scope) {
    const { tx, u, e } = owner(scope);
    const groups = (
      await sql<{
        id: string;
        group_key: string;
        level: 'cluster' | 'supercluster';
        supercluster_id: string | null;
        formed_order: number;
        name: string;
        name_source: 'model' | 'first_star';
      }>`select id,group_key,level,supercluster_id,formed_order,name,name_source from geography.place_groups
      where universe_id=${u}::uuid and privacy_epoch=${e} order by formed_order`.execute(tx)
    ).rows;
    const members = (
      await sql<{
        system_id: string;
        cluster_id: string;
        joined_order: number;
      }>`select system_id,cluster_id,joined_order
      from geography.group_members where universe_id=${u}::uuid and privacy_epoch=${e} order by joined_order`.execute(
        tx,
      )
    ).rows;
    return {
      groups: groups.map((row) => ({
        id: row.id,
        key: row.group_key,
        level: row.level,
        ...(row.supercluster_id === null ? {} : { superclusterId: row.supercluster_id }),
        formedOrder: row.formed_order,
        name: row.name,
        nameSource: row.name_source,
      })),
      members: members.map((row) => ({
        systemObjectId: row.system_id,
        clusterId: row.cluster_id,
        joinedOrder: row.joined_order,
      })),
    };
  },
  async planetNames(scope, systemKeys) {
    if (!systemKeys.length) return new Map();
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        parent_key: string;
        label: string;
      }>`select payload->>'parentKey' as parent_key,payload->>'label' as label
      from geography.objects where universe_id=${u}::uuid and privacy_epoch=${e} and payload->>'kind'='planet'
        and payload->>'truthStatus'='factual' and payload->>'parentKey'=any(${[...systemKeys]}::text[])
      order by parent_key,label limit 1001`.execute(tx)
    ).rows;
    const names = new Map<string, string[]>();
    for (const row of rows) names.set(row.parent_key, [...(names.get(row.parent_key) ?? []), row.label]);
    return names;
  },
  async saveGroups(scope, writes) {
    const { tx, u, e } = owner(scope);
    // Superclusters come first in `formed`, so a cluster's supercluster exists when the cluster is inserted.
    for (const group of writes.formed)
      await sql`insert into geography.place_groups(universe_id,privacy_epoch,id,group_key,level,supercluster_id,formed_order,name,name_source)
        values(${u}::uuid,${e},${group.id}::uuid,${group.key},${group.level},${group.superclusterId ?? null}::uuid,${group.formedOrder},${group.name},${group.nameSource})`.execute(
        tx,
      );
    for (const group of writes.renamed)
      await sql`update geography.place_groups set name=${group.name},name_source=${group.nameSource}
        where universe_id=${u}::uuid and privacy_epoch=${e} and id=${group.id}::uuid`.execute(tx);
    for (const member of writes.members)
      await sql`insert into geography.group_members(universe_id,privacy_epoch,system_id,cluster_id,joined_order)
        values(${u}::uuid,${e},${member.systemObjectId}::uuid,${member.clusterId}::uuid,${member.joinedOrder})`.execute(
        tx,
      );
  },
  async systemPlanets(scope) {
    const { tx, u, e } = owner(scope);
    // Every stored planet of the universe is counted, retired topics included: places are never removed. The join reads payloads, as
    // `planetNames` does; a universe holds at most 1000 places.
    const rows = (
      await sql<{ id: string; system_id: string; planets: number }>`select s.id,s.payload->>'conceptId' as system_id,
        count(p.id)::int as planets
      from geography.objects s
      left join geography.objects p on p.universe_id=s.universe_id and p.privacy_epoch=s.privacy_epoch
        and p.payload->>'kind'='planet' and p.payload->>'truthStatus'='factual' and p.payload->>'parentKey'=s.semantic_key
      where s.universe_id=${u}::uuid and s.privacy_epoch=${e} and s.semantic_key like 'system:%:factual'
      group by s.id,s.semantic_key,s.payload->>'conceptId'
      order by s.semantic_key limit 1001`.execute(tx)
    ).rows;
    return rows.map((row) => ({ objectId: row.id, systemId: row.system_id, planets: row.planets }));
  },
  async galaxies(scope) {
    const { tx, u, e } = owner(scope);
    const rows = (
      await sql<{
        system_id: string;
        formed_at: Date;
        revision: number;
        rule_version: string;
        planets_required: number;
        planets_at_formation: number;
      }>`select system_id,formed_at,revision,rule_version,planets_required,planets_at_formation from geography.galaxies
      where universe_id=${u}::uuid and privacy_epoch=${e} order by formed_at,system_id`.execute(tx)
    ).rows;
    return rows.map((row) => ({
      systemObjectId: row.system_id,
      formedAt: row.formed_at.toISOString(),
      revision: row.revision,
      ruleVersion: row.rule_version,
      planetsRequired: row.planets_required,
      planetsAtFormation: row.planets_at_formation,
    }));
  },
  async saveGalaxies(scope, galaxies) {
    const { tx, u, e } = owner(scope);
    for (const galaxy of galaxies)
      await sql`insert into geography.galaxies(universe_id,privacy_epoch,system_id,formed_at,revision,rule_version,planets_required,planets_at_formation)
        values(${u}::uuid,${e},${galaxy.systemObjectId}::uuid,${galaxy.formedAt}::timestamptz,${galaxy.revision},${galaxy.ruleVersion},${galaxy.planetsRequired},${galaxy.planetsAtFormation})`.execute(
        tx,
      );
  },
  async saveObject(scope, o, refs) {
    const { tx, u, e } = owner(scope);
    await sql`insert into geography.objects(universe_id,privacy_epoch,id,semantic_key,payload,support_refs) values(${u}::uuid,${e},${o.id}::uuid,${o.key},${JSON.stringify(o)}::jsonb,${JSON.stringify(refs)}::jsonb)
 on conflict(universe_id,id) do update set payload=excluded.payload,support_refs=excluded.support_refs`.execute(tx);
  },
  async saveRoute(scope, r, refs) {
    const { tx, u, e } = owner(scope);
    const key = [r.fromKey, r.toKey].sort().join('|');
    await sql`insert into geography.relations(universe_id,privacy_epoch,id,semantic_key,kind,payload,support_refs) values(${u}::uuid,${e},${r.id}::uuid,${key},'route',${JSON.stringify(r)}::jsonb,${JSON.stringify(refs)}::jsonb)
 on conflict(universe_id,id) do update set payload=excluded.payload,support_refs=excluded.support_refs`.execute(tx);
  },
  async writeDelta(scope, runId, hash, d) {
    const { tx, u, e } = owner(scope);
    await sql`insert into geography.deltas(universe_id,privacy_epoch,revision,transition_id,run_id,policy_version,input_sha256,payload) values(${u}::uuid,${e},${d.geography.revision},${d.transitionId}::uuid,${runId ?? null}::uuid,'geography-passive.v1',${hash},${JSON.stringify(d)}::jsonb)`.execute(
      tx,
    );
  },
};
