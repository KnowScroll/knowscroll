import type { ReviewRejectResult, ReviewReleaseResult, ReviewShow } from '@knowscroll/contracts';

/** How a line of findings reads: fine, worth knowing, or something to read before deciding. */
export type FindingTone = 'ok' | 'note' | 'attention';

export interface Finding {
  readonly id: 'coverage' | 'topic';
  readonly tone: FindingTone;
  /** Plain words, one or two sentences. */
  readonly text: string;
}

/**
 * What the revision's facts say, in plain words, in the order an operator reads them: coverage, then topic. They inform the read and
 * decide nothing. Pure.
 */
export function findingsOf(review: ReviewShow): readonly Finding[] {
  return [
    review.coverage === 'mapped'
      ? { id: 'coverage', tone: 'ok', text: 'Coverage: mapped, so reading it can form a place in a Universe.' }
      : {
          id: 'coverage',
          tone: 'attention',
          text: 'Coverage: not mapped. A Scroll cannot be released until it is, and the gate will refuse. Map it first with the CLI’s content readmit-coverage.',
        },
    review.topic === null
      ? { id: 'topic', tone: 'note', text: 'Topic: none attributed yet.' }
      : { id: 'topic', tone: 'ok', text: `Topic: ${review.topic}.` },
  ];
}

/** When it was held, to the minute and in UTC, so the same row reads the same wherever it is opened. */
export function heldSince(iso: string): string {
  return `held ${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

/** Why the gate refused a release or a reject, in words an operator can act on. */
export function refusalWords(reason: ReviewReleaseResult['reason'] | ReviewRejectResult['reason']): string {
  switch (reason) {
    case 'coverage_missing':
      return 'It was not released: its coverage is not mapped. Run content readmit-coverage with the CLI, then release it.';
    case 'not_newer_than_served':
      return 'It was not released: readers already have this revision or a newer one.';
    case 'asset_withdrawn':
      return 'It was not released: the Scroll was withdrawn.';
    case 'revision_rejected':
      return 'It was not released: this revision was rejected meanwhile.';
    case 'revision_released':
      return 'It was not rejected: this revision was released meanwhile.';
    case null:
      return 'The gate refused the decision.';
  }
}

/** The chip of a list row and of the folded facts: whether the gate would let it out. */
export function coverageChip(coverage: ReviewShow['coverage']): { readonly text: string; readonly tone: FindingTone } {
  return coverage === 'mapped'
    ? { text: 'Coverage: mapped', tone: 'ok' }
    : { text: 'Coverage: not mapped', tone: 'attention' };
}
