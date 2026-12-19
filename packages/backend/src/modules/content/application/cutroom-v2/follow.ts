import { CutroomV2ResultSchema } from '../../domain/cutroom-v2/result.js';
import { findingsOf } from './evaluate.js';
import { importCut, type ImportResult } from './import.js';
import { publishAttempt, type PublishOutcome } from './publish.js';
import type { AttemptRecord, CutroomV2Ports } from './ports.js';

/** What `result` may weigh at most when stored (the column's own limit); a larger answer is not kept. */
const MAX_RESULT_BYTES = 262_144;

export interface FollowCommand {
  readonly recipeKey?: string;
  readonly attemptId?: string;
}

export interface AttemptSummary {
  readonly attemptId: string;
  readonly take: number;
  readonly requestId: string;
  readonly state: AttemptRecord['state'];
  readonly jobId: string | null;
}

export const summaryOf = (attempt: AttemptRecord): AttemptSummary => ({
  attemptId: attempt.id,
  take: attempt.take,
  requestId: attempt.requestId,
  state: attempt.state,
  jobId: attempt.jobId,
});

export type FollowResult =
  | { readonly kind: 'refused'; readonly code: 'no_attempt' | 'engine_down' }
  /** Nothing is running for this attempt. */
  | { readonly kind: 'idle'; readonly attempt: AttemptSummary; readonly note: string }
  /** The request may have been sent; cutroom-v2 has no job for it. Nothing is resent. */
  | { readonly kind: 'unknown'; readonly attempt: AttemptSummary; readonly code: string }
  | { readonly kind: 'running'; readonly attempt: AttemptSummary; readonly stage: string | null }
  /** Something outside the record was not ready. Run the command again; nothing was lost. */
  | { readonly kind: 'held'; readonly attempt: AttemptSummary; readonly code: string }
  /** The job ended and nothing will be imported: a failed job, a result that does not pass, or a file that does not. */
  | {
      readonly kind: 'closed';
      readonly attempt: AttemptSummary;
      readonly code: string;
      readonly findings: readonly string[];
    }
  | {
      readonly kind: 'published';
      readonly attempt: AttemptSummary;
      readonly assetId: string;
      readonly revision: number;
      readonly created: boolean;
      readonly coverage?: string;
    };

const held = (attempt: AttemptRecord, code: string): FollowResult => ({
  kind: 'held',
  attempt: summaryOf(attempt),
  code,
});

/** Finds the job of a request that may have been sent, by its request id. "Not found" does not settle the question. */
async function reconcile(
  ports: CutroomV2Ports,
  attempt: AttemptRecord,
): Promise<{ readonly kind: 'accepted'; readonly attempt: AttemptRecord } | FollowResult> {
  // A dispatch this young may be an `order` that is still waiting for its POST's answer; deciding now would race it.
  if (attempt.state === 'dispatched' && (attempt.dispatchedAgeMs ?? 0) < ports.dispatchGraceMs)
    return held(attempt, 'dispatch_in_progress');
  const found = await ports.client.byRequest(attempt.requestId);
  if (found.kind === 'unreachable') return held(attempt, 'engine_unreachable');
  // A dispatch intent a crash left behind is first recorded as unknown.
  const unknown =
    attempt.state === 'dispatched'
      ? await ports.ledger.advance(attempt.id, { kind: 'unknown', code: 'intent_without_answer' })
      : attempt;
  if (unknown === undefined) return held(attempt, 'attempt_conflict');
  if (found.kind === 'absent') return { kind: 'unknown', attempt: summaryOf(unknown), code: 'unknown_not_found' };
  const accepted = await ports.ledger.advance(attempt.id, { kind: 'accepted', jobId: found.value.id });
  return accepted === undefined ? held(unknown, 'attempt_conflict') : { kind: 'accepted', attempt: accepted };
}

/** Reads a finished job's result once and records it, with the cost. Returns the attempt as stored. */
async function recordFinish(
  ports: CutroomV2Ports,
  attempt: AttemptRecord,
  status: 'done' | 'failed',
): Promise<AttemptRecord | FollowResult> {
  const answered = await ports.client.result(attempt.jobId!);
  if (answered.kind === 'unreachable') return held(attempt, 'engine_unreachable');
  if (answered.kind === 'absent' && status === 'done') return held(attempt, 'result_absent');
  let facts: Parameters<CutroomV2Ports['ledger']['finish']>[1];
  if (answered.kind === 'absent') facts = { status, code: 'cost_not_reported' };
  else if (Buffer.byteLength(answered.value.body, 'utf8') > MAX_RESULT_BYTES)
    facts = { status, code: 'result_too_large' };
  else {
    let parsed: ReturnType<typeof CutroomV2ResultSchema.safeParse>;
    try {
      parsed = CutroomV2ResultSchema.safeParse(JSON.parse(answered.value.body));
    } catch {
      parsed = { success: false } as ReturnType<typeof CutroomV2ResultSchema.safeParse>;
    }
    facts = parsed.success
      ? { status, result: { value: parsed.data, sha256: ports.sha256(answered.value.body) } }
      : { status, code: 'result_unreadable' };
  }
  const recorded = await ports.ledger.finish(attempt.id, facts);
  if (recorded !== undefined)
    ports.emit('job_finished', {
      attemptId: recorded.id,
      jobId: recorded.jobId!,
      status,
      approved: recorded.approved,
      costUsd: recorded.costUsd,
    });
  return recorded ?? (await ports.ledger.readAttempt(attempt.id)) ?? attempt;
}

