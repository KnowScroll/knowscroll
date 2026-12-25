import { z } from 'zod';
import { ConversationContentProjectionSchema, ConversationScopeSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { WatchReelSchema } from './room-watch.js';
import { PublicPersonRefSchema } from './sharing.js';
import { Counter, DiscussionTitle, Read, Revision, ScopedRead, Version } from './rooms-wire.js';
import { DISCUSSIONS_LISTED_MAX, RoomInhabitantSchema } from './rooms-kinds-and-summaries.js';
import { RoomFaceSchema } from './rooms-list-and-view-parts.js';

// --- The channel list, the people and the read mark (Rooms v6, v5 layout) ------------------------

/** The most threads the channel list names itself; the rest are one tap away on the full thread page. */
export const ROOM_THREADS_LISTED_MAX = 6;
/**
 * A room of at most this many members lists them by name, with when each was last here. Engine rooms hold four to eight and
 * private rooms twenty; a bigger room (an older public one) still says who is here now and never lists the others.
 */
export const ROOM_MEMBERS_LISTED_MAX = 20;
/**
 * What a row of the channel list is: General, the Feed, a topic the maker pinned (a channel of its own), or a thread (a Scroll's
 * thread, a question, a debate, any other topic). It decides the row's icon and the one small line under its name.
 */
export const RoomChannelKindSchema = z.enum(['general', 'feed', 'pinned', 'scroll', 'question', 'debate', 'topic']);
export type RoomChannelKind = z.infer<typeof RoomChannelKindSchema>;
/**
 * One row of the list. Every row has the same shape: what it is called, one small line of facts (never prose), and whether it holds
 * something the reader has not seen. `discussionId` is the discussion the row opens; for the Feed it is the newest post, which is
 * also the one to mark read (the Feed's own mark is the latest of the reader's marks on its posts).
 */
export const RoomChannelRowSchema = z.strictObject({
  discussionId: UuidSchema,
  kind: RoomChannelKindSchema,
  title: DiscussionTitle,
  /** A message from someone else, that the reader can see, came after what they last read (or after they joined, if they never opened it). */
  isNew: z.boolean(),
  /** The Scroll or Reel a thread hangs off, for its thumbnail. */
  root: ConversationContentProjectionSchema.optional(),
  lastActivityAt: z.iso.datetime(),
  /** Messages in it that are shown. Absent on the Feed, whose posts are not messages of one discussion. */
  replyCount: Counter.optional(),
  /** Who spoke (or, on the Feed, posted) last, as a name and whether it is a resident; absent when the reader blocked them. */
  lastReplyBy: z.strictObject({ name: z.string().min(1).max(80), ai: z.boolean() }).optional(),
  /** A question no person but its asker has answered yet. */
  waiting: z.literal(true).optional(),
  /** When a debate that is still open closes. */
  closesAt: z.iso.datetime().optional(),
});
export type RoomChannelRow = z.infer<typeof RoomChannelRowSchema>;
/** The Watch together session that is on, as the row at the top of the list. Names no person and no number. */
export const RoomChannelWatchSchema = z.strictObject({
  sessionId: UuidSchema,
  title: WatchReelSchema.shape.title,
  live: z.literal(true),
});
export type RoomChannelWatch = z.infer<typeof RoomChannelWatchSchema>;
export const ReadRoomChannelsSchema = z.strictObject({ ...Read, roomId: UuidSchema });
/**
 * The room's list of channels and threads, in the order the screen draws: a live Watch together row, then General, the Feed (only once
 * it holds a post the reader may see) and pinned topics, then the first threads by the Hot order. The full set of threads, with its
 * Hot, New and Unanswered sorts, is the topics list. Only a member reads it; everyone else gets the same answer as for a room that is
 * not there. Reading creates nothing and tells nobody.
 */
export const RoomChannelsSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    watch: RoomChannelWatchSchema.optional(),
    channels: z.array(RoomChannelRowSchema).max(DISCUSSIONS_LISTED_MAX),
    threads: z.strictObject({
      rows: z.array(RoomChannelRowSchema).max(ROOM_THREADS_LISTED_MAX),
      /** How many threads the room has (up to the most one read ranks), so "All N" can say it. */
      total: Counter,
    }),
  }),
]);
export type RoomChannels = z.infer<typeof RoomChannelsSchema>;
/**
 * How long ago someone was last here, in steps too coarse to read a timestamp off: hours today, last night, days, weeks, long ago.
 * The server picks the step; no answer carries the time.
 */
export const RoomLastHereSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('today_hours'), hours: z.number().int().min(1).max(23) }),
  z.strictObject({ kind: z.literal('last_night') }),
  z.strictObject({ kind: z.literal('days'), days: z.number().int().min(1).max(6) }),
  z.strictObject({ kind: z.literal('weeks'), weeks: z.number().int().min(1).max(4) }),
  z.strictObject({ kind: z.literal('long_ago') }),
]);
export type RoomLastHere = z.infer<typeof RoomLastHereSchema>;
export const ReadRoomMembersSchema = z.strictObject({ ...Read, roomId: UuidSchema });
/**
 * When a member joined an engine room ("joined Tuesday", Rooms v6 V6_P07), so strangers who were put together can tell who came when.
 * The people panel of an engine room carries it; no other kind of room does. A client says it coarsely (a weekday, or a date).
 */
const RoomJoinedAt = z.iso.datetime().optional();
/**
 * Who is in the room, for the people panel: who has it open now (the reader first), the other current members with how long ago they were
 * last here (only in a room of at most `ROOM_MEMBERS_LISTED_MAX` members), and the residents with their one-line role. A person the
 * reader blocked, a person with no public profile, and anyone who left or was removed are in none of the lists.
 */
export const RoomMembersSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    here: z.array(RoomFaceSchema.extend({ joinedAt: RoomJoinedAt })).max(ROOM_MEMBERS_LISTED_MAX),
    /** Absent in a room of more than `ROOM_MEMBERS_LISTED_MAX` members. `lastHere` is absent for a member who never opened the room. */
    notHere: z
      .array(
        z.strictObject({
          person: PublicPersonRefSchema,
          lastHere: RoomLastHereSchema.optional(),
          joinedAt: RoomJoinedAt,
        }),
      )
      .max(ROOM_MEMBERS_LISTED_MAX)
      .optional(),
    residents: z.array(RoomInhabitantSchema).max(4),
    /** How many current members the room has. */
    memberCount: Counter,
  }),
]);
export type RoomMembers = z.infer<typeof RoomMembersSchema>;
/**
 * The reader has looked at a discussion up to this message, so its dot goes. Private bookkeeping: no receipt, nothing announced, and
 * the mark only ever moves forward, so the same call again, or an older one arriving late, changes nothing. A number beyond the newest
 * message counts as the newest, so a mark can never cover a message that does not exist yet.
 */
export const MarkRoomReadSchema = z.strictObject({
  version: Version,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  throughSequence: Revision,
});
export const RoomReadMarkSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  /** Where the mark stands now. */
  readThroughSequence: Counter,
});
