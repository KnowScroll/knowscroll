import {
  MarkRoomReadSchema,
  ReadRoomChannelsSchema,
  ROOM_THREADS_LISTED_MAX,
  DISCUSSIONS_LISTED_MAX,
  RoomChannelsSchema,
  RoomReadMarkSchema,
  type RoomChannelKind,
  type RoomChannelRow,
  type RoomChannelWatch,
  type RoomDiscussionSummary,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { channelIsNew, feedIsNew, markTarget } from '../domain/channels.js';
import { orderTopics } from '../domain/topics.js';
import { authorsOf } from './residents/feed-authors.js';
import { enterRoom, type EnteredRoom } from './gate.js';
import {
  ok,
  refuse,
  roomEnvelope,
  type ChannelViewer,
  type DiscussionFigures,
  type DiscussionRow,
  type MemberRow,
  type Result,
  type RoomLock,
  type RoomPorts,
} from './ports.js';
import { TOPICS_RANKED, discussionSummaries } from './room-reads.js';
import { liveSession } from './watch-view.js';

/** The Feed's name on its row. The Feed is many discussions, one for each post, so it has no title of its own. */
const FEED_TITLE = 'Feed';

/** A topic of the room and the figures the Hot order reads. */
export interface ListedTopic {
  readonly row: DiscussionRow;
  readonly figures: DiscussionFigures;
}

/** What kind of row a discussion is. A pinned topic is a channel of its own, whatever it is about. */
export function channelKindOf(facts: {
  readonly kind: DiscussionRow['kind'];
  readonly pinned: boolean;
  readonly tag: DiscussionRow['tag'];
  readonly hasRoot: boolean;
}): RoomChannelKind {
  if (facts.kind === 'general') return 'general';
  if (facts.pinned) return 'pinned';
  if (facts.hasRoot) return 'scroll';
  return facts.tag === 'question' || facts.tag === 'debate' ? facts.tag : 'topic';
}

/**
 * Which topics are channels and which are threads. Pinned topics are channels, in the order the store gives them (newest pin first),
 * and are not counted among the threads. The rest are threads in the Hot order of the topics list (`orderTopics`, the one place that
 * rule lives), the first few of them shown and the number of all of them said.
 */
export function planChannels(
  topics: readonly ListedTopic[],
  now: Date,
): { pinned: DiscussionRow[]; threads: DiscussionRow[]; total: number } {
  const pinned = topics.filter((topic) => topic.row.pinned).map((topic) => topic.row);
  const ranked = orderTopics(
    topics
      .filter((topic) => !topic.row.pinned)
      .map(({ row, figures }) => ({
        row,
        discussionId: row.discussionId,
        pinned: false,
        createdAt: row.createdAt,
        lastActivityAt: row.lastActivityAt,
        replyCount: figures.replyCount,
        usefulCount: figures.usefulCount,
        answered: figures.answered,
      })),
    'hot',
    now,
  );
  return { pinned, threads: ranked.slice(0, ROOM_THREADS_LISTED_MAX).map((topic) => topic.row), total: ranked.length };
}

/** One row as the contract draws it, from the discussion's summary and the facts the list adds. */
function rowOf(
  kind: RoomChannelKind,
  summary: RoomDiscussionSummary,
  isNew: boolean,
  closesAt: Date | undefined,
): RoomChannelRow {
  return {
    discussionId: summary.discussionId,
    kind,
    title: summary.title,
    isNew,
    ...(summary.root === undefined ? {} : { root: summary.root }),
    lastActivityAt: summary.lastActivityAt,
    replyCount: summary.replyCount,
    ...(summary.lastReplyBy === undefined ? {} : { lastReplyBy: summary.lastReplyBy }),
    ...(summary.waiting === undefined ? {} : { waiting: summary.waiting }),
    ...(closesAt === undefined ? {} : { closesAt: closesAt.toISOString() }),
  };
}

/** When each open debate among these discussions closes. A debate that has already run out and is not yet settled shows no time. */
async function debateCloses(
  p: RoomPorts,
  lock: RoomLock,
  rows: readonly DiscussionRow[],
  now: Date,
): Promise<ReadonlyMap<string, Date>> {
  const closing = new Map<string, Date>();
  for (const row of rows.filter((candidate) => candidate.tag === 'debate')) {
    const debate = await p.debates.load(lock, row.discussionId, 'none');
    if (debate?.state === 'open' && debate.closesAt.getTime() > now.getTime())
      closing.set(row.discussionId, debate.closesAt);
  }
  return closing;
}

/** The Feed's row, once it holds a post this reader may see: the newest post opens it, and who made it is named when the reader may be told. */
async function feedRow(
  p: RoomPorts,
  scope: PersonalScopeTx,
  entered: EnteredRoom,
  viewer: ChannelViewer,
): Promise<RoomChannelRow | undefined> {
  const facts = await p.channels.feedFacts(entered.lock, viewer);
  if (facts.newestPost === undefined) return undefined;
  const signed = await authorsOf(p, scope, viewer.accountId, entered.standing.room.cast, [facts.newestPost]);
  const by = signed(facts.newestPost);
  return {
    discussionId: facts.newestPost.discussionId,
    kind: 'feed',
    title: FEED_TITLE,
    isNew: feedIsNew(facts, viewer.joinedAt),
    lastActivityAt: facts.newestPost.at.toISOString(),
    ...(by === undefined
      ? {}
      : {
          lastReplyBy: {
            name: by.kind === 'ai' ? by.name : by.person.displayName,
            ai: by.kind === 'ai',
          },
        }),
  };
}

const watchOf = async (
  p: RoomPorts,
  scope: PersonalScopeTx,
  lock: RoomLock,
  now: Date,
): Promise<RoomChannelWatch | undefined> => {
  if (!(await p.hasFeature(scope, 'reels'))) return undefined;
  const session = await liveSession(p, lock, now);
  return session === undefined ? undefined : { sessionId: session.sessionId, title: session.title, live: true };
};

async function listFor(p: RoomPorts, scope: PersonalScopeTx, entered: EnteredRoom & { readonly member: MemberRow }) {
  const { lock, owner } = entered;
  const now = p.now();
  const fellows = await p.rooms.fellowsIn(scope, owner.accountId, [lock.roomId]);
  const blocked = fellows.length === 0 ? new Set<string>() : await p.blocked(scope, owner.accountId, fellows);
  const viewer: ChannelViewer = {
    accountId: owner.accountId,
    aiOff: entered.member.aiLevel === 'off',
    joinedAt: entered.member.joinedAt,
    blockedAuthors: [...blocked],
  };
  const general = await p.discussions.general(lock);
  if (general === undefined) throw new Error('ROOMS_GENERAL_MISSING');
  const topicRows = await p.discussions.listTopics(lock, { limit: TOPICS_RANKED });
  // One read of the figures serves the Hot order of every topic and the rows that are shown.
  const figures = await p.discussions.figures(
    lock,
    [general, ...topicRows].map((row) => row.discussionId),
  );
  const plan = planChannels(
    topicRows.map((row) => ({ row, figures: figures.get(row.discussionId)! })),
    now,
  );
  // General, the Feed and the pinned channels share the list's first part; a maker who pins more than fit loses the oldest pins here.
  const pinned = plan.pinned.slice(0, DISCUSSIONS_LISTED_MAX - 2);
  const shown = [general, ...pinned, ...plan.threads];
  const [summaries, reads, closes, feed, watch] = await Promise.all([
    discussionSummaries(p, scope, entered, shown, figures),
    p.channels.readFacts(
      lock,
      viewer,
      shown.map((row) => row.discussionId),
    ),
    debateCloses(p, lock, shown, now),
    feedRow(p, scope, entered, viewer),
    watchOf(p, scope, lock, now),
  ]);
  const rows = shown.map((row, index) => {
    const summary = summaries[index]!;
    const facts = reads.get(row.discussionId) ?? { newest: undefined, readThrough: undefined };
    return rowOf(
      channelKindOf({ kind: row.kind, pinned: row.pinned, tag: row.tag, hasRoot: row.root !== null }),
      summary,
      channelIsNew(facts, viewer.joinedAt),
      closes.get(row.discussionId),
    );
  });
  const [generalRow, ...rest] = rows;
  const pinnedRows = rest.slice(0, pinned.length);
  const threadRows = rest.slice(pinned.length);
  return {
    status: 'ready' as const,
    roomId: lock.roomId,
    ...(watch === undefined ? {} : { watch }),
    channels: [generalRow!, ...(feed === undefined ? [] : [feed]), ...pinnedRows],
    threads: { rows: threadRows, total: plan.total },
  };
}

/**
 * The room's channel list and the read mark behind its red dots (Rooms v6, the v5 layout). A member's own view and nobody else's: a
 * stranger, a person who left or was removed, and a room that is not there all get the same answer, and no answer says why.
 */
export function makeChannels(p: RoomPorts) {
  return {
    /**
     * The list a member sees under the room's title: a live Watch together row, General, the Feed (once it holds a post the reader may
     * see) and pinned topics, then the first threads by the Hot order, each row with whether it holds something new for the reader.
     * "New" is a message from someone else, that the reader can see, after what they last read; a message the operator hid, or one
     * by a person the reader blocked, never counts. Reading creates nothing and tells nobody.
     */
    async channels(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomChannelsSchema>>> {
      const parsed = ReadRoomChannelsSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const query = parsed.data;
      const result = await p.withScope(authority, async (scope) => {
        const envelope = { ...roomEnvelope(scope), readId: query.readId };
        const entered = await enterRoom(p, scope, query.roomId, 'read');
        if (entered?.member === undefined) return ok(RoomChannelsSchema.parse({ ...envelope, status: 'unavailable' }));
        return ok(
          RoomChannelsSchema.parse({
            ...envelope,
            ...(await listFor(p, scope, { ...entered, member: entered.member })),
          }),
        );
      });
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },

    /**
     * The caller has looked at a discussion up to this message, so its dot goes. Private bookkeeping, not a command: no receipt, no
     * hint to anyone, and the mark never moves back, so a repeat or an older call arriving late changes nothing. A number past the
     * newest message counts as the newest. A person who is not a current member, and a discussion that is not in this room, get the
     * one `unavailable`. A closed room can still be read, so it can still be marked.
     */
    async markRead(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReadMarkSchema>>> {
      const parsed = MarkRoomReadSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const { roomId, discussionId, throughSequence } = parsed.data;
      const result = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof RoomReadMarkSchema>>> => {
          const entered = await enterRoom(p, scope, roomId, 'read');
          if (entered?.member === undefined) return refuse('unavailable');
          const { lock, owner } = entered;
          const newest = await p.channels.newestSequence(lock, discussionId);
          if (newest === undefined) return refuse('unavailable');
          const readThroughSequence = await p.channels.advance(
            lock,
            owner.accountId,
            discussionId,
            markTarget(throughSequence, newest),
            p.now(),
          );
          return ok(RoomReadMarkSchema.parse({ ...roomEnvelope(scope), roomId, discussionId, readThroughSequence }));
        },
      );
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },
  };
}
