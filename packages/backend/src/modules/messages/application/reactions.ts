import { MAX_REACTION_KINDS, type MessageReactionKind } from '@knowscroll/contracts';
import { isRealReaction } from '../domain/reaction-kind.js';
import type { ReactionStore } from './ports.js';

export type ReactionPlan =
  /** Whether the wanted state differs from the current one, and the write that gets there. */
  { readonly kind: 'ok'; readonly changed: boolean; apply(): Promise<void> } | { readonly kind: 'unavailable' };

/**
 * Plans one reaction change under the scope's lock. A message that is not in this scope, or was removed, is
 * `unavailable`, and so are an emoji there is not and a reaction that would be one too many (D-516): the app offers neither. A reaction already in the wanted state changes nothing, so a repeat (a retry, a second tap,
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
  if (!isRealReaction(input.kind)) return { kind: 'unavailable' };
  const target = await store.messageRef(lock, input.scopeId, input.messageId);
  if (target === undefined || target.removed) return { kind: 'unavailable' };
  const reaction = {
    scopeId: input.scopeId,
    sequence: target.sequence,
    accountId: input.accountId,
    kind: input.kind,
  };
  const held = await store.hasReaction(lock, reaction);
  if (input.present && !held) {
    const kinds = await store.kindsOn(lock, input.scopeId, target.sequence);
    if (kinds.length >= MAX_REACTION_KINDS && !kinds.includes(input.kind)) return { kind: 'unavailable' };
  }
  return {
    kind: 'ok',
    changed: held !== input.present,
    apply: () => store.setReaction(lock, { ...reaction, present: input.present, now: input.now }),
  };
}
