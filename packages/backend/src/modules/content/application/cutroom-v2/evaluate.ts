import { checkClaimedMedia, checkResult } from '../../domain/cutroom-v2/check.js';
import type { AttemptRecord, OrderRecord } from './ports.js';

/**
 * Codes that mean "not now": something outside the record can change, so a later command tries again. Every other publish code is a
 * refusal for good: the result is cutroom-v2's own statement and the file is the file it served.
 */
const HOLDS: ReadonlySet<string> = new Set([
  'engine_unreachable',
  'mp4_absent',
  'media_unreadable',
  'twin_changed',
  'twin_missing',
  'recipe_unknown',
]);
export const isHold = (code: string): boolean => HOLDS.has(code);

/**
 * Findings of the stored result against what was asked and what the engine says of the file; the first is the code recorded. Pure.
 * `publishUnapproved` is the world's switch (D-517): the engine's own verdict (not approved, blocking fails) is then not a finding.
 */
export function findingsOf(order: OrderRecord, attempt: AttemptRecord, publishUnapproved = false): readonly string[] {
  const { result } = attempt;
  if (result === null || attempt.jobId === null) return ['no_result'];
  return [
    ...checkClaimedMedia(result),
    ...checkResult(result, {
      jobId: attempt.jobId,
      requestId: attempt.requestId,
      research: order.research,
      suppliedFacts: order.facts,
      fixture: attempt.fixture,
      publishUnapproved,
    }),
  ];
}
