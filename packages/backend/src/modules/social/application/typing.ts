import {
  OwnTypingSchema,
  SetTypingSchema,
  TypingAcceptanceSchema,
  type DirectConversationRef,
} from '@knowscroll/contracts';
import type { PersonalAuthority } from '../../identity/public.js';
import { mayTellTyping } from '../domain/conversations.js';
import { enterConversation } from './conversation-gate.js';
import type { ConversationPorts } from './conversation-ports.js';
import { makeReadOwnSwitch, makeSetOwnSwitch, type OwnSwitch } from './own-switch.js';
import type { SocialPorts } from './ports.js';
import { stands, switchesOf } from './seen.js';

/** The caller's own typing switch (D-507). It is on until the caller turns it off. */
const typing = {
  operation: 'social.typing-set',
  command: SetTypingSchema,
  expectedRevision: (command) => command.expectedTypingRevision,
  held: (settings) => ({ shared: settings.shareTyping, revision: settings.typingRevision }),
  changed: (settings, next) => ({ ...settings, shareTyping: next.shared, typingRevision: next.revision }),
  own: (envelope, held) => OwnTypingSchema.parse({ ...envelope, typingRevision: held.revision, shared: held.shared }),
  accepted: (answer, revisions) =>
    TypingAcceptanceSchema.parse({
      ...answer,
      ...(revisions === undefined
        ? {}
        : {
            operation: 'typing.set',
            baseTypingRevision: revisions.base,
            acceptedTypingRevision: revisions.accepted,
          }),
    }),
} satisfies OwnSwitch<
  ReturnType<typeof SetTypingSchema.parse>,
  ReturnType<typeof OwnTypingSchema.parse>,
  ReturnType<typeof TypingAcceptanceSchema.parse>
>;

export const makeReadOwnTyping = (p: SocialPorts) => makeReadOwnSwitch(p, typing);
export const makeSetTyping = (p: SocialPorts) => makeSetOwnSwitch(p, typing);

/**
 * The caller is writing in a direct conversation: tells the other person, if they may be told (D-507).
 *
 * Authority: the caller enters the conversation exactly as a read does, so a stranger, a blocked or ended friendship, a
 * person who left and a stale reference all end here. Then both people's switches are read under the pair lock. With any
 * of it missing nothing is sent, and the caller is never told which it was: there is no answer at all.
 * Effects: one live signal to the other person's own universe, sent when the transaction commits. No row, no receipt, no
 * inbox revision, no log line and no evidence, so nothing remembers that anybody was typing.
 * Retry: none. A signal that is lost is followed by the next one while the person goes on writing.
 */
export function makeTellTyping(p: ConversationPorts) {
  return async (authority: PersonalAuthority, conversation: DirectConversationRef): Promise<void> => {
    await p.withScope(authority, async (scope) => {
      const entered = await enterConversation(p, scope, conversation);
      if (entered?.lock === undefined || entered.peerAccess === undefined) return;
      const switches = await switchesOf(p, entered, (settings) => settings.shareTyping);
      if (switches === undefined || !mayTellTyping({ standing: stands(entered), ...switches })) return;
      await p.tellTyping(entered.lock, {
        universeId: entered.peerAccess.universeId,
        conversationId: conversation.conversationId,
      });
    });
  };
}
