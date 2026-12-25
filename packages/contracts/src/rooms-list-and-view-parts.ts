import { z } from 'zod';
import { PublicPersonRefSchema } from './sharing.js';
import { Read, ScopedRead } from './rooms-wire.js';
import {
  AiAuthorSchema,
  ROOM_BADGE_COUNT_MAX,
  ROOM_FACES_MAX,
  ROOM_HERE_COUNT_FROM,
  RoomAiLevelSchema,
  RoomNotifySchema,
  RoomSummarySchema,
} from './rooms-kinds-and-summaries.js';

// --- Lists and the room itself -------------------------------------------------------------

/** The rooms the caller belongs to or is invited to, for Talk. Rooms the caller has not joined are never listed here. */
export const ReadRoomListSchema = z.strictObject({ ...Read });
export const RoomListItemSchema = z.strictObject({
  room: RoomSummarySchema,
  standing: z.enum(['member', 'invited']),
  /** The member's own notification setting for the room; absent for a room the caller is only invited to. */
  notify: RoomNotifySchema.optional(),
  /**
   * With "All messages" only: how many shown messages from other people came after the reader's marks across the room's discussions,
   * at most `ROOM_BADGE_COUNT_MAX`. The reader's own figure, never anyone else's.
   */
  unread: z.number().int().min(0).max(ROOM_BADGE_COUNT_MAX).optional(),
  /**
   * With "All messages" or "Only when someone mentions me": how many unread notices of a mention of the reader the room holds, at most
   * `ROOM_BADGE_COUNT_MAX`. The reader's own figure, never anyone else's.
   */
  mentions: z.number().int().min(0).max(ROOM_BADGE_COUNT_MAX).optional(),
});
export type RoomListItem = z.infer<typeof RoomListItemSchema>;
export const RoomListSchema = z.strictObject({
  ...ScopedRead,
  status: z.literal('ready'),
  items: z.array(RoomListItemSchema).max(100),
});
/** The caller's own place in a room: their AI level, whether their messages are kept out of what AI reads, and the notice. */
export const RoomYouSchema = z.strictObject({
  aiLevel: RoomAiLevelSchema,
  /** What they are told about the room inside the app. */
  notify: RoomNotifySchema,
  /** Their messages are replaced by a placeholder before any model reads the room (R3 question 6). */
  keepOut: z.boolean(),
  /** When they acknowledged the AI notice; absent until they do, and then the notice shows only in the room menu. */
  noticeSeenAt: z.iso.datetime().optional(),
  /** Present, and true, only for the person who made a private room: they rename it, remove people and may turn invites off. */
  isMaker: z.literal(true).optional(),
  /**
   * Present only while the caller has an invite link that works, and then only when it ends: never the secret, which is shown once,
   * when the link is made. A link that ran out, was taken back or stopped working because invites were turned off is absent.
   */
  link: z.strictObject({ expiresAt: z.iso.datetime() }).optional(),
});
export type RoomYou = z.infer<typeof RoomYouSchema>;
/** One person who has the room open. `you` marks the caller's own face. */
export const RoomFaceSchema = z.strictObject({ person: PublicPersonRefSchema, you: z.boolean() });
export type RoomFace = z.infer<typeof RoomFaceSchema>;
/**
 * Who is here (D-069). Faces always; `count` only when three or more people are here, so "0 online" and
 * "1 online" cannot be said. The AI cast is never in either. A blocked person is left out of both for the blocker.
 */
export const RoomHereSchema = z
  .strictObject({
    faces: z.array(RoomFaceSchema).max(ROOM_FACES_MAX),
    count: z.number().int().min(ROOM_HERE_COUNT_FROM).max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .refine((here) =>
    here.count === undefined
      ? here.faces.length < ROOM_HERE_COUNT_FROM
      : here.faces.length >= ROOM_HERE_COUNT_FROM && here.count >= here.faces.length,
  );
export type RoomHere = z.infer<typeof RoomHereSchema>;
/**
 * What the room's AI may do, as the rules in force say it (D-068, D-167). Shown to every member in the room menu. Asked
 * turns have their own bounds and never count against the unprompted ones.
 */
export const RoomLimitsSchema = z.strictObject({
  asked: z.strictObject({
    perPersonPerHour: z.number().int().positive(),
    perRoomPerDay: z.number().int().positive(),
  }),
  unprompted: z.strictObject({
    /** At most one reply per this many human messages. */
    humanMessagesPerTurn: z.number().int().positive(),
    perHour: z.number().int().positive(),
    /** What a room earns for its residents to spend unprompted (v6 5.5): this many turns for each human message... */
    turnsPerMessage: z.number().min(0).max(24),
    /** ...and this many for each hour that one person has the room open. A day of the room is bounded by what it earned, not by a number. */
    turnsPerPersonHour: z.number().min(0).max(24),
    explainerPerHour: z.number().int().positive(),
    skepticPerHour: z.number().int().positive(),
  }),
  /** How often residents post a find on their own (D-248): a few times a day for the room, and a rest for each resident. */
  feed: z.strictObject({
    postsPerDay: z.number().int().positive(),
    restHours: z.number().int().positive(),
    /** How many posts a member may make in this room on one UTC day (D-271). */
    memberPostsPerDay: z.number().int().positive(),
  }),
});
export type RoomLimits = z.infer<typeof RoomLimitsSchema>;
/**
 * The welcome a resident gives a member who has not yet read the AI notice. A template filled from the room's own name
 * and topic: it is not a model's words and costs no call (D-168).
 */
export const RoomWelcomeSchema = z.strictObject({
  resident: AiAuthorSchema,
  text: z.string().min(1).max(400),
});
export type RoomWelcome = z.infer<typeof RoomWelcomeSchema>;
/**
 * "While you were away": what a resident wrote, once for a window, for members who came back after a long absence
 * (D-169). It is the resident's own and labelled; `since` is when this member left, `coversFrom` where the words start.
 * Present only for the member it was written for, until they dismiss it; absent for a member whose AI level is Off.
 */
export const RoomAwaySchema = z
  .strictObject({
    resident: AiAuthorSchema,
    since: z.iso.datetime(),
    state: z.enum(['preparing', 'ready']),
    text: z.string().min(1).max(1200).optional(),
    coversFrom: z.iso.datetime().optional(),
    /** The reader's level is Quieter: show one line, the words on request. */
    folded: z.literal(true).optional(),
  })
  .refine((away) => (away.state === 'ready') === (away.text !== undefined));
export type RoomAway = z.infer<typeof RoomAwaySchema>;
