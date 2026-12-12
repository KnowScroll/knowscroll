import { sql } from 'kysely';
import { sharedTransactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { ChannelReadFacts } from '../domain/channels.js';
import type { ChannelStore, FeedFacts } from '../application/ports.js';
import { inhabitantOf } from './columns.js';

/**
 * Read marks and what they say about a list row (migration 0141). Every method is one explicit query inside the room's lock; none
 * decides access, and no query reads another member's mark.
 *
 * "Something the reader could be told is new" is the same test everywhere here: a message that is shown (not removed by a moderator,
 * not a deleted account's, which has no words), is not a card that only points at a topic (the topic is its own row), is not the
 * reader's own, is not by an author the reader blocked, and, for a reader whose AI is Off, is not a resident's own speech (`trigger`
 * is set only on that), which their view of the discussion mutes too.
 */
export const channelStore: ChannelStore = {
  async readFacts(lock, viewer, discussionIds) {
    if (discussionIds.length === 0) return new Map();
    const result = await sql<{
      discussion_id: string;
      newest_sequence: string | null;
      newest_at: Date | string | null;
      read_through: string | null;
    }>`
      select discussion.discussion_id, newest.sequence as newest_sequence, newest.recorded_at as newest_at,
        mark.read_through_sequence as read_through
      from rooms.discussions discussion
      left join lateral (
        select message.sequence, message.recorded_at from rooms.messages message
        where message.discussion_id = discussion.discussion_id and message.hidden_at is null
          and (message.body_text is not null or message.asset_id is not null)
          and message.topic_discussion_id is null
          and message.author_account_id is distinct from ${viewer.accountId}::uuid
          and (message.author_account_id is null or message.author_account_id <> all(${[...viewer.blockedAuthors]}::uuid[]))
          and (${viewer.aiOff}::boolean = false or message.trigger is null)
        order by message.sequence desc limit 1
      ) newest on true
      left join rooms.discussion_reads mark
        on mark.discussion_id = discussion.discussion_id and mark.account_id = ${viewer.accountId}::uuid
      where discussion.room_id = ${lock.roomId}::uuid and discussion.discussion_id = any(${[...discussionIds]}::uuid[])`.execute(
      sharedTransactionOf(lock.shared),
    );
    return new Map(
      result.rows.map((row): [string, ChannelReadFacts] => [
        row.discussion_id,
        {
          newest:
            row.newest_sequence === null || row.newest_at === null
              ? undefined
              : { sequence: Number(row.newest_sequence), recordedAt: new Date(row.newest_at) },
          readThrough: row.read_through === null ? undefined : Number(row.read_through),
        },
      ]),
    );
  },

  async feedFacts(lock, viewer): Promise<FeedFacts> {
    const trx = sharedTransactionOf(lock.shared);
    // A post is a `find` discussion whose first message is its note. A reader whose AI is Off is shown no post a resident made.
    const who = viewer.aiOff
      ? sql`note.author_kind = 'person' and note.author_account_id is not null`
      : sql`(note.author_kind = 'ai' or note.author_account_id is not null)`;
    const newestPost = await sql<{
      discussion_id: string;
      created_at: Date | string;
      author_account_id: string | null;
      inhabitant: string | null;
    }>`
      select discussion.discussion_id, discussion.created_at, note.author_account_id, note.inhabitant
      from rooms.discussions discussion
      join rooms.messages note on note.discussion_id = discussion.discussion_id and note.sequence = 1
      where discussion.room_id = ${lock.roomId}::uuid and discussion.kind = 'find'
        and note.hidden_at is null and note.body_text is not null and ${who}
      order by discussion.created_at desc, discussion.discussion_id desc limit 1`.execute(trx);
    const post = newestPost.rows[0];
    if (post === undefined) return { newestPost: undefined, newestAt: undefined, readAt: undefined };
    const looked = await sql<{ read_at: Date | string | null }>`
      select max(mark.read_at) as read_at
      from rooms.discussion_reads mark
      join rooms.discussions discussion on discussion.discussion_id = mark.discussion_id
      where mark.account_id = ${viewer.accountId}::uuid and discussion.room_id = ${lock.roomId}::uuid
        and discussion.kind = 'find'`.execute(trx);
    const lookedAt = looked.rows[0]?.read_at;
    const readAt = lookedAt === null || lookedAt === undefined ? undefined : new Date(lookedAt);
    // Only what came after the later of "they last looked" and "they joined" can be new, so nothing older is read.
    const since = new Date(Math.max(readAt?.getTime() ?? 0, viewer.joinedAt.getTime()));
    const fresh = await sql<{ newest_at: Date | string | null }>`
      select max(newest.recorded_at) as newest_at
      from rooms.discussions discussion
      join rooms.messages note on note.discussion_id = discussion.discussion_id and note.sequence = 1
      cross join lateral (
        select message.recorded_at from rooms.messages message
        where message.discussion_id = discussion.discussion_id and message.hidden_at is null
          and message.body_text is not null and message.recorded_at > ${since}
          and message.author_account_id is distinct from ${viewer.accountId}::uuid
          and (message.author_account_id is null or message.author_account_id <> all(${[...viewer.blockedAuthors]}::uuid[]))
          and (${viewer.aiOff}::boolean = false or message.trigger is null)
        order by message.recorded_at desc limit 1
      ) newest
      where discussion.room_id = ${lock.roomId}::uuid and discussion.kind = 'find'
        and discussion.last_activity_at > ${since}
        and note.hidden_at is null and note.body_text is not null and ${who}`.execute(trx);
    const newest = fresh.rows[0]?.newest_at;
    return {
      newestPost: {
        discussionId: post.discussion_id,
        at: new Date(post.created_at),
        author:
          post.author_account_id !== null
            ? { kind: 'person', accountId: post.author_account_id }
            : { kind: 'resident', inhabitant: inhabitantOf(post.inhabitant ?? '') },
      },
      newestAt: newest === null || newest === undefined ? undefined : new Date(newest),
      readAt,
    };
  },

  async newestSequence(lock, discussionId) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.discussions')
      .select('last_sequence')
      .where('discussion_id', '=', discussionId)
      .where('room_id', '=', lock.roomId)
      .executeTakeFirst();
    return row === undefined ? undefined : Number(row.last_sequence);
  },

  async advance(lock, accountId, discussionId, to, now) {
    const result = await sql<{ read_through_sequence: string }>`
      insert into rooms.discussion_reads (discussion_id, account_id, read_through_sequence, read_at)
      values (${discussionId}::uuid, ${accountId}::uuid, ${to}::bigint, ${now})
      on conflict (discussion_id, account_id) do update set
        read_through_sequence = greatest(rooms.discussion_reads.read_through_sequence, excluded.read_through_sequence),
        read_at = greatest(rooms.discussion_reads.read_at, excluded.read_at)
      returning read_through_sequence::text`.execute(sharedTransactionOf(lock.shared));
    return Number(result.rows[0]!.read_through_sequence);
  },

  async forgetMember(lock, accountId) {
    await sql`delete from rooms.discussion_reads where account_id = ${accountId}::uuid and discussion_id in (
      select discussion_id from rooms.discussions where room_id = ${lock.roomId}::uuid)`.execute(
      sharedTransactionOf(lock.shared),
    );
  },
};
