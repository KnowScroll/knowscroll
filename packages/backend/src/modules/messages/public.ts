/**
 * The rules Talk (`social`) and idea rooms (`rooms`) share for messages: which message a reply may answer, how
 * a reaction changes, how reactions and quotes are read for a page of messages, and how an `@mention` in a text is
 * found and checked against who may be named. Each module supplies a store over its own tables; this module has no
 * tables, adapters or Nest providers.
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
