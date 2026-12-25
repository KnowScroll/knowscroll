import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { CommandIdSchema, UuidSchema } from './ids.js';
import { RoomIdentitySchema } from './room-identity.js';
import { PublicPersonRefSchema } from './sharing.js';
import { Command, Counter, Read, Receipt, RoomName, ScopedRead, Version } from './rooms-wire.js';

// --- Invite links ---------------------------------------------------------------------------

/** The most faces a link's preview shows: the people already inside, whom the holder may know. */
export const ROOM_LINK_FACES_MAX = 3;
/**
 * A private room's invite link secret. A bearer capability: only sensitive JSON input and the one answer that first makes it may carry it,
 * and nothing may log it, put it in a path, a queue, a notice or an ordinary receipt. Only its SHA-256 is stored.
 */
export const RoomLinkTokenSchema = z.string().regex(/^ksri_[A-Za-z0-9_-]{43}$/);
/**
 * A member makes the room's invite link (any member while invites are on, the maker always). It replaces the link there was, which
 * stops working at once. The link lasts `KS_ROOMS_INVITE_LINK_DAYS` (seven by default).
 */
export const CreateRoomLinkSchema = z.strictObject({ ...Command, roomId: UuidSchema });
/** What is kept of making a link: which link and until when, never the secret. */
export const RoomLinkAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-create'),
  roomId: UuidSchema,
  linkId: UuidSchema,
  expiresAt: z.iso.datetime(),
});
/**
 * Only the acceptance is durable. The first answer delivers the secret, once: the same command again, or a later read, never does,
 * so a lost answer means taking the link back and making a new one, never a second copy of the old secret.
 */
export const CreateRoomLinkResultSchema = z
  .strictObject({
    acceptance: RoomLinkAcceptanceSchema,
    delivery: z.discriminatedUnion('status', [
      z.strictObject({ status: z.literal('available'), token: RoomLinkTokenSchema }),
      z.strictObject({ status: z.literal('unavailable') }),
    ]),
  })
  .refine((result) => !result.acceptance.replayed || result.delivery.status === 'unavailable');
/** The maker, or the member who made the link, takes the room's active link back. It stops working at once. */
export const RevokeRoomLinkSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomLinkRevocationSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-revoke'),
  roomId: UuidSchema,
});
/** What the page of a link reads before the holder decides. The secret goes in the body, never in a path. */
export const ResolveRoomLinkSchema = z.strictObject({ ...Read, token: RoomLinkTokenSchema });
/**
 * What a valid link shows its holder: the room's name and look, the person who made the link, up to three people already inside and how
 * many are. Every other case (no such link, one that ended or ran out, a room that is gone, a person the holder blocked or who blocked
 * them, a holder who was removed) is the same `unavailable`, so the answer cannot be used to find out which links exist. It names no
 * room ID: the holder has joined nothing yet.
 */
export const RoomLinkPreviewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('available'),
    name: RoomName,
    identity: RoomIdentitySchema,
    /** Who made the link: "<maker> invited you". */
    maker: PublicPersonRefSchema,
    faces: z.array(PublicPersonRefSchema).max(ROOM_LINK_FACES_MAX),
    memberCount: Counter,
  }),
]);
export type RoomLinkPreview = z.infer<typeof RoomLinkPreviewSchema>;
/**
 * Joins a private room with a link's secret. Joining also sends the person who made the link a friend request when the two are not
 * friends and nothing stands between them. A person who is a member already, or who made the link, is accepted and nothing changes.
 */
export const JoinRoomByLinkSchema = z.strictObject({ ...Command, token: RoomLinkTokenSchema });
export const RoomLinkJoinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-join'),
  roomId: UuidSchema,
  /** False when the person was in the room already (or made the link): nothing changed. */
  joined: z.boolean(),
});
/**
 * A person who holds a real link is told exactly why it did not let them in: it ran out, it was taken back, or the room is full.
 * Nothing else is said (a block, a removal, a deleted room and a person with no sharing profile are the closed problem `unavailable`).
 * Nothing was written.
 */
export const RoomLinkJoinRefusalSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  outcome: z.literal('refused'),
  reason: z.enum(['link_expired', 'link_revoked', 'room_full']),
});
export const JoinRoomByLinkResultSchema = z.discriminatedUnion('outcome', [
  RoomLinkJoinAcceptanceSchema,
  RoomLinkJoinRefusalSchema,
]);
export type JoinRoomByLinkResult = z.infer<typeof JoinRoomByLinkResultSchema>;
