import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { Command, Counter, Read, Receipt, ScopedRead } from './rooms-wire.js';
import {
  DISCUSSIONS_LISTED_MAX,
  ResidentIdSchema,
  RoomAskKindSchema,
  RoomDiscussionSummarySchema,
  RoomTopicTagSchema,
} from './rooms-kinds-and-summaries.js';

// --- AI inhabitants -------------------------------------------------------------------------

/**
 * Asks a labelled AI inhabitant to contribute to a discussion. The answer is a queued request: the
 * contribution, if any, arrives later as an ordinary message the discussion reads. A plain ask names the
 * resident (`residentId`); a challenge, the other side or an ask about a message names the message (`about`),
 * and the kind decides the resident: the Skeptic tests or argues against it, the Explainer answers it. The ask is
 * bounded per person and hour and per room and day, apart from the unprompted caps; nothing an inhabitant says
 * starts production.
 */
export const AskInhabitantSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    discussionId: UuidSchema,
    residentId: ResidentIdSchema.optional(),
    about: z.strictObject({ kind: z.enum(['challenge', 'other_side', 'about']), messageId: UuidSchema }).optional(),
  })
  .refine((command) => (command.residentId === undefined) !== (command.about === undefined));
export const InhabitantAskAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('inhabitant.ask'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  residentId: ResidentIdSchema,
  kind: RoomAskKindSchema,
});
// --- Topics and Useful ----------------------------------------------------------------------

/** How the list of topics is ordered: pinned ones first, then Hot (a code formula), the newest, or those no one else has answered. */
export const RoomTopicSortSchema = z.enum(['hot', 'new', 'unanswered']);
export type RoomTopicSort = z.infer<typeof RoomTopicSortSchema>;
/** A room's topics as a forum list (R3 B2). Reading it creates nothing and tells nobody. */
export const ReadRoomTopicsSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  sort: RoomTopicSortSchema,
  tag: RoomTopicTagSchema.optional(),
});
/**
 * A topic in the list: the discussion's own summary, how many people marked answers in it Useful, and whether anyone
 * but its starter has spoken in it. `usefulCount` is the only count of Useful marks any answer carries: it sits on a
 * topic of the list and on nothing a message's author reads.
 */
export const RoomTopicItemSchema = RoomDiscussionSummarySchema.extend({
  usefulCount: Counter,
  answered: z.boolean(),
});
export type RoomTopicItem = z.infer<typeof RoomTopicItemSchema>;
export const RoomTopicsSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    sort: RoomTopicSortSchema,
    canPost: z.boolean(),
    topics: z.array(RoomTopicItemSchema).max(DISCUSSIONS_LISTED_MAX),
  }),
]);
