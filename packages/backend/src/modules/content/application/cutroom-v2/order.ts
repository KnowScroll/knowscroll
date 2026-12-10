import { MIN_ORDER_FACTS, requestBytes, requestTextOf, twinFacts } from '../../domain/cutroom-v2/request.js';
import { isHold } from './evaluate.js';
import { summaryOf, type AttemptSummary } from './follow.js';
import type { AttemptRecord, CutroomV2Ports, PostAnswer } from './ports.js';

/** The worlds that may order a Reel: the real engine in dev and stage, the fake in CI, a local engine on a developer's machine. */
const ORDER_WORLDS: readonly string[] = ['dev', 'stage', 'ci', 'local'];

export interface OrderCommand {
  readonly recipeKey: string;
  /** Ask the engine to research instead of writing from the twin's claims (D-465). The Reel is not the twin's and has a unit of its own. */
  readonly research?: boolean;
  readonly template?: string;
}

export type OrderResult =
  | { readonly kind: 'refused'; readonly code: string; readonly attempt?: AttemptSummary }
  /** cutroom-v2 has a job for the request. Follow it. */
  | { readonly kind: 'accepted'; readonly attempt: AttemptSummary; readonly orderId: string }
  /** The answer never came. The request may be running; `follow` looks it up by its request id and nothing is resent. */
  | { readonly kind: 'unknown'; readonly attempt: AttemptSummary; readonly orderId: string; readonly code: string }
  /** The engine could not be reached for the lookup that comes first. Run the command again. */
  | { readonly kind: 'held'; readonly attempt: AttemptSummary; readonly code: string };

/** Whether an attempt still has work in front of it: a request not yet settled, or a finished job not yet published or refused for good. */
export function isOpen(attempt: AttemptRecord): boolean {
  switch (attempt.state) {
    case 'reserved':
    case 'dispatched':
    case 'unknown':
      return true;
    case 'accepted':
      if (attempt.asset !== null) return false;
      if (attempt.jobStatus === null) return true;
      return attempt.result !== null && (attempt.publishCode === null || isHold(attempt.publishCode));
    case 'refused':
    case 'written_off':
      return false;
  }
}

/** Records what the POST answered, on the attempt, and says what the operator sees. */
export async function settlePost(
  ports: CutroomV2Ports,
  attempt: AttemptRecord,
  answer: PostAnswer,
  orderId: string,
): Promise<OrderResult> {
  if (answer.kind === 'accepted') {
    const moved = await ports.ledger.advance(attempt.id, { kind: 'accepted', jobId: answer.jobId });
    return moved === undefined
      ? { kind: 'refused', code: 'attempt_conflict', attempt: summaryOf(attempt) }
      : { kind: 'accepted', attempt: summaryOf(moved), orderId };
  }
  if (answer.kind === 'refused') {
    // Only a first dispatch can become refused; a resend that is refused leaves the attempt unknown for the operator to decide.
    const moved =
      attempt.state === 'dispatched'
        ? await ports.ledger.advance(attempt.id, { kind: 'refused', code: answer.code })
        : undefined;
    return { kind: 'refused', code: answer.code, attempt: summaryOf(moved ?? attempt) };
  }
  const moved =
    attempt.state === 'dispatched'
      ? await ports.ledger.advance(attempt.id, { kind: 'unknown', code: 'no_answer' })
      : attempt;
  return { kind: 'unknown', attempt: summaryOf(moved ?? attempt), orderId, code: 'no_answer' };
}

/**
 * Orders one Reel from cutroom-v2 for a recipe's twin Scroll (D-459, D-464, D-465, D-473). The facts are the twin's claims at its
 * current revision, frozen in the order with the request text. The exact request bytes are committed on the attempt before the one
 * POST; the POST is outside any transaction. Nothing is spent without a request id on record, and a request whose answer never came
 * is `unknown`, never resent here.
 */
export function makeOrder(ports: CutroomV2Ports) {
  return async (command: OrderCommand): Promise<OrderResult> => {
    if (!ORDER_WORLDS.includes(ports.world)) return { kind: 'refused', code: 'world' };
    const research = command.research === true;
    const recipe = await ports.worldFacts.recipeOf(command.recipeKey);
    if (recipe === undefined) return { kind: 'refused', code: 'recipe_unknown' };
    const twin = await ports.worldFacts.twinOf(recipe.assetId);
    if (twin === undefined || twin.explanationUnitId !== recipe.explanationUnitId)
      return { kind: 'refused', code: 'twin_missing' };
    const facts = research ? [] : twinFacts(twin.claims);
    if (!research && facts.length < MIN_ORDER_FACTS) return { kind: 'refused', code: 'too_few_facts' };
    if (!(await ports.client.health())) return { kind: 'refused', code: 'engine_down' };

    const order = await ports.ledger.ensureOrder({
      recipeKey: command.recipeKey,
      twin: { assetId: twin.assetId, revision: twin.revision },
      explanationUnitId: recipe.explanationUnitId,
      topicId: recipe.topicId,
      research,
      facts,
      requestText: requestTextOf(twin),
      fixture: false,
    });
    if (order.fixture) return { kind: 'refused', code: 'order_is_fixture' };

    let attempt = await ports.ledger.latestOfOrder(order.id);
    if (attempt !== undefined && attempt.asset !== null)
      return { kind: 'refused', code: 'already_published', attempt: summaryOf(attempt) };
    // A reserved attempt was never sent (a crash between its two commits): send it, with the bytes it holds.
    if (attempt !== undefined && attempt.state !== 'reserved' && isOpen(attempt))
      return { kind: 'refused', code: 'in_progress', attempt: summaryOf(attempt) };
    if ((await ports.ledger.inFlight(attempt?.state === 'reserved' ? attempt.id : undefined)) !== undefined)
      return { kind: 'refused', code: 'engine_busy' };

    if (attempt === undefined || attempt.state !== 'reserved') {
      // Exactly the next take this guard saw: a second operator who saw the same state reserves the same take and is refused.
      const take = (attempt?.take ?? 0) + 1;
      const requestId = `ks-${ports.world}-${ports.newId().replaceAll('-', '')}`;
      attempt = await ports.ledger.reserve({
        orderId: order.id,
        take,
        requestId,
        requestUtf8: requestBytes({
          requestText: order.requestText,
          facts: order.facts,
          research: order.research,
          requestId,
          template: command.template,
        }),
      });
      if (attempt === undefined) return { kind: 'refused', code: 'attempt_conflict' };
    }
    const dispatched = await ports.ledger.dispatch(attempt.id);
    // The database lets one sent request be in flight; the read above is only the polite answer.
    if (dispatched === 'busy') return { kind: 'refused', code: 'engine_busy', attempt: summaryOf(attempt) };
    if (dispatched === undefined) return { kind: 'refused', code: 'in_progress', attempt: summaryOf(attempt) };
    return settlePost(ports, dispatched, await ports.client.order(dispatched.requestUtf8), order.id);
  };
}
