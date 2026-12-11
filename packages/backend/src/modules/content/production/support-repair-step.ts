import { stableUuid } from '../../../infrastructure/ids/index.js';
import type {
  BudgetCap,
  ContextItem,
  ProductionAttemptAccounting,
  ProductionAuthority,
  ProductionReasoningHarness,
  ProposeOutcome,
  ReasoningRole,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { batchesOf, type SentenceVerdict } from '../domain/ask-support.js';
import { resultsOf, type LibrarySentence, type LibrarySentenceResult } from '../domain/library-support.js';
import { pauseCode, uncheckedCode } from './answer-check-step.js';
import { librarySupportContext, underCheck } from './library-support.js';
import { writerReceipt, withAccounting } from './receipts.js';
import {
  SUPPORT_REPAIR_CHECK_VERSION,
  SUPPORT_REPAIR_RULES,
  supportRepairCheckRole,
  type SupportChecker,
} from './support-repair.js';
import { SUPPORT_CHECK_BATCH_SENTENCES } from './topics.js';
import type { ClosingRun, RoleReceipt } from './types.js';

/**
 * The model steps of the support repair (#895, D-484): asking the checker about the sentences of a draft, and the writer's one repair of the sentences
 * it flagged. Both go through the production harness, so each request is an attempt in the production ledger and counts against the caps; neither
 * holds a transaction. They return what happened and decide nothing: the writer stage does (`writer-stage.ts`).
 *
 * Every run's id is derived from the job, so a redelivery asks the ledger for the answer it already holds and pays for nothing twice.
 */

/** The run of the checker for one batch of one draft's sentences, derived from the job. Each draft, and each batch of it, has a run of its own. */
export const supportCheckRunId = (jobId: string, draft: 1 | 2, batch: number): string =>
  stableUuid(`content.support-repair-check:${jobId}:${String(draft)}:${String(batch)}`);

/** The run of the one writer repair the flagged sentences earn, derived from the job. */
export const supportRepairRunId = (jobId: string): string => stableUuid(`content.support-repair:${jobId}`);

/** The checker a world chose: the harness that sends its requests (MiniMax's, or the Anthropic port's), the role it counts under and that role's own cap. */
export interface SupportCheckerParts {
  readonly name: SupportChecker;
  readonly harness: ProductionReasoningHarness;
  readonly roleId: string;
  readonly budget?: BudgetCap;
}

export interface SupportRepairStepDependencies {
  readonly authority: ProductionAuthority;
  readonly withScope: WithProductionScope;
  /** The harness that sends the writer's repair: the writing arm's own, so its role id and its cap are the arm's. */
  readonly checker: SupportCheckerParts;
}

export interface SupportCheckInput {
  readonly jobId: string;
  readonly draft: 1 | 2;
  /** The sentences to ask about, with the numbers they have in the draft. */
  readonly sentences: readonly LibrarySentence[];
  /** The passages the draft cites, as the check names them. */
  readonly passages: readonly { readonly handle: string; readonly text: string }[];
  /** The most batches this check may send. A longer list is not checked (`too_long`). */
  readonly maxBatches: number;
  readonly signal: AbortSignal;
}

/** What asking the checker about a draft's sentences came to. */
export type SupportCheckOutcome =
  /** Every sentence has a result. `attempts` are the paid attempts of every batch; `runs` close with the take. */
  | {
      readonly kind: 'checked';
      readonly results: readonly LibrarySentenceResult[];
      readonly batches: number;
      readonly attempts: readonly ProductionAttemptAccounting[];
      readonly runs: readonly ClosingRun[];
    }
  /** The checker gave nothing usable (`code` says why, never provider text): the draft is held unchecked. An attempt of unknown outcome keeps its run open, so it is not in `runs`. */
  | {
      readonly kind: 'unchecked';
      readonly code: string;
      readonly batches: number;
      readonly attempts: readonly ProductionAttemptAccounting[];
      readonly runs: readonly ClosingRun[];
    }
  /** A daily budget, the failure brake or the provider's quota stopped it before the answer: nothing is decided and the job stays open. */
  | { readonly kind: 'paused'; readonly code: string }
  /** A run was already closed: another delivery finished the job. */
  | { readonly kind: 'advanced' };

type BatchOutcome =
  | {
      readonly kind: 'verdicts';
      readonly verdicts: readonly SentenceVerdict[];
      readonly quotes: readonly (readonly [number, string])[];
      readonly repaired: boolean;
    }
  | { readonly kind: 'nothing'; readonly code: string }
  | { readonly kind: 'paused'; readonly code: string }
  | { readonly kind: 'advanced' };

/** What the writer's one repair of the flagged sentences came to. */
export type SupportRepairOutcome =
  | {
      readonly kind: 'proposed';
      readonly runId: string;
      readonly writer: Extract<ProposeOutcome<unknown>, { kind: 'proposed' }>;
    }
  | { readonly kind: 'paused'; readonly code: string }
  | { readonly kind: 'advanced' }
  /** The repair ended in a verdict about the job: `rejected`, or `unknown` when an attempt may have reached the provider. */
  | {
      readonly kind: 'ended';
      readonly state: 'rejected' | 'unknown';
      readonly code: string;
      readonly receipt: RoleReceipt;
      readonly runId: string;
    };

export interface SupportRepairInput {
  readonly jobId: string;
  /** The job's production version, which every writer run of the job names. */
  readonly policyVersion: string;
  /** The writing arm's harness: the repair is the writer's request and is counted under the arm's role. */
  readonly writerHarness: ProductionReasoningHarness;
  /** The role of the repair (`supportRepairWriterRole`), and the context the writer first had with the repair's items after it. */
  readonly writer: ReasoningRole<unknown>;
  readonly items: readonly ContextItem[];
  readonly signal: AbortSignal;
}

/** The ledger's accounting of every attempt of a run, or none when the ledger cannot say. */
async function attemptsOf(deps: SupportRepairStepDependencies, harness: ProductionReasoningHarness, runId: string) {
  const accounted = await deps.withScope(deps.authority, (scope) => harness.readProductionRunAccounting(scope, runId));
  return accounted.kind === 'entered' && accounted.value.kind === 'accounted' ? accounted.value.attempts : [];
}

export function makeSupportRepairStep(deps: SupportRepairStepDependencies) {
  const { checker } = deps;

  async function askBatch(
    input: SupportCheckInput,
    batch: readonly LibrarySentence[],
    index: number,
    runId: string,
    repairAllowed: boolean,
  ): Promise<BatchOutcome> {
    const shown = underCheck(batch);
    const result = await checker.harness.proposeProduction(
      {
        run: {
          id: runId,
          authority: deps.authority,
          ownerModule: 'content',
          purpose: 'support-repair-check',
          policyVersion: SUPPORT_REPAIR_CHECK_VERSION,
        },
        role: supportRepairCheckRole(shown, input.passages, checker),
        context: {
          bundleRef: `scroll:${input.jobId}:support-check:${String(input.draft)}:${String(index)}`,
          items: librarySupportContext(shown, input.passages),
        },
        limits: { allowRepair: repairAllowed },
      },
      input.signal,
    );
    if (result.kind === 'refused' && result.reason === 'run_closed') return { kind: 'advanced' };
    // The role's failure brake lifts with the day: like a spent budget it says nothing about the draft.
    if (result.kind === 'refused' && result.reason === 'failure_brake')
      return { kind: 'paused', code: 'failure_brake' };
    if (result.kind === 'budget_exhausted' || result.kind === 'quota_unavailable')
      return { kind: 'paused', code: pauseCode(result) };
    if (result.kind !== 'proposed') return { kind: 'nothing', code: uncheckedCode(result) };
    return {
      kind: 'verdicts',
      verdicts: result.output.sentences,
      quotes: result.output.quotes,
      repaired: result.repaired,
    };
  }

  /**
   * Asks the checker about the sentences a batch at a time, in order, one request and one run each. The first batch with no usable reply makes the
   * check unusable and the later batches are not asked; the harness repairs one unusable reply in the whole check; a list of more than `maxBatches`
   * batches is not checked. A batch answered before a pause is read back from the ledger for nothing when the job resumes.
   */
  async function check(input: SupportCheckInput): Promise<SupportCheckOutcome> {
    const batches = batchesOf(input.sentences, SUPPORT_CHECK_BATCH_SENTENCES);
    if (batches.length > input.maxBatches)
      return { kind: 'unchecked', code: 'too_long', batches: batches.length, attempts: [], runs: [] };
    const verdicts: SentenceVerdict[] = [];
    const quotes = new Map<number, string>();
    const runs: ClosingRun[] = [];
    const attempts: ProductionAttemptAccounting[] = [];
    let repairAllowed = true;
    for (const [index, batch] of batches.entries()) {
      const runId = supportCheckRunId(input.jobId, input.draft, index);
      const outcome = await askBatch(input, batch, index, runId, repairAllowed);
      if (outcome.kind === 'advanced' || outcome.kind === 'paused') return outcome;
      attempts.push(...(await attemptsOf(deps, checker.harness, runId)));
      if (outcome.kind === 'nothing') {
        // An attempt of unknown outcome keeps its run open for reconciliation, so the job never closes it.
        if (outcome.code !== 'outcome_unknown') runs.push({ runId, state: 'failed' });
        return { kind: 'unchecked', code: outcome.code, batches: batches.length, attempts, runs };
      }
      runs.push({ runId, state: 'completed' });
      verdicts.push(...outcome.verdicts);
      for (const [number, quote] of outcome.quotes) quotes.set(number, quote);
      repairAllowed = repairAllowed && !outcome.repaired;
    }
    return {
      kind: 'checked',
      results: resultsOf(input.sentences, verdicts, {
        quotes,
        passageTexts: new Map(input.passages.map((passage) => [passage.handle, passage.text])),
        rules: SUPPORT_REPAIR_RULES,
      }),
      batches: batches.length,
      attempts,
      runs,
    };
  }

  /**
   * The writer's one repair: the arm's own role with the repair's request added, its own run, and the harness's one repair of an answer the compile
   * refuses (no second repair for copies). A refusal that stays ends the take.
   */
  async function repair(input: SupportRepairInput): Promise<SupportRepairOutcome> {
    const runId = supportRepairRunId(input.jobId);
    const result = await input.writerHarness.proposeProduction(
      {
        run: {
          id: runId,
          authority: deps.authority,
          ownerModule: 'content',
          purpose: 'scroll-writer-support-repair',
          policyVersion: input.policyVersion,
        },
        role: input.writer,
        context: { bundleRef: `scroll:${input.jobId}:support-repair`, items: input.items },
        limits: { allowRepair: true },
      },
      input.signal,
    );
    if (result.kind === 'proposed') return { kind: 'proposed', runId, writer: result };
    if (result.kind === 'refused' && result.reason === 'run_closed') return { kind: 'advanced' };
    if (result.kind === 'budget_exhausted' || result.kind === 'quota_unavailable')
      return { kind: 'paused', code: pauseCode(result) };
    return {
      kind: 'ended',
      state: result.kind === 'unknown' ? 'unknown' : 'rejected',
      code: `support_repair_${uncheckedCode(result)}`,
      receipt: withAccounting(
        { ...writerReceipt(result), role: 'checks', kind: `support_repair_${result.kind}` },
        await attemptsOf(deps, input.writerHarness, runId),
      ),
      runId,
    };
  }

  return { check, repair };
}
