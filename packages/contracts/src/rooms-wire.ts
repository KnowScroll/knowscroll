/** Building blocks the `rooms-*.ts` files share; `rooms.ts` does not export them. */
import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { CommandIdSchema, UuidSchema } from './ids.js';

export const Version = z.literal('rooms.v1');
export const Revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const Limit = z.number().int().min(1).max(50);
export function isPublicLabel(value: string): boolean {
  return (
    value.trim() === value &&
    [...value].every((character) => {
      const point = character.codePointAt(0)!;
      return point >= 32 && (point < 127 || point > 159);
    })
  );
}
/** A resident's own name, written for its room (D-163): one word of two to sixteen letters. Never a person's: it always comes with the AI label. */
export const ResidentName = z.string().min(1).max(24).refine(isPublicLabel);
export const RoomName = z.string().min(1).max(80).refine(isPublicLabel);
export const DiscussionTitle = z.string().min(1).max(80).refine(isPublicLabel);
export const Read = { version: Version, readId: UuidSchema };
export const ScopedRead = { ...Read, scope: ConversationScopeSchema };
export const Command = { version: Version, commandId: CommandIdSchema };
export const Receipt = {
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  recordedAt: z.iso.datetime(),
  replayed: z.boolean(),
  outcome: z.literal('accepted'),
};
export const continuation = <T extends z.ZodType>(cursor: T) =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('end') }),
    z.strictObject({ kind: z.literal('more'), cursor }),
  ]);
