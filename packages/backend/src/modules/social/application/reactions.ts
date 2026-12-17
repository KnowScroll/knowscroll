import type { MessageReactionKind } from '@knowscroll/contracts';
import {
  planReaction as planSharedReaction,
  resolveReplyTarget as resolveSharedReplyTarget,
  type ReactionStore,
} from '../../messages/public.js';
import type { ConversationStore } from './conversation-ports.js';
import { refuse, type Result, type SharedLock } from './ports.js';

/** What a reaction command will do: whether the wanted state differs from the current one, and the write. */
export interface ReactionPlan {
  readonly changed: boolean;
  apply(): Promise<void>;
}

/** Talk's store as the shared rules see it: the scope is the conversation. */
const asReactionStore = (store: ConversationStore): ReactionStore<SharedLock> => ({
  messageRef: (lock, scopeId, messageId) => store.messageRef(lock, scopeId, messageId),
  hasReaction: (lock, { scopeId, ...reaction }) => store.hasReaction(lock, { conversationId: scopeId, ...reaction }),
  kindsOn: (lock, scopeId, sequence) => store.kindsOn(lock, scopeId, sequence),
  setReaction: (lock, { scopeId, ...reaction }) => store.setReaction(lock, { conversationId: scopeId, ...reaction }),
});

/**
 * The message a reply answers (the shared rule, `messages/application/replies.ts`): a message of the same
 * conversation that is not a tombstone. Every refusal is the same `unavailable`.
 */
export async function resolveReplyTarget(
  store: ConversationStore,
  lock: SharedLock,
  conversationId: string,
  replyTo: string | undefined,
): Promise<Result<number | undefined>> {
  const target = await resolveSharedReplyTarget(asReactionStore(store), lock, conversationId, replyTo);
  return target.kind === 'ok' ? { kind: 'ok', value: target.sequence } : refuse('unavailable');
}

/**
 * Plans one reaction change under the conversation's lock (the shared rule, `messages/application/reactions.ts`).
 * A message that is not in this conversation, or was removed, is `unavailable`; a reaction already in the
 * wanted state changes nothing.
 */
export async function planReaction(
  store: ConversationStore,
  lock: SharedLock,
  input: {
    readonly conversationId: string;
    readonly messageId: string;
    readonly accountId: string;
    readonly kind: MessageReactionKind;
    readonly present: boolean;
    readonly now: Date;
  },
): Promise<Result<ReactionPlan>> {
  const { conversationId, ...rest } = input;
  const plan = await planSharedReaction(asReactionStore(store), lock, { scopeId: conversationId, ...rest });
  if (plan.kind === 'unavailable') return refuse('unavailable');
  return { kind: 'ok', value: { changed: plan.changed, apply: () => plan.apply() } };
}