type Imported = Extract<ImportResult, { kind: 'imported' }>;
const closedOf = (
  attempt: AttemptRecord,
  outcome: Exclude<ImportResult, Imported> | Extract<PublishOutcome, { kind: 'refused' }>,
): FollowResult =>
  outcome.kind === 'held'
    ? held(attempt, outcome.code)
    : {
        kind: 'closed',
        attempt: summaryOf(attempt),
        code: outcome.code,
        findings: 'codes' in outcome ? outcome.codes : [outcome.code],
      };

/** Takes a finished attempt as far as it will go: checks, copy, publication. Every step is recorded before the next. */
async function conclude(ports: CutroomV2Ports, attempt: AttemptRecord): Promise<FollowResult> {
  if (attempt.result === null)
    return { kind: 'closed', attempt: summaryOf(attempt), code: attempt.outcomeCode ?? 'no_result', findings: [] };
  const order = await ports.ledger.readOrder(attempt.orderId);
  if (order === undefined) return held(attempt, 'order_missing');
  const findings = findingsOf(order, attempt, ports.publishUnapproved);
  if (findings.length > 0) {
    await ports.ledger.recordPublishCode(attempt.id, findings[0]!);
    return { kind: 'closed', attempt: summaryOf(attempt), code: findings[0]!, findings };
  }
  const imported = await importCut(ports, attempt.id);
  if (imported.kind !== 'imported') return closedOf(attempt, imported);
  const published = await publishAttempt(ports, attempt.id);
  if (published.kind !== 'published') return closedOf(attempt, published);
  const stored = (await ports.ledger.readAttempt(attempt.id)) ?? attempt;
  return {
    kind: 'published',
    attempt: summaryOf(stored),
    assetId: published.assetId,
    revision: published.revision,
    created: published.created,
    ...(published.coverage === undefined ? {} : { coverage: published.coverage }),
  };
}

/**
 * Observes the attempt of a recipe (or the one named) and moves it on one step at a time: looks up a request that may have been sent,
 * reads the job, records how it ended with its cost and the engine's verdict, and, when the result passes (approved, D-466, or a test
 * cut), copies the cut and publishes it. Safe to repeat at any point. cutroom-v2 is only read; nothing is ever resent.
 */
export function makeFollow(ports: CutroomV2Ports) {
  return async (command: FollowCommand): Promise<FollowResult> => {
    const attempt =
      command.attemptId !== undefined
        ? await ports.ledger.readAttempt(command.attemptId)
        : command.recipeKey !== undefined
          ? await ports.ledger.latestOfRecipe(command.recipeKey)
          : undefined;
    if (attempt === undefined) return { kind: 'refused', code: 'no_attempt' };
    let current = attempt;
    switch (current.state) {
      case 'reserved':
        return { kind: 'idle', attempt: summaryOf(current), note: 'not sent yet' };
      case 'refused':
        return { kind: 'idle', attempt: summaryOf(current), note: 'refused by cutroom-v2; nothing is running' };
      case 'written_off':
        return { kind: 'idle', attempt: summaryOf(current), note: 'written off' };
      case 'dispatched':
      case 'unknown': {
        const looked = await reconcile(ports, current);
        if (looked.kind !== 'accepted') return looked;
        current = looked.attempt;
        break;
      }
      case 'accepted':
        break;
    }
    if (current.jobStatus === null) {
      const job = await ports.client.job(current.jobId!);
      if (job.kind !== 'found') return held(current, job.kind === 'absent' ? 'job_absent' : 'engine_unreachable');
      if (job.value.status === 'queued' || job.value.status === 'running')
        return { kind: 'running', attempt: summaryOf(current), stage: job.value.stage ?? null };
      const finished = await recordFinish(ports, current, job.value.status);
      if (!('id' in finished)) return finished;
      current = finished;
    }
    return conclude(ports, current);
  };
}
