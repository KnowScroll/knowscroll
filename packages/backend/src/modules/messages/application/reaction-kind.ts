import { MESSAGE_REACTION_KINDS, type MessageReactionKind } from '@knowscroll/contracts';

const FIVE: ReadonlySet<string> = new Set(MESSAGE_REACTION_KINDS);
/** Every emoji of the world's own set that this Node knows. Made from text, because the `v` flag is newer than our build target. */
const EXISTS = new RegExp(String.raw`^\p{RGI_Emoji}$`, 'v');

/** One of the five drawn reactions of D-147. */
export const isOneOfTheFive = (kind: MessageReactionKind): boolean => FIVE.has(kind);

/**
 * Whether a reaction of the right shape (`MessageReactionKindSchema`) is also one there is (D-516). The shape lets in two
 * flag letters that are no country's, or emoji joined at will, which would be a way to write words.
 */
export const isRealReaction = (kind: MessageReactionKind): boolean =>
  isOneOfTheFive(kind) || kind.startsWith(':') || EXISTS.test(kind);
