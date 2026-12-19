import { checkCopiedBytes, checkProbedMedia } from '../../domain/cutroom-v2/check.js';
import { findingsOf, isHold } from './evaluate.js';
import type { AttemptRecord, CutroomV2Ports } from './ports.js';

export type ImportResult =
  | { readonly kind: 'imported'; readonly attempt: AttemptRecord; readonly copied: boolean }
  /** Not now: nothing was decided, run the command again. */
  | { readonly kind: 'held'; readonly code: string }
  /** For good: the result or the file will not do. Nothing was kept. */
  | { readonly kind: 'refused'; readonly code: string; readonly codes: readonly string[] };

/**
 * Copies the selected cut of a finished job into this world's media store, over HTTP, hashing as it goes. The size and hash must equal
 * what the result says, and ffprobe must find the Reel profile (D-470); only then is the file installed under its hash and recorded.
 * Findings of the result itself refuse before anything is downloaded. No transaction is open while the file is copied or probed.
 *
 * Authority: an operator in dev, stage, ci or local. Effects: one file in the media store, one `media_objects` row and the attempt's
 * media columns. Retry: safe at any point; a recorded copy is never fetched again, and a refused one stays refused.
 */
export async function importCut(ports: CutroomV2Ports, attemptId: string): Promise<ImportResult> {
  const attempt = await ports.ledger.readAttempt(attemptId);
  if (attempt === undefined) return { kind: 'refused', code: 'no_attempt', codes: ['no_attempt'] };
  const order = await ports.ledger.readOrder(attempt.orderId);
  if (order === undefined || attempt.result === null || attempt.jobId === null)
    return { kind: 'refused', code: 'no_result', codes: ['no_result'] };
  const { result } = attempt;
  const findings = findingsOf(order, attempt, ports.publishUnapproved);
  if (findings.length > 0) {
    await ports.ledger.recordPublishCode(attempt.id, findings[0]!);
    return { kind: 'refused', code: findings[0]!, codes: findings };
  }
  if (attempt.media !== null) return { kind: 'imported', attempt, copied: false };
  // A refusal for good is not tried again; a hold is.
  if (attempt.publishCode !== null && !isHold(attempt.publishCode))
    return { kind: 'refused', code: attempt.publishCode, codes: [attempt.publishCode] };
  const stream = await ports.client.openMp4(attempt.jobId);
  if (stream.kind !== 'found') {
    const code = stream.kind === 'absent' ? 'mp4_absent' : 'engine_unreachable';
    await ports.ledger.recordPublishCode(attempt.id, code);
    return { kind: 'held', code };
  }
  const installed = await ports.media.install(stream.value, {
    checkBytes: (copied) => checkCopiedBytes(result, copied),
    checkProfile: (probe) => checkProbedMedia(result, probe),
  });
  if (installed.kind === 'refused') {
    await ports.ledger.recordPublishCode(attempt.id, installed.codes[0]!);
    return { kind: 'refused', code: installed.codes[0]!, codes: installed.codes };
  }
  if (installed.kind === 'unreadable') {
    await ports.ledger.recordPublishCode(attempt.id, 'media_unreadable');
    return { kind: 'held', code: 'media_unreadable' };
  }
  const recorded = await ports.ledger.recordMedia(attempt.id, installed.media);
  const stored = recorded ?? (await ports.ledger.readAttempt(attempt.id));
  return stored?.media === null || stored?.media === undefined
    ? { kind: 'held', code: 'attempt_conflict' }
    : { kind: 'imported', attempt: stored, copied: recorded !== undefined };
}
