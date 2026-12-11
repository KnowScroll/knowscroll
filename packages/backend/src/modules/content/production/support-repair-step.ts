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
import { batchesOf } from '../domain/ask-support.js';
import type { LibrarySentence, LibrarySentenceResult } from '../domain/library-support.js';
import { pauseCode, uncheckedCode } from './answer-check-step.js';
import { librarySupportContext, underCheck } from './library-support.js';
import { writerReceipt, withAccounting } from './receipts.js';
import { SUPPORT_REPAIR_CHECK_VERSION, supportRepairCheckRole, type JudgedSentence } from './support-repair-check.js';
import type { SupportChecker } from './support-repair.js';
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
  /** The draft's sentences with the numbers they have in the draft. Those marked `claimFree` are not asked about; their result is `no_claim` (D-484a). */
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
  | { readonly kind: 'verdicts'; readonly judged: readonly JudgedSentence[]; readonly repaired: boolean }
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

/**
 * What became of one sentence: a sentence code found claim nothing is `no_claim` on that ground; an asked sentence has what the checker's verdict came to
 * once code judged it (`judgeRepairVerdicts`). A sentence with no verdict cannot happen after the shape of the reply is checked, and is never counted as supported.
 */
function resultOf(sentence: LibrarySentence, judged: ReadonlyMap<number, JudgedSentence>): LibrarySentenceResult {
  const base = {
    n: sentence.number,
    part: sentence.part,
    field: sentence.field,
    text: sentence.text,
    ...(sentence.label === true ? { label: true as const } : {}),
  };
  if (sentence.claimFree !== undefined) return { ...base, outcome: 'no_claim', ground: sentence.claimFree };
  const entry = judged.get(sentence.number);
  if (entry === undefined) return { ...base, outcome: 'unclear' };
  switch (entry.outcome) {
    case 'unsupported':
      return {
        ...base,
        outcome: 'unsupported',
        ...(entry.kind === undefined ? {} : { kind: entry.kind }),
        ...(entry.problem === undefined ? {} : { problem: entry.problem }),
      };
    case 'unclear':
      return {
        ...base,
        outcome: 'unclear',
        ...(entry.code === undefined ? {} : { code: entry.code }),
        ...(entry.quote === undefined ? {} : { quote: entry.quote }),
      };
    case 'supported':
      return { ...base, outcome: 'supported', ...(entry.quote === undefined ? {} : { quote: entry.quote }) };
    case 'no_claim':
      return { ...base, outcome: 'no_claim', ground: 'checker' };
  }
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
    return { kind: 'verdicts', judged: result.output.sentences, repaired: result.repaired };
  }

  /**
   * Asks the checker about the sentences that can claim something, a batch at a time, in order, one request and one run each; the ones code found claim
   * nothing (`claimFree`) are not asked and have a `no_claim` result of their own. The first batch with no usable reply makes the check unusable and the
   * later batches are not asked; the harness repairs one unusable reply in the whole check; a list that needs more than `maxBatches` batches is not
   * checked. A batch answered before a pause is read back from the ledger for nothing when the job resumes. A draft with nothing to ask sends nothing.
   */
  async function check(input: SupportCheckInput): Promise<SupportCheckOutcome> {
    const asked = input.sentences.filter((sentence) => sentence.claimFree === undefined);
    const batches = batchesOf(asked, SUPPORT_CHECK_BATCH_SENTENCES);
    if (batches.length > input.maxBatches)
      return { kind: 'unchecked', code: 'too_long', batches: batches.length, attempts: [], runs: [] };
    const judged = new Map<number, JudgedSentence>();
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
      for (const entry of outcome.judged) judged.set(entry.number, entry);
      repairAllowed = repairAllowed && !outcome.repaired;
    }
    return {
      kind: 'checked',
      results: input.sentences.map((sentence) => resultOf(sentence, judged)),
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
