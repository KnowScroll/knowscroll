import type { MessageReactionKind } from '@knowscroll/contracts';
import type { ReactionStore } from './ports.js';

export type ReactionPlan =
  /** Whether the wanted state differs from the current one, and the write that gets there. */
  { readonly kind: 'ok'; readonly changed: boolean; apply(): Promise<void> } | { readonly kind: 'unavailable' };

/**
 * Plans one reaction change under the scope's lock. A message that is not in this scope, or was removed, is
 * `unavailable`. A reaction already in the wanted state changes nothing, so a repeat (a retry, a second tap,
 * another device) is idempotent whatever its command ID.
 */
export async function planReaction<L>(
  store: ReactionStore<L>,
  lock: L,
  input: {
    readonly scopeId: string;
    readonly messageId: string;
    readonly accountId: string;
    readonly kind: MessageReactionKind;
    readonly present: boolean;
    readonly now: Date;
  },
): Promise<ReactionPlan> {
  const target = await store.messageRef(lock, input.scopeId, input.messageId);
  if (target === undefined || target.removed) return { kind: 'unavailable' };
  const reaction = {
    scopeId: input.scopeId,
    sequence: target.sequence,
    accountId: input.accountId,
    kind: input.kind,
  };
  const held = await store.hasReaction(lock, reaction);
  return {
    kind: 'ok',
    changed: held !== input.present,
    apply: () => store.setReaction(lock, { ...reaction, present: input.present, now: input.now }),
  };
}
