import type { ProductionSubject } from './subject.js';

/** The receipt code a job records when its Scroll was stored held for review instead of served (D-138). */
export const HELD_FOR_REVIEW_CODE = 'held_for_review';

/**
 * Whether a produced Scroll goes through the operator review gate (D-138): a recipe's does, whoever sent the job, because the rule is applied
 * where the revision is stored. A Scroll ordered from code belongs to one person and never did. Pure.
 */
export const isHeldForReview = (subject: Pick<ProductionSubject, 'attribution'>): boolean =>
  subject.attribution === 'library';
