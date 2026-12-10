import type { ReelAttemptItem, ReelOrderItem } from '@knowscroll/contracts';

/** The address of a published Reel. */
export const reelHref = (assetId: string): string => `/reel/${assetId}`;

/** A closed code, as words: `not_approved` reads "not approved". */
export const codeWords = (code: string): string => code.replaceAll('_', ' ');

/** `2026-12-01T09:00:00.000Z` as `2026-12-01 09:00 UTC`. */
export const when = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

export const dollars = (value: number): string => `$${value.toFixed(2)}`;

/** What the verdict said, in one phrase. */
export function approvedWords(approved: boolean | null): string {
  if (approved === null) return 'verdict: none yet';
  return approved ? 'verdict: approved' : 'verdict: not approved';
}

/** The lines of one attempt, each a whole fact; a code is shown only when it exists. */
export function attemptLines(attempt: ReelAttemptItem): readonly string[] {
  return [
    `take ${String(attempt.take)} · ${attempt.origin === 'adopted' ? 'adopted test cut' : 'sent'} · ${codeWords(attempt.state)}${attempt.jobStatus === null ? '' : ` · job ${attempt.jobStatus}`}`,
    [
      approvedWords(attempt.approved),
      attempt.selectedCut === null ? null : `cut ${String(attempt.selectedCut)} selected`,
      attempt.costUsd === null ? 'cost not known' : `cost ${dollars(attempt.costUsd)}`,
    ]
      .filter((part) => part !== null)
      .join(' · '),
    [
      attempt.outcomeCode === null ? null : `outcome: ${codeWords(attempt.outcomeCode)}`,
      attempt.publishCode === null ? null : `publish: ${codeWords(attempt.publishCode)}`,
      attempt.coverageCode === null ? null : `coverage: ${codeWords(attempt.coverageCode)}`,
    ]
      .filter((part) => part !== null)
      .join(' · '),
    `reserved ${when(attempt.reservedAt)}${attempt.finishedAt === null ? '' : ` · finished ${when(attempt.finishedAt)}`}`,
  ].filter((line) => line !== '');
}

/** The order's own line: its recipe is the heading; this says what it was made from. */
export function orderLine(order: ReelOrderItem): string {
  return [
    order.twinTitle ?? 'no twin Scroll',
    order.research ? 'with research' : 'no research',
    order.fixture ? 'fixture order' : null,
    `ordered ${when(order.createdAt)}`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}
