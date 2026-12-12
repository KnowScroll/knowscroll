import { z } from 'zod';
import {
  ConversationContentProjectionSchema,
  ConversationContentRefSchema,
  ConversationScopeSchema,
} from './conversations.js';
import { CommandIdSchema, UuidSchema } from './ids.js';

/**
 * "Make it a Reel" (Rooms v6 5.7, #966). A member of a room asks for a Reel of a library Scroll that was shared in a discussion of it. If
 * the library already has the Reel it is posted at once and nothing is used up. Otherwise the ask joins the world's one queue in front of
 * cutroom-v2, which makes one Reel at a time, and the Reel (or an honest "could not make this one") lands in the discussion when the
 * engine is done. The three limits of a UTC day are settings of the world, and every refusal a person can act on says which one it was.
 * Nothing here is consumption evidence for anyone.
 */

const Version = z.literal('rooms.v1');
const Receipt = {
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  recordedAt: z.iso.datetime(),
  replayed: z.boolean(),
  outcome: z.literal('accepted'),
};

/**
 * What a Scroll card in a room says about making a Reel of it, as a closed set. A card that no Reel can be made from (no library
 * recipe, a Scroll made to order, a Scroll whose facts are too few) has no such field at all.
 *  - `can_ask`: the member may ask. The library may already hold the Reel, in which case asking posts it at once.
 *  - `unavailable_here`: this world has no Reel maker yet and the library has no Reel of this Scroll: "Reels can't be made here yet".
 *  - `queued`: in the queue, with how many other Reels are ahead (the one being made counts).
 *  - `making`: cutroom-v2 has the job; it takes about 15 to 25 minutes.
 *  - `ready`: the Reel was made (or already existed) and is named here.
 *  - `failed`: the engine made it and the Reel did not pass its check, today (UTC). It counted against the limits, and the recipe is not
 *    made again from rooms until tomorrow. A request that failed before the engine ran used nothing, so the card goes back to `can_ask`
 *    when a new ask would be accepted.
 */
export const RoomReelStateSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('can_ask') }),
  z.strictObject({ state: z.literal('unavailable_here') }),
  z.strictObject({ state: z.literal('queued'), ahead: z.number().int().min(0).max(1_000) }),
  z.strictObject({ state: z.literal('making') }),
  z.strictObject({ state: z.literal('ready'), reel: ConversationContentRefSchema }),
  z.strictObject({ state: z.literal('failed') }),
]);
export type RoomReelState = z.infer<typeof RoomReelStateSchema>;

/**
 * A Reel card or a failure card that the Reel queue posted into a discussion. It has no author: the queue wrote it. `askedBy` names who
 * asked, only while that person still has an account, is still in the room and is not blocked by the reader ("<Name> asked for the
 * Reel"); a card with none says nothing of who asked. A `failed` card names the Scroll and says only whether the engine had run and finished
 * (`engineRan`: "It didn't pass its check") or not ("Nothing was used up"); it carries nothing else about why.
 */
export const RoomReelCardSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('ready'), reel: ConversationContentProjectionSchema }),
  z.strictObject({
    state: z.literal('failed'),
    scroll: ConversationContentProjectionSchema,
    engineRan: z.boolean(),
  }),
]);
export type RoomReelCard = z.infer<typeof RoomReelCardSchema>;

/**
 * A member asks for a Reel of the Scroll shown by one message of a discussion. The same command again is accepted and answered the same
 * way. A message that is not a Scroll card of the library, or that a Reel cannot be made of, is refused as unavailable, as is anyone who
 * is not in the room.
 */
export const RequestRoomReelSchema = z.strictObject({
  version: Version,
  commandId: CommandIdSchema,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  /** The message that shows the Scroll. */
  messageId: UuidSchema,
});
export type RequestRoomReel = z.infer<typeof RequestRoomReelSchema>;

/** Why an ask was turned away. Each is something the person can act on; none queues or posts anything. The three limits come with their size. */
export const RoomReelRefusalSchema = z.enum([
  /** "You've asked for 2 Reels today." */
  'person_limit',
  /** "This room has asked for 3 today." */
  'room_limit',
  /** "Reels are resting today." */
  'world_limit',
  /** "Reels can't be made here yet." */
  'unavailable_here',
  /** "This Reel didn't pass its check today; try again tomorrow." The engine made it earlier today and it was not good enough. */
  'failed_today',
]);
export type RoomReelRefusal = z.infer<typeof RoomReelRefusalSchema>;

const LIMIT_REASONS: readonly string[] = ['person_limit', 'room_limit', 'world_limit'];

/**
 * What the ask came to:
 *  - `posted`: the library already had the Reel; it is in the discussion now and nothing was counted.
 *  - `already_there`: that Reel is already in this discussion; nothing was posted.
 *  - `queued`: the ask is in the queue (or joined the one already there for the same Scroll), `ahead` Reels in front of it.
 *  - `refused`: a limit (with its size, `limit`: the configured number of Reels a person, a room or the world may ask for in a UTC day), a
 *    world with no Reel maker, or a Reel that did not pass its check today. Nothing was queued or posted, so the same ask may be made later
 *    (with a new command).
 */
export const RoomReelAcceptanceSchema = z.discriminatedUnion('result', [
  z.strictObject({
    ...Receipt,
    operation: z.literal('room.reel-request'),
    roomId: UuidSchema,
    discussionId: UuidSchema,
    messageId: UuidSchema,
    result: z.literal('posted'),
  }),
  z.strictObject({
    ...Receipt,
    operation: z.literal('room.reel-request'),
    roomId: UuidSchema,
    discussionId: UuidSchema,
    messageId: UuidSchema,
    result: z.literal('already_there'),
  }),
  z.strictObject({
    ...Receipt,
    operation: z.literal('room.reel-request'),
    roomId: UuidSchema,
    discussionId: UuidSchema,
    messageId: UuidSchema,
    result: z.literal('queued'),
    ahead: z.number().int().min(0).max(1_000),
  }),
  z
    .strictObject({
      ...Receipt,
      operation: z.literal('room.reel-request'),
      roomId: UuidSchema,
      discussionId: UuidSchema,
      messageId: UuidSchema,
      result: z.literal('refused'),
      reason: RoomReelRefusalSchema,
      limit: z.number().int().min(0).max(1_000).optional(),
    })
    .refine((refusal) => LIMIT_REASONS.includes(refusal.reason) === (refusal.limit !== undefined), {
      message: 'a limit refusal carries its size, and no other refusal does',
    }),
]);
export type RoomReelAcceptance = z.infer<typeof RoomReelAcceptanceSchema>;
