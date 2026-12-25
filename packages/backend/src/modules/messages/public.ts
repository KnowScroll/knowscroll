/**
 * What Talk (`social`) and idea rooms (`rooms`) share for their conversations: which message a reply may answer, how
 * a reaction changes, how reactions and quotes are read for a page of messages, how an `@mention` in a text is
 * found and checked against who may be named, and how a snippet and the episodes of a root are read. Each module
 * supplies its own reads and stores over its own tables; this module has no tables, adapters or Nest providers.
 */
export { resolveReplyTarget } from './application/replies.js';
export { planReaction } from './application/reactions.js';
export { extrasOf, readExtras } from './application/extras.js';
export type { MessageExtras } from './application/extras.js';
export type {
  ExtrasStore,
  MessageRef,
  QuoteRow,
  ReactionKey,
  ReactionRow,
  ReactionStore,
} from './application/ports.js';
export {
  MAX_STORED_MENTIONS,
  namesToResolve,
  parseMentions,
  resolveMentions,
  withoutMentions,
} from './domain/mentions.js';
export type { ResolvedMention } from './domain/mentions.js';
export { contentKey } from './domain/content-key.js';
export { sequenceEpisodes, type Episodes } from './application/sequence-episodes.js';
export { openedAnchor } from './application/opened-anchor.js';
export { gateSnippetAnchors } from './application/snippet-audience.js';
export { snippetOf } from './snippet-row.js';
