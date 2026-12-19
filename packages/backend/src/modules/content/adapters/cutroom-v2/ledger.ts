import { randomUUID } from 'node:crypto';
import { sql, type Kysely, type RawBuilder } from 'kysely';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import { CutroomV2ResultSchema } from '../../domain/cutroom-v2/result.js';
import { UNREPORTED_REEL_COST_USD } from '../../domain/cutroom-v2/spend.js';
import type {
  AttemptMove,
  AttemptRecord,
  FinishFacts,
  AttemptState,
  CutroomV2Ledger,
  MediaRecord,
  OrderRecord,
} from '../../application/cutroom-v2/ports.js';

interface OrderRow {
  id: string;
  recipe_key: string;
  twin_asset_id: string | null;
  twin_revision: number | null;
  explanation_unit_id: string;
  topic_id: string;
  research: boolean;
  facts_json: { id: string; text: string }[];
  request_text: string;
  fixture: boolean;
}

interface AttemptRow {
  id: string;
  order_id: string;
  take: number;
  origin: 'sent' | 'adopted';
  request_id: string;
  request_utf8: string;
  state: AttemptState;
  dispatched_age_ms: string | null;
  outcome_code: string | null;
  job_id: string | null;
  job_status: 'done' | 'failed' | null;
  finished_at: Date | null;
  result_json: unknown;
  approved: boolean | null;
  cost_usd: string | null;
  media_id: string | null;
  media_key: string | null;
  media_sha256: string | null;
  media_size: number | null;
  media_probe: MediaRecord['probe'] | null;
  asset_id: string | null;
  asset_revision: number | null;
  coverage_code: string | null;
  publish_code: string | null;
  fixture: boolean;
}

const orderOf = (row: OrderRow): OrderRecord => ({
  id: row.id,
  recipeKey: row.recipe_key,
  twin: row.twin_asset_id === null ? null : { assetId: row.twin_asset_id, revision: row.twin_revision! },
  explanationUnitId: row.explanation_unit_id,
  topicId: row.topic_id,
  research: row.research,
  facts: row.facts_json,
  requestText: row.request_text,
  fixture: row.fixture,
});

const attemptOf = (row: AttemptRow): AttemptRecord => ({
  id: row.id,
  orderId: row.order_id,
  take: row.take,
  origin: row.origin,
  requestId: row.request_id,
  requestUtf8: row.request_utf8,
  state: row.state,
  dispatchedAgeMs: row.dispatched_age_ms === null ? null : Number(row.dispatched_age_ms),
  outcomeCode: row.outcome_code,
  jobId: row.job_id,
  jobStatus: row.job_status,
  // Stored by this adapter from a parsed result; one that no longer parses stops the command.
  result: row.result_json === null ? null : CutroomV2ResultSchema.parse(row.result_json),
  approved: row.approved,
  costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
  media:
    row.media_id === null
      ? null
      : {
          mediaId: row.media_id,
          key: row.media_key!,
          sha256: row.media_sha256!,
          size: row.media_size!,
          probe: row.media_probe!,
        },
  asset: row.asset_id === null ? null : { assetId: row.asset_id, revision: row.asset_revision! },
  coverageCode: row.coverage_code,
  publishCode: row.publish_code,
  fixture: row.fixture,
  finishedAt: row.finished_at,
});

/** An attempt with its media object, as every read returns it. */
const attemptSelect = sql`select a.*, extract(epoch from clock_timestamp() - a.dispatched_at) * 1000 as dispatched_age_ms,
    m.logical_key as media_key, m.size_bytes as media_size, m.probe as media_probe
  from content.cutroom_v2_attempts a left join content.media_objects m on m.id = a.media_id`;

/** The `where` and `set` of one move: each starts from the state it names and from no other. */
function updateOf(move: AttemptMove): { readonly set: RawBuilder<unknown>; readonly when: RawBuilder<unknown> } {
  switch (move.kind) {
    case 'dispatching':
      return { set: sql`state = 'dispatched', dispatched_at = clock_timestamp()`, when: sql`state = 'reserved'` };
    case 'accepted':
      return {
        set: sql`state = 'accepted', job_id = ${move.jobId}`,
        when: sql`state in ('dispatched', 'unknown') and origin = 'sent'`,
      };
    case 'refused':
      return { set: sql`state = 'refused', outcome_code = ${move.code}`, when: sql`state = 'dispatched'` };
    case 'unknown':
      return { set: sql`state = 'unknown', outcome_code = ${move.code}`, when: sql`state = 'dispatched'` };
    case 'written_off':
      return {
        set: sql`state = 'written_off', operator_note = ${move.reason.slice(0, 300)}`,
        when: sql`state = 'unknown'`,
      };
  }
}

/**
 * The world's record of orders and attempts for Reels from cutroom-v2 (`content.cutroom_v2_orders`, `content.cutroom_v2_attempts`).
 * Every method is one short statement or transaction; nothing here waits on cutroom-v2, a file or ffprobe. The tables' own triggers
 * refuse a move that goes backwards, so this adapter cannot weaken them.
 */
