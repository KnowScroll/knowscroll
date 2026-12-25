import { OwnReadReceiptsSchema, ReadReceiptsAcceptanceSchema, SetReadReceiptsSchema } from '@knowscroll/contracts';
import { makeReadOwnSwitch, makeSetOwnSwitch, type OwnSwitch } from './own-switch.js';
import type { SocialPorts } from './ports.js';

/**
 * The caller's own SEEN switch (D-066, D-150). It is on until the caller turns it off. The read position itself is not
 * touched by it: it keeps moving for the caller's own unread dot. The other person's screen follows at its next read,
 * because a conversation read decides each time whether both people share.
 */
const seen = {
  operation: 'social.read-receipts-set',
  command: SetReadReceiptsSchema,
  expectedRevision: (command) => command.expectedReadReceiptsRevision,
  held: (settings) => ({ shared: settings.shareReadState, revision: settings.readStateRevision }),
  changed: (settings, next) => ({ ...settings, shareReadState: next.shared, readStateRevision: next.revision }),
  own: (envelope, held) =>
    OwnReadReceiptsSchema.parse({ ...envelope, readReceiptsRevision: held.revision, shared: held.shared }),
  accepted: (answer, revisions) =>
    ReadReceiptsAcceptanceSchema.parse({
      ...answer,
      ...(revisions === undefined
        ? {}
        : {
            operation: 'read-receipts.set',
            baseReadReceiptsRevision: revisions.base,
            acceptedReadReceiptsRevision: revisions.accepted,
          }),
    }),
} satisfies OwnSwitch<
  ReturnType<typeof SetReadReceiptsSchema.parse>,
  ReturnType<typeof OwnReadReceiptsSchema.parse>,
  ReturnType<typeof ReadReceiptsAcceptanceSchema.parse>
>;

export const makeReadOwnReadReceipts = (p: SocialPorts) => makeReadOwnSwitch(p, seen);
export const makeSetReadReceipts = (p: SocialPorts) => makeSetOwnSwitch(p, seen);
