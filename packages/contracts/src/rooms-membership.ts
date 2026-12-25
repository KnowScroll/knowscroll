import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { Command, Receipt, Version } from './rooms-wire.js';
import { RoomAiLevelSchema, RoomNotifySchema } from './rooms-kinds-and-summaries.js';
import { RoomYouSchema } from './rooms-list-and-view-parts.js';

// --- Membership -----------------------------------------------------------------------------

export const JoinRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomJoinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.join'),
  roomId: UuidSchema,
});
export const LeaveRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomLeaveAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.leave'),
  roomId: UuidSchema,
});
/** A member invites a current friend into the room. It names no one else and joins no one by itself. */
export const InviteToRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema, friendPersonId: UuidSchema });
export const RoomInviteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.invite'),
  roomId: UuidSchema,
});
/**
 * Changes the caller's own settings in a room: the AI level, whether their messages are kept out of what AI
 * reads, what they are told about the room inside the app, and that they have read the AI notice. Each field is optional and the same value again is accepted, so a
 * retry or a second tap is harmless. At least one field is required.
 */
export const SetRoomPreferencesSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    aiLevel: RoomAiLevelSchema.optional(),
    keepOut: z.boolean().optional(),
    /** What they want to be told about this room inside the app. */
    notify: RoomNotifySchema.optional(),
    /** Only ever `true`: an acknowledged notice is not taken back. */
    noticeSeen: z.literal(true).optional(),
  })
  .refine(
    (command) =>
      command.aiLevel !== undefined ||
      command.keepOut !== undefined ||
      command.notify !== undefined ||
      command.noticeSeen === true,
  );
export const RoomPreferencesAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.preferences'),
  roomId: UuidSchema,
  you: RoomYouSchema,
});
/**
 * Says whether the caller has the room open (`here`) or has left it (`away`). A device sends `here` when it opens a
 * room and every `ROOM_PRESENCE_BEAT_MS` while the room is visible, and `away` when it closes it; a lease that is
 * not renewed ends on its own after `ROOM_PRESENCE_LEASE_MS`. Not a command: there is no receipt, a repeat changes
 * nothing, and a person who is not a member is told the room is unavailable.
 */
export const SetRoomPresenceSchema = z.strictObject({
  version: Version,
  roomId: UuidSchema,
  state: z.enum(['here', 'away']),
});
export const RoomPresenceAckSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  roomId: UuidSchema,
  state: z.enum(['here', 'away']),
});
/** The member has read their "while you were away"; it is not shown again. The same command again is accepted. */
export const DismissAwaySchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const AwayDismissalSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.away-dismiss'),
  roomId: UuidSchema,
});
