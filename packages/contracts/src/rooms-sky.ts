import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { RoomNamingSchema, RoomSkySchema, RoomStarSchema } from './room-sky.js';
import { Command, Read, Receipt, ScopedRead } from './rooms-wire.js';

// --- The sky (v3 R-5) ------------------------------------------------------------------------

/** A member reads the room's sky: the stars, the constellation, and the name vote while one is open. */
export const ReadRoomSkySchema = z.strictObject({ ...Read, roomId: UuidSchema });
export const RoomSkyViewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    sky: RoomSkySchema,
    /** The newest stars first: the act and day of each and, for this reader, the moment that earned it (R3 E5). */
    stars: z.array(RoomStarSchema).max(28),
    /** The most stars the room can earn in a day in this world (D-174), so a screen never states a number of its own. */
    starsPerDay: z.number().int().min(1).max(50),
    /** Present while the latest finished constellation has no name. */
    naming: RoomNamingSchema.optional(),
  }),
]);
export type RoomSkyView = z.infer<typeof RoomSkyViewSchema>;
/**
 * A member chooses one of the three names offered for a constellation; they may change it until it closes. The command names
 * the constellation the voter saw (`naming.constellation`), so a tap on a sheet that is out of date, after that constellation
 * was named and the next one opened, is refused instead of counting for another constellation's name at the same place.
 */
export const NameConstellationSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  candidate: z.number().int().min(0).max(2),
});
export const ConstellationVoteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('sky.name'),
  roomId: UuidSchema,
  constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  candidate: z.number().int().min(0).max(2),
});
/** A member votes on a debate's side, and may change it until it closes. */
export const VoteDebateSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  side: z.enum(['a', 'b']),
});
export const DebateVoteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('debate.vote'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  side: z.enum(['a', 'b']),
});
