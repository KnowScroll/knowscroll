import { sql } from 'kysely';
import { sharedTransactionOf, transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { AnswerSupportRecordSchema, type AnswerSupportRecord } from '../domain/residents/answer-support.js';
import { QUEUED_ASK_LAPSES_MS } from '../domain/residents/contribution.js';
import { STARTER_COOLDOWN_MS, type CapCounts } from '../domain/residents/router.js';
import { z } from 'zod';
import type { AiStore, AiTurnRow, DroppedReason, ScenePlan, SceneRow } from '../application/ports.js';
import type { SceneTrigger } from '../domain/residents/triggers.js';
import { allowanceCounts, reservedLinesSince } from './allowance-counts.js';
import { askKindOf, contributionKindOf, residentIdOf, turnStateOf, turnTriggerOf } from './columns.js';

interface TurnColumns {
  turn_id: string;
  room_id: string;
  /** Null for a find that was not posted and for a memory refresh: neither is a turn of a discussion (migration 0091). */
  discussion_id: string | null;
  resident_id: string | null;
  requested_by_account_id: string | null;
  state: string;
  created_at: Date | string;
  trigger: string;
  ask_kind: string | null;
  cause_message_id: string | null;
  attempt_id: string | null;
  held_kind: string | null;
  held_text: string | null;
  answer_support: unknown;
}

/** The columns of a turn as `turnOf` reads them. */
const TURN_COLUMNS = [
  'turn_id',
  'room_id',
  'discussion_id',
  'resident_id',
  'requested_by_account_id',
  'state',
  'created_at',
  'trigger',
  'ask_kind',
  'cause_message_id',
  'attempt_id',
  'held_kind',
  'held_text',
  'answer_support',
] as const;

/** How a stored answer came out, read back through its schema; none for a row that has none or one that is not a record. */
function supportOf(value: unknown): AnswerSupportRecord | undefined {
  const parsed = AnswerSupportRecordSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** The `support` property of a held answer, present only when the row has a record. */
const supportField = (value: unknown): { readonly support?: AnswerSupportRecord } => {
  const support = supportOf(value);
  return support === undefined ? {} : { support };
};

/** What is written for a record: the JSON value of the column, or null. */
const supportValue = (support: AnswerSupportRecord | undefined) =>
  support === undefined ? null : JSON.stringify(support);

const PlannedLineSchema = z.strictObject({
  speaker: z.string().max(8),
  text: z.string().max(1200),
  cites: z.array(z.string().max(16)).max(8),
});

/** The plan of a scene as it is stored: the lines that passed, the attempt that planned them and how they came out of the check. */
const ScenePlanSchema: z.ZodType<ScenePlan> = z.strictObject({
  lines: z.array(PlannedLineSchema).min(1).max(4),
  attemptId: z.string().max(64),
  support: AnswerSupportRecordSchema.optional(),
});

const DROPPED: readonly DroppedReason[] = ['nobody_here_at_post', 'human_spoke', 'typing_hold'];
const droppedOf = (value: string | null): DroppedReason | undefined => DROPPED.find((reason) => reason === value);

const sceneTriggerOf = (value: string): SceneTrigger => {
  if (value === 'scene' || value === 'room_opened') return value;
  throw new Error('ROOMS_COLUMN_OUT_OF_RANGE: trigger');
};

/** The discussion of a turn an ask or the router made: every such turn has one. Finds and refreshes are never read here. */
function discussionOf(row: TurnColumns): string {
  if (row.discussion_id === null) throw new Error('ROOMS_TURN_WITHOUT_DISCUSSION');
  return row.discussion_id;
}

const turnOf = (row: TurnColumns): AiTurnRow => ({
  turnId: row.turn_id,
  roomId: row.room_id,
  discussionId: discussionOf(row),
  residentId: residentIdOf(row.resident_id),
  requestedByAccountId: row.requested_by_account_id,
  state: turnStateOf(row.state),
  createdAt: new Date(row.created_at),
  trigger: turnTriggerOf(row.trigger),
  askKind: row.ask_kind === null ? null : askKindOf(row.ask_kind),
  causeMessageId: row.cause_message_id,
  held:
    row.held_kind === null || row.held_text === null || row.attempt_id === null
      ? null
      : {
          kind: contributionKindOf(row.held_kind),
          text: row.held_text,
          attemptId: row.attempt_id,
          ...supportField(row.answer_support),
        },
});

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** A room whose newest unprompted turn is older than this has no ratio to keep: the first turn after a long quiet is allowed. */
const RATIO_LOOKBACK_MS = 7 * DAY_MS;

/**
 * Postgres AI turns (migrations 0062 and 0071): the rate-bound ledger and the provenance of every AI message, asked
 * or unprompted. Every count here is read under the room lock, so a cap is exact.
 */
export const aiStore: AiStore = {
  async countAsks(lock, query) {
    // An ask is refunded only if it never reached the provider: a failed ask that was dispatched still counts.
    const earliest = query.dayStart < query.hourStart ? query.dayStart : query.hourStart;
    const row = await sql<{ room: string; person: string; person_requests: string }>`
      select count(*) filter (where room_id = ${lock.roomId}::uuid and created_at >= ${query.dayStart}
          and (state <> 'failed' or dispatched)) as room,
        count(*) filter (where requested_by_account_id = ${query.accountId}::uuid and created_at >= ${query.hourStart}
          and (state <> 'failed' or dispatched)) as person,
        count(*) filter (where requested_by_account_id = ${query.accountId}::uuid
          and created_at >= ${query.hourStart}) as person_requests
      from rooms.ai_turns
      where trigger = 'asked' and created_at >= ${earliest}
        and (room_id = ${lock.roomId}::uuid or requested_by_account_id = ${query.accountId}::uuid)`.execute(
      sharedTransactionOf(lock.shared),
    );
    return {
      room: Number(row.rows[0]?.room ?? 0),
      person: Number(row.rows[0]?.person ?? 0),
      personRequests: Number(row.rows[0]?.person_requests ?? 0),
    };
  },

  async openAsks(lock, discussionId, now) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.ai_turns')
      .select('resident_id')
      .where('discussion_id', '=', discussionId)
      .where('trigger', '=', 'asked')
      .where('state', '=', 'queued')
      .where('created_at', '>', new Date(now.getTime() - QUEUED_ASK_LAPSES_MS))
      .execute();
    return rows.map((row) => residentIdOf(row.resident_id));
  },

  async lastUnansweredAsk(lock, discussionId, accountId, since) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.ai_turns')
      .select(['resident_id', 'state'])
      .where('discussion_id', '=', discussionId)
      .where('requested_by_account_id', '=', accountId)
      .where('state', 'in', ['declined', 'failed'])
      .where('settled_at', '>=', since)
      .orderBy('settled_at', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return { residentId: residentIdOf(row.resident_id), state: row.state === 'declined' ? 'declined' : 'failed' };
  },

  async insertAsk(lock, ask) {
    await sharedTransactionOf(lock.shared)
      .insertInto('rooms.ai_turns')
      .values({
        turn_id: ask.turnId,
        room_id: lock.roomId,
        discussion_id: ask.discussionId,
        resident_id: ask.residentId,
        requested_by_account_id: ask.requestedByAccountId,
        command_id: ask.commandId,
        ask_kind: ask.askKind,
        cause_message_id: ask.causeMessageId,
        state: 'queued',
        created_at: ask.createdAt,
      })
      .execute();
  },

  async askedFor(lock, messageIds) {
    if (messageIds.length === 0) return new Map();
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.ai_turns')
      .select(['message_id', 'ask_kind', 'requested_by_account_id', 'cause_message_id'])
      .where('room_id', '=', lock.roomId)
      .where('trigger', '=', 'asked')
      .where('message_id', 'in', [...messageIds])
      .execute();
    return new Map(
      rows.flatMap((row) =>
        row.message_id === null || row.ask_kind === null
          ? []
          : [
              [
                row.message_id,
                {
                  kind: askKindOf(row.ask_kind),
                  byAccountId: row.requested_by_account_id,
                  aboutMessageId: row.cause_message_id,
                },
              ] as const,
            ],
      ),
    );
  },

  async read(lock, turnId) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.ai_turns')
      .select(TURN_COLUMNS)
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('trigger', 'not in', ['feed_find', 'memory_refresh'])
      .executeTakeFirst();
    return row === undefined ? undefined : turnOf(row);
  },

  async settle(lock, turnId, outcome) {
    const base = sharedTransactionOf(lock.shared)
      .updateTable('rooms.ai_turns')
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('state', '=', 'queued');
    if (outcome.state === 'completed') {
      await base
        .set({
          state: 'completed',
          settled_at: outcome.at,
          message_id: outcome.messageId,
          role_version: outcome.provenance.roleVersion,
          prompt_version: outcome.provenance.promptVersion,
          model: outcome.provenance.model,
          attempt_id: outcome.provenance.attemptId ?? null,
          dispatched: true,
          held_kind: null,
          held_text: null,
          answer_support: supportValue(outcome.support),
        })
        .execute();
      return;
    }
    // A turn that reached the provider stays counted whatever a later step believes: `dispatched` is never lowered.
    await base
      .set({
        state: outcome.state,
        settled_at: outcome.at,
        dispatched: sql<boolean>`dispatched or ${outcome.dispatched}`,
        // A scene whose first row ends without a word has no lines left to say: what it held back is given back.
        scene_reserved: 0,
        held_kind: null,
        held_text: null,
        answer_support: supportValue(outcome.support),
      })
      .execute();
  },

  async hold(lock, turnId, held) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.ai_turns')
      .set({
        held_kind: held.kind,
        held_text: held.text,
        attempt_id: held.attemptId,
        dispatched: true,
        answer_support: supportValue(held.support),
      })
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('state', '=', 'queued')
      .execute();
  },

  async forJob(scope, turnId) {
    const row = await transactionOf(scope)
      .selectFrom('rooms.ai_turns as turn')
      .innerJoin('identity.universes as universe', 'universe.account_id', 'turn.requested_by_account_id')
      .select([
        'turn.turn_id',
        'turn.room_id',
        'turn.discussion_id',
        'turn.resident_id',
        'turn.requested_by_account_id',
        'turn.state',
        'turn.created_at',
        'turn.trigger',
        'turn.ask_kind',
        'turn.cause_message_id',
        'turn.attempt_id',
        'turn.held_kind',
        'turn.held_text',
        'turn.answer_support',
      ])
      .where('turn.turn_id', '=', turnId)
      .where('turn.trigger', '=', 'asked')
      .where('universe.id', '=', scope.authority.universeId)
      .executeTakeFirst();
    return row === undefined ? undefined : turnOf(row);
  },

  async decidedFor(lock, causeMessageId, trigger) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.ai_turns')
      .select('turn_id')
      .where('cause_message_id', '=', causeMessageId)
      .where('trigger', '=', trigger)
      .executeTakeFirst();
    return row !== undefined;
  },

  async capCounts(lock, query): Promise<CapCounts> {
    const trx = sharedTransactionOf(lock.shared);
    const hourStart = new Date(query.now.getTime() - HOUR_MS);
    // Count every starter decision: an empty library or an unavailable budget must not invite repeated retries.
    const starters = await trx
      .selectFrom('rooms.ai_turns')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('room_id', '=', lock.roomId)
      .where('trigger', '=', 'conversation_starter')
      .where('created_at', '>', new Date(query.now.getTime() - STARTER_COOLDOWN_MS))
      .executeTakeFirstOrThrow();
    // An unprompted turn counts toward the caps when it was allowed and cost a call: one that failed before it
    // reached the provider is handed back, and a refusal is not a turn. A turn that declined (nothing to add) counts.
    // The ratio looks at the newest reply that was posted or is still being prepared, not at one that declined, and not at a find, a
    // scene line or a welcome: those are not replies to what people wrote, so they never make a person's next question wait.
    const counts = await sql<{
      room_hour: string;
      resident_hour: string;
      person_hour: string;
      last_at: Date | string | null;
    }>`
      select
        count(*) filter (where turn.created_at >= ${hourStart}) as room_hour,
        count(*) filter (where turn.created_at >= ${hourStart} and turn.resident_id = ${query.residentId}) as resident_hour,
        count(*) filter (where turn.created_at >= ${hourStart}
          and turn.resident_id = (select skeptic.resident_id from rooms.room_cast skeptic
            where skeptic.room_id = ${lock.roomId}::uuid and skeptic.role = 'skeptic')
          and cause.author_account_id = ${query.authorAccountId}::uuid) as person_hour,
        max(turn.created_at) filter (where turn.state in ('queued', 'completed')
          and turn.trigger not in ('feed_find', 'memory_refresh', 'scene', 'room_opened')) as last_at
      from rooms.ai_turns turn
      left join rooms.messages cause on cause.message_id = turn.cause_message_id
      where turn.room_id = ${lock.roomId}::uuid and turn.trigger <> 'asked' and turn.state <> 'refused'
        and (turn.state <> 'failed' or turn.dispatched)
        and turn.created_at >= ${new Date(query.now.getTime() - RATIO_LOOKBACK_MS)}`.execute(trx);
    const row = counts.rows[0];
    const lastAt = row?.last_at === undefined || row.last_at === null ? undefined : new Date(row.last_at);
    const humans =
      lastAt === undefined
        ? undefined
        : await sql<{ humans: string }>`
            select count(*) as humans
            from rooms.messages message
            join rooms.discussions discussion on discussion.discussion_id = message.discussion_id
            where discussion.room_id = ${lock.roomId}::uuid and message.author_kind = 'person'
              and message.author_account_id is not null and message.hidden_at is null
              and message.topic_discussion_id is null
              and message.recorded_at > ${lastAt}`.execute(trx);
    return {
      ...(humans === undefined ? {} : { humanSinceLastTurn: Number(humans.rows[0]?.humans ?? 0) }),
      // The lines a running scene has planned and not yet said fill the hour too.
      roomLastHour: Number(row?.room_hour ?? 0) + (await reservedLinesSince(trx, lock.roomId, hourStart)),
      ...(Number(starters.total) > 0 ? { startersLastDay: Number(starters.total) } : {}),
      ...(await allowanceCounts(trx, lock.roomId, query.now)),
      residentLastHour: Number(row?.resident_hour ?? 0),
      personLastHour: Number(row?.person_hour ?? 0),
    };
  },

  async insertDecision(lock, decision) {
    const refused = decision.decision.kind === 'refused';
    await sharedTransactionOf(lock.shared)
      .insertInto('rooms.ai_turns')
      .values({
        turn_id: decision.turnId,
        room_id: lock.roomId,
        discussion_id: decision.discussionId,
        resident_id: decision.residentId,
        trigger: decision.trigger,
        cause_message_id: decision.causeMessageId,
        state: refused ? 'refused' : 'queued',
        decided_by: decision.decision.kind === 'refused' ? decision.decision.cap : 'caps_clear',
        caps: JSON.stringify(decision.counts),
        created_at: decision.now,
        ...(refused ? { settled_at: decision.now } : {}),
      })
      .execute();
  },
  async insertScene(lock, scene) {
    const refused = scene.decision.kind === 'refused';
    const inserted = await sharedTransactionOf(lock.shared)
      .insertInto('rooms.ai_turns')
      .values({
        turn_id: scene.turnId,
        room_id: lock.roomId,
        discussion_id: scene.discussionId,
        resident_id: scene.residentId,
        trigger: scene.trigger,
        scene_id: scene.turnId,
        scene_line: 1,
        scene_reserved: refused ? 0 : scene.reservedLines,
        state: refused ? 'refused' : 'queued',
        decided_by: scene.decision.kind === 'refused' ? scene.decision.cap : 'caps_clear',
        caps: JSON.stringify(scene.counts),
        created_at: scene.now,
        ...(refused ? { settled_at: scene.now } : {}),
      })
      .onConflict((conflict) => conflict.column('turn_id').doNothing())
      .executeTakeFirst();
    return inserted.numInsertedOrUpdatedRows !== undefined && inserted.numInsertedOrUpdatedRows > 0n;
  },

  async readScene(lock, turnId): Promise<SceneRow | undefined> {
    const trx = sharedTransactionOf(lock.shared);
    const row = await trx
      .selectFrom('rooms.ai_turns')
      .select([
        'turn_id',
        'room_id',
        'discussion_id',
        'trigger',
        'state',
        'resident_id',
        'created_at',
        'scene_plan',
        'dropped',
      ])
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('scene_line', '=', 1)
      .executeTakeFirst();
    if (row === undefined || row.discussion_id === null) return undefined;
    const posted = await trx
      .selectFrom('rooms.ai_turns')
      .select((builder) => builder.fn.countAll<string>().as('total'))
      .where('scene_id', '=', turnId)
      .where('state', '=', 'completed')
      .executeTakeFirstOrThrow();
    const plan = ScenePlanSchema.safeParse(row.scene_plan);
    return {
      turnId: row.turn_id,
      roomId: row.room_id,
      discussionId: row.discussion_id,
      trigger: sceneTriggerOf(row.trigger),
      state: turnStateOf(row.state),
      residentId: residentIdOf(row.resident_id),
      createdAt: new Date(row.created_at),
      plan: plan.success ? plan.data : undefined,
      posted: Number(posted.total),
      dropped: droppedOf(row.dropped),
    };
  },

  async keepPlan(lock, turnId, plan) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.ai_turns')
      .set({
        scene_plan: JSON.stringify(plan),
        // The lines the plan kept after its first are the ones still held back; the planner may have kept fewer than were reserved.
        scene_reserved: Math.max(0, Math.min(3, plan.lines.length - 1)),
        attempt_id: plan.attemptId,
        dispatched: true,
        answer_support: supportValue(plan.support),
      })
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('scene_line', '=', 1)
      .where('state', 'in', ['queued', 'completed'])
      .execute();
  },

  async insertLine(lock, line) {
    const trx = sharedTransactionOf(lock.shared);
    // This line now counts as a turn of its own, so the scene holds one line fewer.
    await trx
      .updateTable('rooms.ai_turns')
      .set({ scene_reserved: sql<number>`greatest(scene_reserved - 1, 0)` })
      .where('turn_id', '=', line.sceneId)
      .where('room_id', '=', lock.roomId)
      .where('scene_line', '=', 1)
      .execute();
    await trx
      .insertInto('rooms.ai_turns')
      .values({
        turn_id: line.turnId,
        room_id: lock.roomId,
        discussion_id: line.discussionId,
        resident_id: line.residentId,
        trigger: line.trigger,
        scene_id: line.sceneId,
        scene_line: line.line,
        state: 'completed',
        decided_by: 'caps_clear',
        caps: JSON.stringify(line.counts),
        created_at: line.now,
        settled_at: line.now,
        message_id: line.messageId,
        role_version: line.provenance.roleVersion,
        prompt_version: line.provenance.promptVersion,
        model: line.provenance.model,
        attempt_id: line.provenance.attemptId ?? null,
        dispatched: true,
        answer_support: supportValue(line.support),
      })
      .execute();
  },

  async endScene(lock, turnId, dropped) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.ai_turns')
      .set({ scene_plan: null, scene_reserved: 0, ...(dropped === undefined ? {} : { dropped }) })
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .where('scene_line', '=', 1)
      .execute();
  },

  async lapseScenes(lock, before, at) {
    const trx = sharedTransactionOf(lock.shared);
    await trx
      .updateTable('rooms.ai_turns')
      .set({ state: 'failed', settled_at: at, dispatched: true, scene_plan: null, scene_reserved: 0 })
      .where('room_id', '=', lock.roomId)
      .where('scene_line', '=', 1)
      .where('state', '=', 'queued')
      .where('created_at', '<', before)
      .execute();
    await trx
      .updateTable('rooms.ai_turns')
      .set({ scene_plan: null, scene_reserved: 0 })
      .where('room_id', '=', lock.roomId)
      .where('scene_plan', 'is not', null)
      .where('created_at', '<', before)
      .execute();
  },

  async markDropped(lock, turnId, reason) {
    await sharedTransactionOf(lock.shared)
      .updateTable('rooms.ai_turns')
      .set({ dropped: reason })
      .where('turn_id', '=', turnId)
      .where('room_id', '=', lock.roomId)
      .execute();
  },
};
