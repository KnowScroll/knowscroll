import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import { uuidv7 } from '../../../infrastructure/ids/index.js';
import { notifyRoomChanged } from '../../../infrastructure/notices/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { sharedTransactionOf, withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import type { ReelRequestState } from '../domain/reels.js';
import type { LiveReel, NewReelCard, ReelFeedStore, ReelRequestView, Settled } from '../application/reel-ports.js';
import type { ReelStore, RoomLock } from '../application/ports.js';

const trxOf = (lock: RoomLock): Transaction<Database> => sharedTransactionOf(lock.shared);

/** The `state` column is closed by a CHECK constraint; a value outside it fails loudly. */
function stateOf(value: string): ReelRequestState {
  if (value === 'queued' || value === 'making' || value === 'ready' || value === 'failed' || value === 'refused')
    return value;
  throw new Error('ROOMS_COLUMN_OUT_OF_RANGE: reel_requests.state');
}

/** The other recipes live in the world that were asked for before this one: the one being made counts. */
async function aheadOf(trx: Transaction<Database>, recipeKey: string): Promise<number> {
  const { rows } = await sql<{ n: string }>`
    with live as (
      select recipe_key, min(created_at) as first_at from rooms.reel_requests
      where state in ('queued', 'making') group by recipe_key
    )
    select count(*)::text as n from live, (select first_at, recipe_key from live where recipe_key = ${recipeKey}) mine
    where (live.first_at, live.recipe_key) < (mine.first_at, mine.recipe_key)`.execute(trx);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Appends a card the Reel queue posts: the discussion's next sequence and change number, taken atomically from its row as every message's
 * are, and a message of the author kind `system` that holds the Reel (or, for a failure, the Scroll) and who asked. Returns the message ID.
 * The caller holds the room.
 */
async function appendCard(
  trx: Transaction<Database>,
  discussionId: string,
  card: NewReelCard,
  now: Date,
): Promise<string | undefined> {
  const counters = await trx
    .updateTable('rooms.discussions')
    .set({
      last_sequence: sql`last_sequence + 1`,
      last_change_sequence: sql`last_change_sequence + 1`,
      last_activity_at: sql`greatest(last_activity_at, ${now})`,
    })
    .where('discussion_id', '=', discussionId)
    .returning(['last_sequence', 'last_change_sequence'])
    .executeTakeFirst();
  if (counters === undefined) return undefined;
  const messageId = uuidv7();
  const asset = card.kind === 'ready' ? card.reel : card.scroll;
  const kind = card.kind === 'failed' && card.engineRan ? 'failed_after_run' : card.kind;
  await trx
    .insertInto('rooms.messages')
    .values({
      discussion_id: discussionId,
      sequence: counters.last_sequence,
      change_sequence: counters.last_change_sequence,
      message_id: messageId,
      recorded_at: now,
      author_kind: 'system',
      reel_card: kind,
      reel_asked_by: card.askedBy,
      asset_id: asset.assetId,
      asset_revision: asset.assetRevision,
    })
    .execute();
  return messageId;
}

/**
 * The Reel queue as a member's own use cases read and write it, inside the personal scope and the room's lock (migration 0152). Every method is
 * one statement. The world's one advisory lock (`holdQueue`) is what makes the count of a day and the join of a recipe exact.
 */
export const reelStore: ReelStore = {
  async holdQueue(lock) {
    await sql`select pg_advisory_xact_lock(hashtextextended('rooms.reel-queue', 0))`.execute(trxOf(lock));
  },

  async liveOfRecipe(lock, recipeKey) {
    const { rows } = await sql<{ state: string; attempt_id: string | null; in_room: boolean }>`
      select state, attempt_id, coalesce(room_id = ${lock.roomId}::uuid, false) as in_room from rooms.reel_requests
      where recipe_key = ${recipeKey} and state in ('queued', 'making') order by created_at, request_id`.execute(
      trxOf(lock),
    );
    const first = rows[0];
    if (first === undefined) return undefined;
    return {
      state: first.state === 'making' ? 'making' : 'queued',
      attemptId: first.attempt_id,
      inThisRoom: rows.some((row) => row.in_room),
    };
  },

  async counts(lock, ask) {
    const { rows } = await sql<{ person: string; room: string; world: string }>`
      select count(*) filter (where account_id = ${ask.accountId}::uuid)::text as person,
             count(*) filter (where room_id = ${lock.roomId}::uuid)::text as room,
             count(*) filter (where not joined)::text as world
      from rooms.reel_requests
      where day = ${ask.day}::date
        and (state in ('queued', 'making', 'ready') or (state = 'failed' and engine_ran))`.execute(trxOf(lock));
    const row = rows[0];
    return { person: Number(row?.person ?? 0), room: Number(row?.room ?? 0), world: Number(row?.world ?? 0) };
  },

  async failedAfterRun(lock, recipeKeys, day) {
    if (recipeKeys.length === 0) return new Set();
    const { rows } = await sql<{ recipe_key: string }>`select distinct recipe_key from rooms.reel_requests
      where recipe_key = any(${[...recipeKeys]}::text[]) and state = 'failed' and engine_ran
        and (updated_at at time zone 'UTC')::date = ${day}::date`.execute(trxOf(lock));
    return new Set(rows.map((row) => row.recipe_key));
  },

  async insert(lock, request) {
    await trxOf(lock)
      .insertInto('rooms.reel_requests')
      .values({
        request_id: request.requestId,
        room_id: request.roomId,
        discussion_id: request.discussionId,
        message_id: request.messageId,
        account_id: request.accountId,
        scroll_asset_id: request.scroll.assetId,
        scroll_revision: request.scroll.assetRevision,
        recipe_key: request.recipeKey,
        state: request.state,
        joined: request.joined,
        attempt_id: request.attemptId,
        day: request.day,
        created_at: request.now,
        updated_at: request.now,
      })
      .execute();
  },

  ahead: (lock, recipeKey) => aheadOf(trxOf(lock), recipeKey),

  async viewOf(lock, messageIds) {
    const out = new Map<string, ReelRequestView>();
    if (messageIds.length === 0) return out;
    const trx = trxOf(lock);
    const rows = await trx
      .selectFrom('rooms.reel_requests')
      .select(['message_id', 'state', 'recipe_key', 'reel_asset_id', 'reel_asset_revision'])
      .distinctOn('message_id')
      .where('room_id', '=', lock.roomId)
      .where('message_id', 'in', messageIds)
      .orderBy('message_id')
      .orderBy('created_at', 'desc')
      .orderBy('request_id', 'desc')
      .execute();
    const ahead = new Map<string, number>();
    const beingMade = new Map<string, boolean>();
    for (const row of rows) {
      if (row.message_id === null) continue;
      let state = stateOf(row.state);
      if (state === 'queued') {
        // A request that joined a recipe after the engine took it is queued only until the feed moves it: it is as far on as the recipe.
        if (!beingMade.has(row.recipe_key)) {
          const made =
            await sql`select 1 from rooms.reel_requests where recipe_key = ${row.recipe_key} and state = 'making'
            limit 1`.execute(trx);
          beingMade.set(row.recipe_key, made.rows.length > 0);
        }
        if (beingMade.get(row.recipe_key) === true) state = 'making';
        else if (!ahead.has(row.recipe_key)) ahead.set(row.recipe_key, await aheadOf(trx, row.recipe_key));
      }
      out.set(row.message_id, {
        state,
        reel:
          row.reel_asset_id === null || row.reel_asset_revision === null
            ? null
            : { assetId: row.reel_asset_id, assetRevision: row.reel_asset_revision },
        ahead: ahead.get(row.recipe_key) ?? 0,
      });
    }
    return out;
  },

  async hasCard(lock, discussionId, assetId) {
    const { rows } = await sql`select 1 from rooms.messages
      where discussion_id = ${discussionId}::uuid and author_kind = 'system' and reel_card = 'ready'
        and asset_id = ${assetId}::uuid limit 1`.execute(trxOf(lock));
    return rows.length > 0;
  },

  async postCard(lock, discussionId, card, now) {
    const messageId = await appendCard(trxOf(lock), discussionId, card, now);
    if (messageId === undefined) throw new Error('ROOMS_DISCUSSION_MISSING');
    return messageId;
  },
};

interface RequestToSettle {
  readonly request_id: string;
  readonly room_id: string | null;
  readonly discussion_id: string | null;
  readonly account_id: string | null;
  readonly scroll_asset_id: string;
  readonly scroll_revision: number;
}

/**
 * The Reel queue as the worker's feed reads and writes it. Each method is one transaction of its own and none calls the engine. A change
 * moves only the rows that are still in the state it starts from, and a request's card is posted in the transaction that settles it, so a
 * repeated turn settles and posts nothing twice.
 *
 * Lock order is the room first, then its discussion, as a member's command takes them (the rooms README, "Lock order"): the rooms the
 * settled requests belong to are locked shared, in ID order, before any request row is changed, and the rooms of the rows the change
 * returns that were not among them (a request that joined after the first look was committed by its asker's transaction, which has let go
 * of its room) are locked before any card is written. A room that is deleted, or whose discussion is gone, gets no card, and neither does a
 * request with no room (its room was purged while its attempt was open); each is settled all the same.
 */
export const reelFeedStore = (db: Kysely<Database>): ReelFeedStore => {
  /** Settles the live requests of a recipe to `change` and posts a card for each, in one transaction. */
  async function settle(
    purpose: string,
    recipeKey: string,
    from: readonly ReelRequestState[],
    change: RawBuilder<RequestToSettle>,
    card: (row: RequestToSettle) => NewReelCard,
    now: Date,
  ): Promise<Settled> {
    return withTransaction(db, purpose, async (trx) => {
      await sql`select set_config('statement_timeout', '15000ms', true), set_config('lock_timeout', '3000ms', true)`.execute(
        trx,
      );
      // Each room, once: whether it is there to be written to (not deleted) now that it is held.
      const held = new Map<string, boolean>();
      const hold = async (roomIds: readonly string[]) => {
        for (const roomId of [...new Set(roomIds)].filter((id) => !held.has(id)).sort()) {
          const locked = await sql`select 1 from rooms.rooms where room_id = ${roomId}::uuid and status <> 'deleted'
            for share`.execute(trx);
          held.set(roomId, locked.rows.length > 0);
        }
      };
      const asking = await sql<{ room_id: string }>`select distinct room_id from rooms.reel_requests
        where recipe_key = ${recipeKey} and state = any(${[...from]}::text[]) and room_id is not null
        order by room_id`.execute(trx);
      await hold(asking.rows.map((row) => row.room_id));
      const { rows } = await change.execute(trx);
      await hold(rows.flatMap((row) => (row.room_id === null ? [] : [row.room_id])));
      let cards = 0;
      const announced = new Set<string>();
      for (const row of [...rows].sort(
        (a, b) => (a.room_id ?? '').localeCompare(b.room_id ?? '') || a.request_id.localeCompare(b.request_id),
      )) {
        if (row.room_id === null || row.discussion_id === null || held.get(row.room_id) !== true) continue;
        const posted = await appendCard(trx, row.discussion_id, card(row), now);
        if (posted === undefined) continue;
        cards += 1;
        announced.add(row.room_id);
      }
      for (const roomId of announced)
        await notifyRoomChanged(trx, { roomId, revision: now.getTime(), eventId: uuidv7() });
      return { requests: rows.length, cards };
    });
  }

  return {
    async live() {
      const { rows } = await sql<{
        recipe_key: string;
        state: string;
        attempt_id: string | null;
        first_created: Date | string;
        last_updated: Date | string;
      }>`
        select recipe_key,
          case when bool_or(state = 'making') then 'making' else 'queued' end as state,
          (array_agg(attempt_id order by created_at) filter (where attempt_id is not null))[1] as attempt_id,
          min(created_at) as first_created,
          min(updated_at) filter (where state = 'making') as last_updated
        from rooms.reel_requests where state in ('queued', 'making')
        group by recipe_key order by min(created_at), recipe_key`.execute(db);
      return rows.map((row): LiveReel => ({
        recipeKey: row.recipe_key,
        state: row.state === 'making' ? 'making' : 'queued',
        attemptId: row.attempt_id,
        since: new Date(row.state === 'making' ? row.last_updated : row.first_created),
      }));
    },

    async markMaking(recipeKey, attemptId, now) {
      return withTransaction(db, 'rooms.reel-feed', async (trx) => {
        const moved = await sql`update rooms.reel_requests set state = 'making', attempt_id = ${attemptId}::uuid,
            updated_at = greatest(${now}, created_at)
          where recipe_key = ${recipeKey} and state = 'queued'`.execute(trx);
        return Number(moved.numAffectedRows ?? 0);
      });
    },

    settleReady: (recipeKey, reel, now) =>
      settle(
        'rooms.reel-feed',
        recipeKey,
        ['queued', 'making'],
        sql<RequestToSettle>`update rooms.reel_requests set state = 'ready', reel_asset_id = ${reel.assetId}::uuid,
              reel_asset_revision = ${reel.assetRevision}, updated_at = greatest(${now}, created_at)
            where recipe_key = ${recipeKey} and state in ('queued', 'making')
            returning request_id, room_id, discussion_id, account_id, scroll_asset_id, scroll_revision`,
        (row) => ({ kind: 'ready', reel, askedBy: row.account_id }),
        now,
      ),

    settleFailed: (recipeKey, state, code, engineRan, now) =>
      settle(
        'rooms.reel-feed',
        recipeKey,
        ['queued', 'making'],
        sql<RequestToSettle>`update rooms.reel_requests set state = ${state}, failure_code = ${code.slice(0, 40)},
              engine_ran = ${state === 'failed' && engineRan}, updated_at = greatest(${now}, created_at)
            where recipe_key = ${recipeKey} and state in ('queued', 'making')
            returning request_id, room_id, discussion_id, account_id, scroll_asset_id, scroll_revision`,
        (row) => ({
          kind: 'failed',
          scroll: { assetId: row.scroll_asset_id, assetRevision: row.scroll_revision },
          askedBy: row.account_id,
          engineRan,
        }),
        now,
      ),
  };
};
