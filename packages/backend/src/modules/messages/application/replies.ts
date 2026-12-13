import type { MessageRefStore } from './ports.js';

export type ReplyTarget =
  { readonly kind: 'ok'; readonly sequence: number | undefined } | { readonly kind: 'unavailable' };

/**
 * The message a reply answers. It must be a message of the same scope (the store looks the ID up inside it, so
 * another conversation's or discussion's message is simply not found) and not a tombstone or hidden. Every
 * refusal is the same `unavailable`, so nothing is learned about other scopes. No `replyTo` is fine: a plain message.
 */
export async function resolveReplyTarget<L>(
  store: MessageRefStore<L>,
  lock: L,
  scopeId: string,
  replyTo: string | undefined,
): Promise<ReplyTarget> {
  if (replyTo === undefined) return { kind: 'ok', sequence: undefined };
  const target = await store.messageRef(lock, scopeId, replyTo);
  if (target === undefined || target.removed) return { kind: 'unavailable' };
  return { kind: 'ok', sequence: target.sequence };
}
