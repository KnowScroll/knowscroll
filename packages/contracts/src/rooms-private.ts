import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { RoomKitDraftSchema } from './room-identity.js';
import { Command, Receipt } from './rooms-wire.js';
import { isPublicLabel } from './sharing.js';

// --- Private rooms --------------------------------------------------------------------------

/** What `KS_ROOMS_PRIVATE_MAX_MEMBERS` is when a world sets nothing: the most people one private room holds. */
export const ROOM_PRIVATE_MEMBERS_DEFAULT = 20;
/** The highest a world may set `KS_ROOMS_PRIVATE_MAX_MEMBERS` to. */
export const ROOM_PRIVATE_MEMBERS_MAX = 100;
/** What `KS_ROOMS_PRIVATE_PER_MAKER` is when a world sets nothing: the most private rooms one person may make. */
export const ROOM_PRIVATE_PER_MAKER_DEFAULT = 5;
/** The highest a world may set `KS_ROOMS_PRIVATE_PER_MAKER` to. */
export const ROOM_PRIVATE_PER_MAKER_MAX = 50;
/** A private room's name: anything of one to eighty characters once trimmed, but no control characters. */
const PrivateRoomName = z.string().trim().min(1).max(80).refine(isPublicLabel);
/**
 * A private room's look: a kit of the closed vocabulary. Its palette must read (the same contrast rule as every room), and the
 * server refuses a palette that does not. The two residents' skins are part of a kit and are never shown in a private room.
 */
const PrivateRoomLook = RoomKitDraftSchema;
/**
 * Makes a private room for friends: the caller becomes its maker and its first member, the named friends are invited (each must
 * be a current friend of the caller), and the room starts with an empty General. No topic and no AI. A person may make a limited
 * number of rooms (`limit_reached` is the refusal), and a room holds a limited number of people.
 */
export const CreatePrivateRoomSchema = z.strictObject({
  ...Command,
  name: PrivateRoomName,
  look: PrivateRoomLook,
  friendPersonIds: z
    .array(UuidSchema)
    .max(ROOM_PRIVATE_MEMBERS_MAX - 1)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const PrivateRoomCreationSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.create-private'),
  roomId: UuidSchema,
});
/** The maker renames the room. */
export const RenameRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema, name: PrivateRoomName });
export const RoomRenameAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.rename'),
  roomId: UuidSchema,
});
/** The maker changes the room's look. */
export const SetRoomLookSchema = z.strictObject({ ...Command, roomId: UuidSchema, look: PrivateRoomLook });
export const RoomLookAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.look'),
  roomId: UuidSchema,
});
/** The maker turns invitations by other members on or off. The same value again is accepted. */
export const SetInvitesOpenSchema = z.strictObject({ ...Command, roomId: UuidSchema, open: z.boolean() });
export const RoomInvitesOpenAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.invites-open'),
  roomId: UuidSchema,
  open: z.boolean(),
});
/** The maker removes a person from the room. They can read nothing more and cannot join again, by invitation or by link. */
export const RemoveRoomMemberSchema = z.strictObject({ ...Command, roomId: UuidSchema, personId: UuidSchema });
export const RoomMemberRemovalAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.remove-member'),
  roomId: UuidSchema,
});
/**
 * The maker deletes the room. It disappears for every member at once; a background job then deletes its rows. The same command
 * again is accepted while the room is there to answer it, and a second delete of a room that has gone is `unavailable`.
 */
export const DeleteRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomDeletionAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.delete'),
  roomId: UuidSchema,
});
