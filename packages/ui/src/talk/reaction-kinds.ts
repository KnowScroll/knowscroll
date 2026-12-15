/**
 * The five reactions of Talk, in the order the bar and the pills show them. The set is the wire's
 * (`MESSAGE_REACTION_KINDS` in the contracts); this package has no dependency on them, so the two
 * lists are kept equal by a test in the client.
 */
export const REACTION_KINDS = ['spark', 'mind_blown', 'ha', 'heart', 'question'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

/** The words a person and a screen reader use for each reaction (T3 kit: Spark, Mind blown, Ha, Heart, Question). */
export const REACTION_LABELS: Readonly<Record<ReactionKind, string>> = {
  spark: 'Spark',
  mind_blown: 'Mind blown',
  ha: 'Ha',
  heart: 'Heart',
  question: 'Question',
};
