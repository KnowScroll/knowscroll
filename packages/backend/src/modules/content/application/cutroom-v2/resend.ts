import { summaryOf } from './follow.js';
import { settlePost, type OrderResult } from './order.js';
import type { CutroomV2Ports } from './ports.js';

/**
 * Sends the stored bytes of an unknown attempt again, under the same request id (D-473). Only after a lookup by that request id has
 * just answered "not found": if cutroom-v2 has the job, it is adopted instead and nothing is sent. Because the bytes and the request
 * id are the first ones, an engine that did receive the first POST answers with its job and queues nothing. A refused resend leaves
 * the attempt unknown; write it off if it should be let go. A new take is a new order.
 */
export function makeResend(ports: CutroomV2Ports) {
  return async (command: { readonly attemptId: string }): Promise<OrderResult> => {
    const attempt = await ports.ledger.readAttempt(command.attemptId);
    if (attempt === undefined || attempt.origin !== 'sent') return { kind: 'refused', code: 'no_attempt' };
    if (attempt.state !== 'unknown') return { kind: 'refused', code: 'not_unknown', attempt: summaryOf(attempt) };
    if ((await ports.ledger.inFlight(attempt.id)) !== undefined) return { kind: 'refused', code: 'engine_busy' };
    const found = await ports.client.byRequest(attempt.requestId);
    if (found.kind === 'unreachable') return { kind: 'held', attempt: summaryOf(attempt), code: 'engine_unreachable' };
    if (found.kind === 'found') {
      const moved = await ports.ledger.advance(attempt.id, { kind: 'accepted', jobId: found.value.id });
      return moved === undefined
        ? { kind: 'refused', code: 'attempt_conflict', attempt: summaryOf(attempt) }
        : { kind: 'accepted', attempt: summaryOf(moved), orderId: attempt.orderId };
    }
    return settlePost(ports, attempt, await ports.client.order(attempt.requestUtf8), attempt.orderId);
  };
}
