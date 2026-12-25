import type { roomsContract } from './rooms-routes.js';

/**
 * D-069's allow-list as data: every key of every `roomsContract` answer whose name speaks of a count, a total,
 * presence or activity (a camelCase word of count, total, online, here, active, unread or seen, or a name that starts
 * with lastMessage or lastActivity), and the one view it may appear on. A member's own view of a room carries the
 * `read` entries (`view: 'member'`); the rest are not about people in the room and are named so no one mistakes them
 * for presence. A new key of that kind in any answer
 * fails the contract test until it is added here on purpose, with a reason.
 */
export const ROOM_COUNT_AND_ACTIVITY_FIELDS: readonly {
  readonly route: keyof typeof roomsContract;
  /** The branch of the answer's `status` it sits on, when the answer has one. */
  readonly view: string | undefined;
  readonly path: string;
  readonly why: string;
}[] = [
  { route: 'read', view: 'member', path: 'here', why: 'who has the room open: faces, never an AI' },
  { route: 'read', view: 'member', path: 'here.count', why: 'people here, only from three (D-069)' },
  {
    route: 'read',
    view: 'member',
    path: 'lastMessageAt',
    why: 'when the newest visible message a person wrote was sent: the words of a resident do not count (D-243)',
  },
  { route: 'read', view: 'member', path: 'memberTotal', why: 'current members, for the room menu' },
  {
    route: 'read',
    view: 'member',
    path: 'activeLinks',
    why: 'how many invite links a private room has that work now, for its maker\'s "Stop all links"; no member sees it but the maker, and it names no person',
  },
  { route: 'read', view: 'member', path: 'you.noticeSeenAt', why: 'when the caller read the AI notice: their own' },
  {
    route: 'list',
    view: 'ready',
    path: 'items.unread',
    why: "the reader's own unread and mentions, never anyone else's: how many messages from others came after their read marks (only with All messages, at most 99)",
  },
  {
    route: 'list',
    view: 'ready',
    path: 'items.mentions',
    why: "the reader's own unread and mentions, never anyone else's: how many unread notices of a mention of them the room holds (at most 99)",
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.lastActivityAt',
    why: 'when the discussion last had a message: orders the list',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.lastActivityAt',
    why: 'when the discussion last had a message: orders the list',
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.replyCount',
    why: 'how many messages the discussion shows: a topic card in it reads the topic by this figure',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.replyCount',
    why: 'how many messages the discussion shows: a topic card reads the topic by this figure',
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.lastReplyBy',
    why: 'who spoke last in the discussion, as a name and whether it is an AI: a topic card reads it; left out for a blocked person',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.lastReplyBy',
    why: 'who spoke last in the discussion, as a name and whether it is an AI: a topic card reads it; left out for a blocked person',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.lastReplyBy',
    why: 'who spoke last in the topic: the forum list; left out for a blocked person',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.answered',
    why: 'whether anyone but the starter has spoken in the topic: the Unanswered sort and its row',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.lastActivityAt',
    why: 'when the topic last had a message: orders the list',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.replyCount',
    why: 'how many messages the topic shows: the forum list',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.usefulCount',
    why: 'how many marks of Useful its answers have: shown on the topic, never on a message or to an author',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.lastActivityAt',
    why: 'when the channel last had a message: the Feed row says how long ago it was posted to (v5 screen V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.replyCount',
    why: 'how many messages the channel shows: the one small line of its row (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.lastReplyBy',
    why: 'who spoke or posted last, as a name and whether it is an AI: the row names them (V5_P02); left out for a blocked person',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.lastActivityAt',
    why: 'when the thread last had a message: the list is in the Hot order, which reads it (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.replyCount',
    why: 'how many messages the thread shows: "4 replies" under its name (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.lastReplyBy',
    why: 'who spoke last in the thread, as a name and whether it is an AI; left out for a blocked person',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.total',
    why: 'how many threads the room has, for "All N" (V5_P02, V5_03)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'here',
    why: 'who has the room open now, by public profile, the reader first and never an AI: "Here now" (V6_D01, V5_P03)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'notHere',
    why: 'the other current members of a room of at most 20 people, who are not here now: a room that small lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'notHere.lastHere',
    why: 'how long ago a member was last here, in a coarse step (hours today, last night, days, weeks, long ago) and never a time: a room of at most 20 people lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'memberCount',
    why: 'current members, for the footer line of the people panel: a room of at most 20 people lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'resolveLink',
    view: 'available',
    path: 'memberCount',
    why: 'how many people are inside, for the holder of a valid link ("<A>, <B> and <C> are inside", V6_P11); no activity and no other number',
  },
  {
    route: 'preferences',
    view: undefined,
    path: 'you.noticeSeenAt',
    why: 'the same own mark, in the answer to setting it',
  },
  {
    route: 'readDiscussion',
    view: 'ready',
    path: 'content.sequence.total',
    why: "how many Parts the discussion's series has: a fact about content, not people",
  },
];
