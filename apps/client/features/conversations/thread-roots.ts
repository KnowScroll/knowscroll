import type {
  ConversationContentProjection,
  ConversationContentRef,
  ConversationMessage,
  EncounterMetadata,
} from '@knowscroll/contracts';

/** What a chat can turn into a thread: the exact revision of a Reel or Scroll, and how to show it. */
export interface ThreadRoot {
  readonly target: ConversationContentRef;
  readonly metadata: EncounterMetadata;
}

/** The thread a shared card can start: its current revision, or nothing for a withdrawn card. */
export function rootOfCard(card: ConversationContentProjection): ThreadRoot | undefined {
  if (card.status === 'available') return { target: card.target, metadata: card.metadata };
  if (card.status === 'corrected')
    return {
      target: { assetId: card.current.assetId, assetRevision: card.current.assetRevision },
      metadata: card.current.metadata,
    };
  return undefined;
}

/** Everything shared in a chat that a thread can be about: each once, the newest first. */
export function sharedRoots(messages: readonly ConversationMessage[]): readonly ThreadRoot[] {
  const roots = new Map<string, ThreadRoot>();
  for (const message of [...messages].reverse()) {
    if (message.status !== 'available' || message.body.kind !== 'content') continue;
    const root = rootOfCard(message.body.content);
    if (root !== undefined && !roots.has(root.target.assetId)) roots.set(root.target.assetId, root);
  }
  return [...roots.values()];
}
