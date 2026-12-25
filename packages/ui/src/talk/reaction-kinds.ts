import { useEmoji } from '../emoji/emoji-setting';

/**
 * The five reactions that the app draws itself, in the order the bar and the pills show them. The set is the wire's
 * (`MESSAGE_REACTION_KINDS` in the contracts); this package has no dependency on them, so the two
 * lists are kept equal by a test in the client.
 */
export const REACTION_KINDS = ['spark', 'mind_blown', 'ha', 'heart', 'question'] as const;
type DrawnReaction = (typeof REACTION_KINDS)[number];

/** One of the five, or any other emoji as a message holds it: its own character, or a party emoji's code (D-516). */
export type ReactionKind = string;

/** The words a person and a screen reader use for each of the five (T3 kit: Spark, Mind blown, Ha, Heart, Question). */
export const REACTION_LABELS: Readonly<Record<DrawnReaction, string>> = {
  spark: 'Spark',
  mind_blown: 'Mind blown',
  ha: 'Ha',
  heart: 'Heart',
  question: 'Question',
};

export const isDrawnReaction = (kind: ReactionKind): kind is DrawnReaction =>
  (REACTION_KINDS as readonly string[]).includes(kind);

/** What a reaction is called. A screen reader has its own name for an emoji, so that one is said as it is. */
export function useReactionName(): (kind: ReactionKind) => string {
  const { say } = useEmoji();
  return (kind) => (isDrawnReaction(kind) ? REACTION_LABELS[kind] : say(kind));
}
