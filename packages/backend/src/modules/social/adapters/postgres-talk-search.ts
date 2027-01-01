import { sql } from 'kysely';
import { PublicPersonRefSchema } from '@knowscroll/contracts';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { withTimeLimit } from '../../../infrastructure/postgres/time-limit.js';
import { DELETED_PERSON } from '../application/deleted-person.js';
import type { TalkSearchRow, TalkSearchStore } from '../application/talk-search.js';
import { memberStands } from './postgres-threads.js';

interface HitColumns {
  kind: 'direct' | 'thread';
  conversation_id: string;
  membership_id: string;
  membership_revision: string;
  thread_name: string | null;
  root_asset_id: string | null;
  root_asset_revision: number | null;
  peer_person_id: string | null;
  peer_handle: string | null;
  peer_display_name: string | null;
  message_id: string;
  sequence: string;
  recorded_at: Date | string;
  words: string;
  mine: boolean;
  person_id: string;
  handle: string;
  display_name: string;
}

const personOf = (personId: string, handle: string | null, displayName: string | null) =>
  PublicPersonRefSchema.parse({ kind: 'person', personId, handle, displayName });

const rowOf = (row: HitColumns): TalkSearchRow => ({
  conversationId: row.conversation_id,
  membershipId: row.membership_id,
  membershipRevision: Number(row.membership_revision),
  place:
    row.kind === 'thread'
      ? {
          kind: 'thread',
          name: row.thread_name,
          root: { assetId: row.root_asset_id!, assetRevision: row.root_asset_revision! },
        }
      : {
          kind: 'direct',
          peer:
            row.peer_person_id === null
              ? DELETED_PERSON
              : personOf(row.peer_person_id, row.peer_handle, row.peer_display_name),
        },
  messageId: row.message_id,
  sequence: Number(row.sequence),
  author: personOf(row.person_id, row.handle, row.display_name),
  mine: row.mine,
  recordedAt: new Date(row.recorded_at),
  words: row.words,
});

/**
 * Postgres search of Talk's messages (D-511). `open_direct` and `open_thread` are the conditions of the two inboxes
 * (`selectInboxRows` and `threadStore.inbox`): a chat the caller's list doesn't have is not searched. There is no index on the
 * words: one person's own messages are few, and an index would keep every word of every message a second time. The read has a
 * time limit instead.
 */
export const talkSearchStore: TalkSearchStore = {
  find(scope, query) {
    const { accountId, patterns, inThreads, within, after } = query;
    const inPlace = within === undefined ? sql`true` : sql`own.conversation_id = ${within}::uuid`;
    // The cursor has the moment in milliseconds, so messages are put in order by that, and by their id within one.
    const moment = sql`date_trunc('milliseconds', message.recorded_at)`;
    const older =
      after === undefined
        ? sql`true`
        : sql`(${moment}, message.message_id) < (${new Date(after.recordedMs)}::timestamptz, ${after.messageId}::uuid)`;
    return withTimeLimit(scope, query.limitMs, async () => {
      const found = await sql<HitColumns>`
        with own as materialized (
          select member.* from social.conversation_members member
          where member.account_id = ${accountId}::uuid and member.left_at is null
        ), open_direct as materialized (
          select own.conversation_id, own.membership_id, own.membership_revision,
            peer_profile.person_id as peer_person_id, peer_profile.handle as peer_handle,
            peer_profile.display_name as peer_display_name
          from own
          join social.conversations conversation on conversation.conversation_id = own.conversation_id
          left join social.pairs pair
            on pair.pair_id = conversation.pair_id and pair.accepted_lineage = conversation.lineage
          left join social.conversation_members peer
            on peer.conversation_id = own.conversation_id and peer.account_id <> own.account_id
          left join social.profiles peer_profile on peer_profile.account_id = peer.account_id
          left join identity.accounts peer_account on peer_account.id = peer.account_id
          left join identity.universes peer_universe on peer_universe.account_id = peer.account_id
          where conversation.kind = 'direct' and ${inPlace}
            and ((pair.pair_id is not null and peer_profile.person_id is not null
                and peer_account.status = 'active' and peer_universe.status = 'active')
              or (peer.account_id is null and conversation.pair_id is null))
        ), open_thread as materialized (
          select member.conversation_id, member.membership_id, member.membership_revision,
            thread.name, thread.root_asset_id, thread.root_asset_revision
          from own
          join social.conversation_members member
            on member.conversation_id = own.conversation_id and member.account_id = own.account_id
          join social.conversations conversation on conversation.conversation_id = member.conversation_id
          join social.content_threads thread on thread.thread_id = member.conversation_id
          join identity.accounts account on account.id = member.account_id
          join identity.universes universe on universe.account_id = member.account_id
          where ${inThreads} and conversation.kind = 'thread' and not member.pending and ${memberStands} and ${inPlace}
        ), open_place as (
          select 'direct' as kind, conversation_id, membership_id, membership_revision, null::text as thread_name,
            null::uuid as root_asset_id, null::integer as root_asset_revision,
            peer_person_id, peer_handle, peer_display_name
          from open_direct
          union all
          select 'thread', conversation_id, membership_id, membership_revision, name, root_asset_id, root_asset_revision,
            null, null, null
          from open_thread
        )
        select open_place.*, message.message_id, message.sequence, message.recorded_at,
          coalesce(message.body_text, message.note) as words,
          message.author_account_id = ${accountId}::uuid as mine, author.person_id, author.handle, author.display_name
        from open_place
        join social.messages message on message.conversation_id = open_place.conversation_id
        join social.profiles author on author.account_id = message.author_account_id
        where coalesce(message.body_text, message.note) ilike all (${[...patterns]}::text[]) and ${older}
        order by ${moment} desc, message.message_id desc
        limit ${query.limit}`.execute(transactionOf(scope));
      return found.rows.map(rowOf);
    });
  },
};
