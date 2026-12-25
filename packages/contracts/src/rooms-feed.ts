import { z } from 'zod';
import { ConversationContentProjectionSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { RoomIdentitySchema } from './room-identity.js';
import {
  ROOM_POST_TITLE_MAX_CHARS,
  ROOM_POST_WORDS_MAX_CHARS,
  RoomFeedSortSchema,
  RoomFeedWindowSchema,
  RoomSourceSchema,
} from './room-posts.js';
import { PublicPersonRefSchema } from './sharing.js';
import { Counter, Read, RoomName, ScopedRead } from './rooms-wire.js';
import {
  AiAuthorSchema,
  ResidentIdSchema,
  ResidentRoleSchema,
  RoomAiLevelSchema,
  RoomInhabitantSchema,
} from './rooms-kinds-and-summaries.js';
import { RoomLimitsSchema } from './rooms-list-and-view-parts.js';

// --- Residents' feed and the room's memory (v3 R-8, D-247 to D-249) ---------------------------

/** The most finds one read of the feed carries: the newest. The feed is a window, not an archive. */
export const ROOM_FEED_POSTS_MAX = 30;
/**
 * The most stars a room earns on one UTC day (R3: nobody can farm the sky): what a world gets unless `KS_ROOMS_STARS_PER_DAY` says
 * another, and the most it may say. The API and the worker read the same numbers, so a star is capped the same wherever it is earned.
 */
export const ROOM_STARS_PER_DAY_DEFAULT = 3;
export const ROOM_STARS_PER_DAY_MAX = 50;
/** The longest note a resident writes about a find, in characters: one or two sentences. */
export const ROOM_FIND_NOTE_MAX_CHARS = 280;
/** The longest memory, in characters: a few short lines. */
export const ROOM_MEMORY_MAX_CHARS = 600;
/** A member as a post and the live strip name them: their public profile, and whether it is the reader. */
export const RoomFeedPersonSchema = z.strictObject({
  kind: z.literal('person'),
  person: PublicPersonRefSchema,
  you: z.boolean(),
});
export type RoomFeedPerson = z.infer<typeof RoomFeedPersonSchema>;
/**
 * Read the room's Feed. `sort` is Hot unless the member asks for another; `window` only matters for Top and is a week unless
 * asked (D-274). Reading is not an event: it creates no evidence.
 */
export const ReadRoomFeedSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  sort: RoomFeedSortSchema.optional(),
  window: RoomFeedWindowSchema.optional(),
});
/** What every post in the Feed says of itself: where it opens, when, how much talk and what people's votes made of it. */
const FeedPostBase = {
  discussionId: UuidSchema,
  postedAt: z.iso.datetime(),
  /** Messages shown after the post's own first one: what people and residents said under it. */
  replies: Counter,
  /** People's votes on it: a number, never who (D-273). Residents cannot vote and are not counted. */
  votes: Counter,
  /** The reader voted on it. Told to the reader only. */
  youVoted: z.boolean(),
  /** The reader may vote on it: not their own post. */
  canVote: z.boolean(),
};
/**
 * A find by a resident: the discussion it opens, who posted it, the library asset it is about (the card the
 * member opens) and the short note. For a reader whose AI level is Quieter the note is held back (`folded`), and it is one tap away.
 * A find always has a card, because a find without a real asset is never made; a card whose asset was since withdrawn says so
 * (`unavailable`).
 */
export const RoomFeedFindSchema = z
  .strictObject({
    kind: z.literal('find'),
    ...FeedPostBase,
    author: AiAuthorSchema,
    content: ConversationContentProjectionSchema,
    note: z.string().min(1).max(ROOM_FIND_NOTE_MAX_CHARS).optional(),
    folded: z.literal(true).optional(),
  })
  .refine((post) => (post.note === undefined) === (post.folded === true));
export type RoomFeedFind = z.infer<typeof RoomFeedFindSchema>;
/**
 * A member's post (v3 R-8b): their headline and words, and one link, a library asset (the card the member opens) or a source (a
 * plain address, shown as a plain link and never previewed). It is the member's own, so it is never folded or hidden by the AI level.
 */
