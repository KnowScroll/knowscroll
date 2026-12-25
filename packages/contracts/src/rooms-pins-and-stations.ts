import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { RoomSkySchema } from './room-sky.js';
import { Command, Read, Receipt, ScopedRead } from './rooms-wire.js';
import { RoomSummarySchema } from './rooms-kinds-and-summaries.js';

// --- Pins -----------------------------------------------------------------------------------

/** Pins a discussion at the top of the room, or lets it go. A pin changes nobody's universe, player or evidence. */
export const PinDiscussionSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  pinned: z.boolean(),
});
export const DiscussionPinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('discussion.pin'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  pinned: z.boolean(),
});
/** Removes a message from view, or restores it. The message keeps its place and number. */
// --- Stations on the map --------------------------------------------------------------------

/**
 * The room stations of the caller's own map (U01, U02): an engine room the caller is in, whose topic is a system (or a planet)
 * the caller's Geography has established, placed beside that place. A placement is personal (the same
 * room can sit beside different places on different maps) and is not membership: it exists because
 * the person's own map holds the topic, and it says nothing about who is in the room. No answer
 * counts members or shows who is online. A room the caller is not in has no station: nobody is told it is there.
 */
export const ReadRoomStationsSchema = z.strictObject({ ...Read });
export const RoomStationSchema = z.strictObject({
  room: RoomSummarySchema,
  /** The caller's own objects the station sits beside: always a system, and the planet when the topic is one. */
  placement: z.strictObject({ systemId: UuidSchema, planetId: UuidSchema.optional() }),
  /**
   * The room's sky, for a member of the room (D-174): stars lit, whether a constellation is finished and
   * its name. Room-level facts that name no person; an outsider's station carries none.
   */
  sky: RoomSkySchema.optional(),
  /**
   * What is on in the room (D-178, D-268), for a member: a Reel watched together. The station says so on their
   * map. A room's activity is not shown to people who have not joined it. Names no person and no number.
   */
  live: z.enum(['reel']).optional(),
});
export type RoomStation = z.infer<typeof RoomStationSchema>;
export const RoomStationsSchema = z.strictObject({
  ...ScopedRead,
  status: z.literal('ready'),
  stations: z.array(RoomStationSchema).max(100),
});
