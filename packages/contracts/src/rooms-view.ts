import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { RoomQuestionsSchema } from './room-quiet.js';
import { RoomWatchStripSchema } from './room-watch.js';
import { RoomSkySchema } from './room-sky.js';
import { PublicPersonRefSchema } from './sharing.js';
import { Counter, DiscussionTitle, Read, ScopedRead } from './rooms-wire.js';
import {
  DISCUSSIONS_LISTED_MAX,
  RoomDiscussionSummarySchema,
  RoomInhabitantSchema,
  RoomJoinBlockSchema,
  RoomSummarySchema,
} from './rooms-kinds-and-summaries.js';
import {
  RoomAwaySchema,
  RoomHereSchema,
  RoomLimitsSchema,
  RoomWelcomeSchema,
  RoomYouSchema,
} from './rooms-list-and-view-parts.js';

export const ReadRoomSchema = z.strictObject({ ...Read, roomId: UuidSchema });
export const RoomViewSchema = z.discriminatedUnion('status', [
  /** Not a room the caller may see: unknown, closed to outsiders, or an ended account. One shape for all. */
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  /** A room the caller has not joined: who it is for, the rules, and what holds them back, if anything. */
  z.strictObject({
    ...ScopedRead,
    status: z.literal('preview'),
    room: RoomSummarySchema,
    guidelines: z.string().min(1).max(600).optional(),
    inhabitants: z.array(RoomInhabitantSchema).max(4),
    /** The pinned discussion's title, when the maker pinned one. */
    pinned: DiscussionTitle.optional(),
    /** Who made the room, for a private room: an invited person is told whose it is. */
    maker: PublicPersonRefSchema.optional(),
    invited: z.boolean(),
    join: z.discriminatedUnion('allowed', [
      z.strictObject({ allowed: z.literal(true) }),
      z.strictObject({ allowed: z.literal(false), reason: RoomJoinBlockSchema }),
    ]),
  }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('member'),
    room: RoomSummarySchema,
    guidelines: z.string().min(1).max(600).optional(),
    inhabitants: z.array(RoomInhabitantSchema).max(4),
    /** The room's General: where a member lands. It is not in `discussions`. */
    general: RoomDiscussionSummarySchema,
    /** The other discussions: pinned first, then newest activity. A closed room can still be read. */
    discussions: z.array(RoomDiscussionSummarySchema).max(DISCUSSIONS_LISTED_MAX),
    canPost: z.boolean(),
    /** The caller's own settings in this room. */
    you: RoomYouSchema,
    /** Who has the room open now. Never an AI inhabitant, never a person the caller has blocked. */
    here: RoomHereSchema,
    /** How many current members the room has, for the room menu. */
    memberTotal: Counter,
    /** For an engine room: how many readers it was made for ("Room opened · made for 5 readers"). Absent in any other room. */
    madeFor: z.number().int().min(1).max(20).optional(),
    /** When the newest visible message **a person** wrote was sent, anywhere in the room; absent while no person has written (D-243). */
    lastMessageAt: z.iso.datetime().optional(),
    /** The bounds on what the room's AI may do, for the room menu. Absent in a room that has no AI (a private room). */
    limits: RoomLimitsSchema.optional(),
    /** The room's residents have spent the day's budget and speak unprompted nowhere until it is over: "Residents are resting today". Absent otherwise. */
    residentsResting: z.literal(true).optional(),
    /** Who looks after a private room (its maker, or the member the role passed to); absent in any other kind of room. */
    maker: PublicPersonRefSchema.optional(),
    /** For a private room: whether any member may invite (the maker always may). Absent in any other room. */
    invitesOpen: z.boolean().optional(),
    /** For the maker of a private room only: how many invite links the room has that work now. Absent for every other member and room. */
    activeLinks: Counter.optional(),
    /** A resident's welcome, until the member has read the AI notice. */
    welcome: RoomWelcomeSchema.optional(),
    /** A resident's "while you were away", for a member who came back after a long absence. */
    away: RoomAwaySchema.optional(),
    /** The room's sky: stars lit, the constellation and its name (D-174). */
    sky: RoomSkySchema,
    /** Whether a Reel can be watched together, or one is on (v3 R-10). Absent when the room's topic has no Reel. Names no person and no number. */
    watch: RoomWatchStripSchema.optional(),
    /** Questions waiting for a person, and the caller's own that a person answered (v3 R-7). Absent when both are none. */
    questions: RoomQuestionsSchema.optional(),
  }),
]);
export type RoomView = z.infer<typeof RoomViewSchema>;
