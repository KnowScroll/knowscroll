import { z } from 'zod';
import { UuidSchema } from './ids.js';
import { MessageReactionKindSchema } from './message-reactions.js';
import { Command, Receipt } from './rooms-wire.js';

/**
 * Marks a message Useful, or takes the mark back (R3 B2). One mark per member per message, never on one's own message,
 * and there is no downvote. The same value again is accepted. It is conversation, never evidence.
 */
export const MarkUsefulSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  useful: z.boolean(),
});
export const UsefulAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('message.useful'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  useful: z.boolean(),
  /** This mark earned the room a star, so the message now carries one (D-346). Absent otherwise, and on a replay. */
  star: z.literal(true).optional(),
});
/**
 * Puts one reaction on a message of a discussion, or takes it off. The wanted state is the command, so a
 * repeat is accepted without a change. Only people react, and a member needs the standing to send. Conversation, never evidence.
 */
export const ReactToRoomMessageSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  kind: MessageReactionKindSchema,
  present: z.boolean(),
});
export const RoomReactionAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('message.react'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  kind: MessageReactionKindSchema,
  present: z.boolean(),
  /** False when the reaction was already in the wanted state. */
  changed: z.boolean(),
});