export function postgresCutroomV2Ledger(db: Kysely<Database>, newId: () => string = randomUUID): CutroomV2Ledger {
  const readAttempt = async (id: string) => {
    const { rows } = await sql<AttemptRow>`${attemptSelect} where a.id = ${id}::uuid`.execute(db);
    return rows[0] === undefined ? undefined : attemptOf(rows[0]);
  };
  const insertAttempt = async (
    attempt: { orderId: string; requestId: string; requestUtf8: string; take?: number | undefined },
    kind: { origin: 'sent' } | { origin: 'adopted'; jobId: string },
  ) => {
    const id = newId();
    const adopted = kind.origin === 'adopted';
    const jobId = kind.origin === 'adopted' ? kind.jobId : null;
    const { rows } = await sql<{ id: string }>`insert into content.cutroom_v2_attempts
        (id, order_id, take, origin, request_id, request_utf8, request_sha256, state, job_id, fixture)
      select ${id}::uuid, ${attempt.orderId}::uuid, coalesce(${attempt.take ?? null}::int, coalesce(max(take), 0) + 1), ${kind.origin}, ${attempt.requestId},
        ${attempt.requestUtf8}, encode(sha256(convert_to(${attempt.requestUtf8}, 'UTF8')), 'hex'),
        ${adopted ? 'accepted' : 'reserved'}, ${jobId}, ${adopted}
      from content.cutroom_v2_attempts where order_id = ${attempt.orderId}::uuid
      on conflict do nothing returning id`.execute(db);
    return rows[0] === undefined ? undefined : readAttempt(rows[0].id);
  };
  async function finishAttempt(attemptId: string, facts: FinishFacts): Promise<AttemptRecord | undefined> {
    const { result } = facts;
    let rows: readonly { id: string }[];
    try {
      ({ rows } = await sql<{ id: string }>`update content.cutroom_v2_attempts set
        job_status = ${facts.status}, finished_at = clock_timestamp(),
        outcome_code = coalesce(${facts.code ?? null}, outcome_code),
        result_json = ${result === undefined ? null : JSON.stringify(result.value)}::jsonb,
        result_sha256 = ${result?.sha256 ?? null},
        approved = ${result?.value.approved ?? null},
        selected_cut = ${result?.value.selected_cut ?? null},
        cost_usd = ${result === undefined ? null : Math.round(result.value.cost_usd * 10_000) / 10_000},
        film_s = ${result === undefined ? null : Math.round(result.value.film_s * 1000) / 1000}
      where id = ${attemptId}::uuid and state = 'accepted' and job_status is null returning id`.execute(db));
    } catch (error) {
      // jsonb text can be longer than the body that came (numbers are written out in full): the table's limit then refuses the
      // row. That is a result too large to keep, not a failure to retry for ever.
      if (result !== undefined && (error as { code?: string }).code === '23514')
        return finishAttempt(attemptId, { status: facts.status, code: 'result_too_large' });
      throw error;
    }
    return rows[0] === undefined ? undefined : readAttempt(attemptId);
  }
  async function advanceAttempt(attemptId: string, move: AttemptMove): Promise<AttemptRecord | undefined> {
    const { set, when } = updateOf(move);
    const { rows } = await sql<{ id: string }>`update content.cutroom_v2_attempts set ${set}
      where id = ${attemptId}::uuid and ${when} returning id`.execute(db);
    return rows[0] === undefined ? undefined : readAttempt(attemptId);
  }
  return {
    async ensureOrder(order) {
      const orderId = newId();
      // A research Reel's unit is its own and is named for its order (D-465); the table checks it.
      const unit = order.research ? `cutroom-v2-research-${orderId}` : order.explanationUnitId;
      await sql`insert into content.cutroom_v2_orders
          (id, recipe_key, twin_asset_id, twin_revision, explanation_unit_id, topic_id, research, facts_json, request_text, fixture)
        values (${orderId}::uuid, ${order.recipeKey}, ${order.twin?.assetId ?? null}::uuid, ${order.twin?.revision ?? null},
          ${unit}, ${order.topicId}, ${order.research}, ${JSON.stringify(order.facts)}::jsonb,
          ${order.requestText}, ${order.fixture})
        on conflict (twin_asset_id, twin_revision, research) do nothing`.execute(db);
      const { rows } = await sql<OrderRow>`select * from content.cutroom_v2_orders
        where twin_asset_id is not distinct from ${order.twin?.assetId ?? null}::uuid
          and twin_revision is not distinct from ${order.twin?.revision ?? null}::int and research = ${order.research}
          and (twin_asset_id is not null or recipe_key = ${order.recipeKey} and explanation_unit_id = ${unit})
        order by created_at desc limit 1`.execute(db);
      return orderOf(rows[0]!);
    },

    async readOrder(orderId) {
      const { rows } = await sql<OrderRow>`select * from content.cutroom_v2_orders where id = ${orderId}::uuid`.execute(
        db,
      );
      return rows[0] === undefined ? undefined : orderOf(rows[0]);
    },

    reserve: (attempt) => insertAttempt(attempt, { origin: 'sent' }),
    adopt: (attempt) => insertAttempt(attempt, { origin: 'adopted', jobId: attempt.jobId }),

    advance: advanceAttempt,

    async dispatch(attemptId) {
      try {
        return await advanceAttempt(attemptId, { kind: 'dispatching' });
      } catch (error) {
        // The partial unique index of 0131: another sent attempt is in flight.
        if ((error as { code?: string }).code === '23505') return 'busy';
        throw error;
      }
    },

    finish: finishAttempt,

    async recordMedia(attemptId, media) {
      const { rows } = await sql<{ id: string }>`
        with object as (
          insert into content.media_objects (id, logical_key, backend, sha256, size_bytes, mime, probe)
          values (${newId()}::uuid, ${media.key}, 'local', ${media.sha256}, ${media.size}, 'video/mp4', ${JSON.stringify(media.probe)}::jsonb)
          on conflict (sha256) do nothing returning id
        ), chosen as (
          select id from object union all select id from content.media_objects where sha256 = ${media.sha256} limit 1
        )
        update content.cutroom_v2_attempts set media_id = (select id from chosen), media_sha256 = ${media.sha256},
          imported_at = clock_timestamp()
        where id = ${attemptId}::uuid and media_id is null and result_json is not null returning id`.execute(db);
      return rows[0] === undefined ? undefined : readAttempt(attemptId);
    },

    async recordPublishCode(attemptId, code) {
      await sql`update content.cutroom_v2_attempts set publish_code = ${code}
        where id = ${attemptId}::uuid and published_at is null and publish_code is distinct from ${code}`.execute(db);
    },

    readAttempt,

    async adoptedFor(jobId) {
      const { rows } = await sql<{ id: string }>`select id from content.cutroom_v2_attempts
        where origin = 'adopted' and job_id = ${jobId} order by reserved_at limit 1`.execute(db);
      return rows[0] === undefined ? undefined : readAttempt(rows[0].id);
    },

    async latestOfOrder(orderId) {
      const { rows } = await sql<{ id: string }>`select id from content.cutroom_v2_attempts
        where order_id = ${orderId}::uuid order by take desc limit 1`.execute(db);
      return rows[0] === undefined ? undefined : readAttempt(rows[0].id);
    },

    async inFlight(except) {
      const { rows } = await sql<{ id: string }>`select id from content.cutroom_v2_attempts
        where origin = 'sent' and (state in ('dispatched', 'unknown') or (state = 'accepted' and job_status is null))
          and id is distinct from ${except ?? null}::uuid
        order by reserved_at limit 1`.execute(db);
      return rows[0] === undefined ? undefined : readAttempt(rows[0].id);
    },

    async latestOfRecipe(recipeKey) {
      const { rows } = await sql<{ id: string }>`select a.id from content.cutroom_v2_attempts a
        join content.cutroom_v2_orders o on o.id = a.order_id
        where o.recipe_key = ${recipeKey} order by a.reserved_at desc, a.take desc limit 1`.execute(db);
      return rows[0] === undefined ? undefined : readAttempt(rows[0].id);
    },

    async attemptsSentOn(day) {
      const { rows } = await sql<{ n: string }>`select count(*) as n from content.cutroom_v2_attempts
        where origin = 'sent' and (reserved_at at time zone 'UTC')::date = ${day}::date`.execute(db);
      return Number(rows[0]?.n ?? 0);
    },

    async totalCostUsd() {
      // An attempt whose engine ran and that has no cost (a failed job) counts at the estimate, or a failing engine would never reach a cap.
      const { rows } = await sql<{ total: string }>`select coalesce(sum(coalesce(cost_usd,
          case when job_status is not null then ${UNREPORTED_REEL_COST_USD}::numeric else 0 end)), 0) as total
        from content.cutroom_v2_attempts`.execute(db);
      return Number(rows[0]?.total ?? 0);
    },

    async lastRan(count) {
      // Requests the world sent (never an adopted test cut) that ran the engine or that the engine turned away: both are paid or used a take.
      const { rows } = await sql<{
        finished_at: Date;
        published: boolean;
      }>`select coalesce(a.finished_at, a.reserved_at) as finished_at, a.asset_id is not null as published
        from content.cutroom_v2_attempts a join content.cutroom_v2_orders o on o.id = a.order_id
        where a.origin = 'sent' and not o.fixture and (a.job_status is not null or a.state = 'refused')
        order by coalesce(a.finished_at, a.reserved_at) desc, a.reserved_at desc limit ${count}::int`.execute(db);
      return rows.map((row) => ({ finishedAt: row.finished_at, published: row.published }));
    },

    async list() {
      const orders = await sql<OrderRow>`select * from content.cutroom_v2_orders order by created_at`.execute(db);
      const attempts = await sql<AttemptRow>`${attemptSelect} order by a.order_id, a.take`.execute(db);
      return orders.rows.map((row) => ({
        order: orderOf(row),
        attempts: attempts.rows.filter((attempt) => attempt.order_id === row.id).map(attemptOf),
      }));
    },
  };
}