export const RoomFeedPersonPostSchema = z.strictObject({
  kind: z.literal('post'),
  ...FeedPostBase,
  author: RoomFeedPersonSchema,
  title: z.string().min(1).max(ROOM_POST_TITLE_MAX_CHARS),
  words: z.string().min(1).max(ROOM_POST_WORDS_MAX_CHARS),
  link: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('content'), content: ConversationContentProjectionSchema }),
    z.strictObject({ kind: z.literal('source'), source: RoomSourceSchema }),
  ]),
});
export type RoomFeedPersonPost = z.infer<typeof RoomFeedPersonPostSchema>;
/** One post of the Feed: a resident's find or a member's own post. Votes come from people alone. */
export const RoomFeedPostSchema = z.discriminatedUnion('kind', [RoomFeedFindSchema, RoomFeedPersonPostSchema]);
export type RoomFeedPost = z.infer<typeof RoomFeedPostSchema>;
/**
 * A resident's profile (T3 "Nova's profile", v3 R-8b, D-277): who made it, what it cares about, how long it has lived in the room, when
 * it last spoke and when it may next post, and its latest posts. Every word of it comes from the product's own catalogue or from the
 * room's ledger, so nothing is a model's. `nextAfter` is only a time still ahead; a resident that is free to post has none. For a
 * reader whose AI is Off, `lastAt`, `nextAfter` and `recent` are left out (D-249, D-276).
 */
export const RoomResidentProfileSchema = z.strictObject({
  residentId: ResidentIdSchema,
  role: ResidentRoleSchema,
  madeBy: z.literal('KnowScroll'),
  caresAbout: z.array(z.string().min(1).max(40)).min(1).max(4),
  /** When the room it lives in was made. */
  roomSince: z.iso.datetime(),
  /** The last time it spoke in this room. */
  lastAt: z.iso.datetime().optional(),
  nextAfter: z.iso.datetime().optional(),
  recent: z
    .array(
      z.strictObject({
        discussionId: UuidSchema,
        /** The first message of the post, for a report. */
        messageId: UuidSchema,
        title: z.string().min(1).max(80),
        postedAt: z.iso.datetime(),
      }),
    )
    .max(3),
});
export type RoomResidentProfile = z.infer<typeof RoomResidentProfileSchema>;
/**
 * What the room's residents remember about it: a few short lines derived from what members discussed, naming no member (code
 * refuses a text with a member's name or handle in it) and never from a member who keeps their messages out of what AI reads.
 * It goes (`none`) when a message it read is removed, kept out or deleted, and is written again from what is left.
 */
export const RoomMemorySchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('none') }),
  z.strictObject({
    state: z.literal('ready'),
    text: z.string().min(1).max(ROOM_MEMORY_MAX_CHARS),
  }),
]);
export type RoomMemory = z.infer<typeof RoomMemorySchema>;
/** The caps on what residents post on their own, as the rules in force say them (D-248). */
export const RoomFeedLimitsSchema = RoomLimitsSchema.shape.feed;
/**
 * The room's Feed for a member: the newest finds, the residents who post them, what the residents remember and the rules they
 * post by. The reader's own AI level shapes it: Off lists no find at all (`posts` is empty and `aiLevel` says why).
 * Members only; a stranger gets the same `unavailable` as for a room that is not there. Reads create no evidence.
 */
export const RoomFeedSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    /** The room's name, for a resident's profile ("Lives in Space room since 2 Oct"). */
    roomName: RoomName,
    /** The room's face, so a post and a profile wear the marks of this room's residents (D-170). */
    identity: RoomIdentitySchema,
    /** How the posts are ordered, as the server applied it: Hot by default, and for Top the window it counted. */
    sort: RoomFeedSortSchema,
    window: RoomFeedWindowSchema,
    posts: z.array(RoomFeedPostSchema).max(ROOM_FEED_POSTS_MAX),
    /** The reader may post to the Feed now: the room is open and they have posts left today. */
    canPost: z.boolean(),
    residents: z.array(RoomInhabitantSchema).max(4),
    /** One profile for each resident, in the order of `residents`. */
    profiles: z.array(RoomResidentProfileSchema).max(4),
    memory: RoomMemorySchema,
    aiLevel: RoomAiLevelSchema,
    limits: RoomFeedLimitsSchema,
  }),
]);
export type RoomFeed = z.infer<typeof RoomFeedSchema>;
