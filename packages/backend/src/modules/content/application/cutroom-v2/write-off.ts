import { summaryOf, type AttemptSummary } from './follow.js';
import type { CutroomV2Ports } from './ports.js';

export type WriteOffResult =
  | { readonly kind: 'refused'; readonly code: 'no_attempt' | 'not_unknown' | 'reason_missing' }
  | { readonly kind: 'written_off'; readonly attempt: AttemptSummary };

/**
 * Records that an attempt whose request may have been sent, and for which cutroom-v2 has no job, is let go. It proves nothing about
 * the engine: the reason and who gave it are kept (`cli:<name>`), and nothing is sent or deleted. Only an `unknown` attempt can be
 * written off; a repeat of the command changes nothing.
 */
export function makeWriteOff(ports: CutroomV2Ports) {
  return async (command: { readonly attemptId: string; readonly reason: string }): Promise<WriteOffResult> => {
    if (command.reason.trim() === '') return { kind: 'refused', code: 'reason_missing' };
    const attempt = await ports.ledger.readAttempt(command.attemptId);
    if (attempt === undefined) return { kind: 'refused', code: 'no_attempt' };
    if (attempt.state !== 'unknown') return { kind: 'refused', code: 'not_unknown' };
    const written = await ports.ledger.advance(attempt.id, { kind: 'written_off', reason: command.reason });
    return written === undefined
      ? { kind: 'refused', code: 'not_unknown' }
      : { kind: 'written_off', attempt: summaryOf(written) };
  };
}
