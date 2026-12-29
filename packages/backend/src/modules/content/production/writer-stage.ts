import type {
  BudgetCap,
  ContextItem,
  ProductionAttemptAccounting,
  ProductionAuthority,
  ProductionReasoningHarness,
  ProposeOutcome,
  WithProductionScope,
} from '../../../reasoning/public.js';
import type { ResearchPage } from '../../../infrastructure/research/public-pages.js';
import type { WrittenScrollV3 } from '@knowscroll/scroll-model/producer';
import type { CompileOutcome } from '../application/ports.js';
import type { LibrarySentence, LibrarySentenceResult } from '../domain/library-support.js';
import { emptyAnswerCheckReceipt } from './answer-check.js';
import { EvidenceRefusal, evidencePassages, evidenceText, type EvidencePassage } from './evidence.js';
import { isSentAttempt } from './publication-topic.js';
import { withAccounting, writerReceipt } from './receipts.js';
import { isHeldForReview } from './review-hold.js';
import type { ProductionRow } from './store.js';
import type { ProductionSubject } from './subject.js';
import {
  newLabels,
  OVER_FLAGGED_CODE,
  overFlagged,
  placesOf,
  rejectingOf,
  repairableOf,
  restoreLabels,
  sentencesOfDraft,
  sentencesToRecheck,
  SUPPORT_CHECKER_ROLE_IDS,
  SUPPORT_REPAIR_MAX_SENTENCES,
  supportReceipt,
  supportRepairItems,
  supportRepairWriterRole,
  uncheckedReceipt,
} from './support-repair.js';
import { makeSupportRepairStep, type SupportCheckerParts } from './support-repair-step.js';
import {
  productionVersionOf,
  REQUEST_BOUND_V3_SUPPORT_REPAIR,
  REQUEST_BOUND_V3_WRITER,
  requestBoundOf,
  SUPPORT_CHECK_MAX_BATCHES,
  SUPPORT_RECHECK_MAX_BATCHES,
  WRITER_ROLE_IDS,
  type WriterArm,
} from './topics.js';
import type { ClosingRun, ProduceScrollResult, RoleReceipt } from './types.js';
import { writerPlanFor, type WriterPlan } from './writer-plan.js';

/** What the writer stage needs from the job it runs in: how to end it, how to publish it, and how to report it. */
export interface JobOperations {
  /** The job as it stands now, for a delivery that finds its stage already advanced. */
  readonly replayCurrent: (row: ProductionRow) => Promise<ProduceScrollResult>;
  /** Ends the job at the writer stage in a terminal state, closing the runs it used (none when the outcome is unknown). */
  readonly end: (
    row: ProductionRow,
    state: 'rejected' | 'unknown',
    codes: readonly string[],
    receipts: readonly RoleReceipt[],
    closing: readonly ClosingRun[],
  ) => Promise<ProduceScrollResult>;
  /**
   * Stores the draft's revision and closes the runs, in one transaction. `writerRunId` is the run whose
   * answer is stored; the job names it, and `alsoClose` are the other runs the job used.
   */
  readonly publish: (
    subject: ProductionSubject,
    row: ProductionRow,
    receipts: readonly RoleReceipt[],
    authored: unknown,
    compiled: Extract<CompileOutcome, { kind: 'compiled' }>,
    writerRunId: string,
    alsoClose: readonly ClosingRun[],
  ) => Promise<ProduceScrollResult>;
}

/**
 * A writer arm's own parts (D-477): the harness that sends its requests and the model string its provenance records. The ledger, the
 * scope and the accounting are the shared ones, so a run one arm opened is read and closed the same way.
 */
export interface WriterArmDependencies {
  readonly harness: ProductionReasoningHarness;
  /** The model the arm's port serves; recorded in the Scroll's provenance and compared with the attempts' model by the lineage. */
  readonly model: string;
  /** The arm's daily cap for its role id; the configured per-role cap when omitted. */
  readonly budget?: BudgetCap;
}

export interface WriterStageDependencies {
  readonly authority: ProductionAuthority;
  readonly withScope: WithProductionScope;
  /** MiniMax's harness: the default writer, and the one that reads the shared ledger's accounting. */
  readonly harness: ProductionReasoningHarness;
  readonly model: string;
  /** The Sonnet writer arm, when this process holds it. */
  readonly anthropic?: WriterArmDependencies;
  /**
   * The checker of the support repair (D-484): MiniMax's library support check role over `harness` when omitted, or the world's choice
   * (`KS_SCROLL_SUPPORT_REPAIR_CHECKER`), the Sonnet check role with its own cap over the Anthropic port.
   */
  readonly supportChecker?: SupportCheckerParts;
  /**
   * The off switch of the support repair (`KS_SCROLL_SUPPORT_REPAIR`, D-487): `off` holds a take as it was held before D-484, with no check of its sentences
   * and no repair; its receipt says `support_repair_off`. Absent means `on`.
   */
  readonly supportRepair?: 'on' | 'off';
}

type Compiled = Extract<CompileOutcome, { kind: 'compiled' }>;
type Proposed = Extract<ProposeOutcome<unknown>, { kind: 'proposed' }>;

/** Everything one run of the stage needs to know about the job and its writer. */
interface Stage {
  readonly subject: ProductionSubject;
  readonly row: ProductionRow;
  readonly plan: WriterPlan;
  /** The model whose attempts wrote the draft: the arm's. */
  readonly model: string;
  /** The harness of the writing arm, which sends the support repair too. */
  readonly harness: ProductionReasoningHarness;
  /** The passages the writer was offered, and the context it was given (the brief and those passages), which the repair repeats. */
  readonly passages: readonly EvidencePassage[];
  readonly items: readonly ContextItem[];
  readonly signal: AbortSignal;
  readonly arm: WriterArm;
}

/** One accepted and compiled answer of the writer, with the receipt of the run that wrote it. */
interface Draft {
  /** 1 for the writer's first draft, 2 for the one the support repair wrote. */
  readonly number: 1 | 2;
  readonly runId: string;
  readonly authored: unknown;
  readonly compiled: Compiled;
  readonly receipt: RoleReceipt;
}

/**
 * What the job already did when a second draft is judged: the receipts and the runs of the first draft and its check, and what that check said about each
 * sentence, so that only the sentences the repair changed are checked again.
 */
interface History {
  readonly receipts: readonly RoleReceipt[];
  readonly closing: readonly ClosingRun[];
  readonly first?: {
    readonly sentences: readonly LibrarySentence[];
    readonly results: readonly LibrarySentenceResult[];
    /** The first reply and its labels, which the repair leaves as they are (D-487). */
    readonly authored: unknown;
    readonly labels: readonly string[];
  };
}
const NO_HISTORY: History = { receipts: [], closing: [] };

const isResult = (value: Draft | ProduceScrollResult): value is ProduceScrollResult => 'outcome' in value;

/**
 * The receipt of the links a document v3's compile left out (D-438): a count and nothing else, because the job's outcomes are
 * kept and read by operators and a link's words are model text. None when every link was placed.
 */
function linksDroppedReceipt(compiled: Compiled): readonly RoleReceipt[] {
  const dropped = compiled.notices?.length ?? 0;
  return dropped === 0 ? [] : [{ role: 'checks', kind: 'links_dropped', dropped }];
}

/**
 * The writer stage of a production job: ask the writer, compile its answer, check its sentences against the passages they cite and publish it. The
 * stage sends at most three writer requests for the first draft (the writer and the harness's repair, and a second repair when copies are all that is
 * left, D-445), and, when the support check flags a sentence, two for the repaired draft (D-484); at most seven requests of the support check; and
 * holds no transaction while a request is out. A document v3 has no calls to check (decision I1 on #756), so its answer check is the empty one (D-198).
 * The support check of the answer to a question, the code's trim and drop of its sentences and the revision they earned went with the v1 writer
 * (#818, D-443); this one is the document v3's own: no sentence is dropped by code, the writer is asked to cut or rewrite it, once.
 */
export function makeWriterStage(deps: WriterStageDependencies, ops: JobOperations) {
  const checker: SupportCheckerParts = deps.supportChecker ?? {
    name: 'minimax',
    harness: deps.harness,
    roleId: SUPPORT_CHECKER_ROLE_IDS.minimax,
  };
  const supportStep = makeSupportRepairStep({ authority: deps.authority, withScope: deps.withScope, checker });

  const paused = (row: ProductionRow, code: string): ProduceScrollResult => ({
    outcome: 'paused',
    requestBound: requestBoundOf(row.topic, 'minimax'),
    runId: row.id,
    codes: [code],
  });

  async function attemptsOf(runId: string) {
    const accounting = await deps.withScope(deps.authority, (scope) =>
      deps.harness.readProductionRunAccounting(scope, runId),
    );
    return accounting.kind === 'entered' && accounting.value.kind === 'accounted'
      ? accounting.value.attempts
      : undefined;
  }

  /**
   * The harness has accepted a writer answer: read the paid attempts, compile the answer with their
   * real identities, or end the job with the findings. The first draft's run may have been charged three requests (the writer and its two
   * repairs); the support repair's, two (D-484).
   */
  async function acceptDraft(
    stage: Stage,
    runId: string,
    writer: Proposed,
    number: 1 | 2,
    history: History,
  ): Promise<Draft | ProduceScrollResult> {
    const { row } = stage;
    const receipt = writerReceipt(writer);
    const closing = [...history.closing, { runId, state: 'failed' as const }];
    const refuse = (codes: readonly string[], recorded: RoleReceipt) =>
      ops.end(row, 'rejected', codes, [...history.receipts, recorded], closing);
    const attempts = await attemptsOf(runId);
    if (attempts === undefined) return refuse(['accounting_unavailable'], receipt);
    const paidAttemptIds = attempts.filter(isSentAttempt).map((attempt) => attempt.attemptId);
    const mostPaidAttempts = number === 1 ? REQUEST_BOUND_V3_WRITER : REQUEST_BOUND_V3_SUPPORT_REPAIR;
    if (paidAttemptIds.length < 1 || paidAttemptIds.length > mostPaidAttempts)
      return refuse(['attempt_bound_exceeded'], receipt);
    const recorded = withAccounting(receipt, attempts);
    // The repair keeps the first draft's title and headings: a label is not checked, so none is written here (D-487).
    const output =
      number === 2 && history.first !== undefined
        ? restoreLabels(history.first.authored, writer.output)
        : writer.output;
    const compiled = stage.plan.compile(output, { runId, attemptIds: paidAttemptIds, model: stage.model });
    if (compiled.kind === 'refused')
      return refuse(
        compiled.issues.map((issue) => issue.code),
        recorded,
      );
    return { number, runId, authored: output, compiled, receipt: recorded };
  }

  /**
   * Publishes the draft. A document v3 has no calls to check (decision I1 on #756), so its answer check is the empty one: recorded as passed with no
   * request, with the count of links its compile left out, the receipts of the support check and of the first draft when this one repaired it.
   */
  function publishDraft(
    stage: Stage,
    draft: Draft,
    history: History,
    receipts: readonly RoleReceipt[],
    runs: readonly ClosingRun[],
  ): Promise<ProduceScrollResult> {
    return ops.publish(
      stage.subject,
      stage.row,
      [
        draft.receipt,
        ...linksDroppedReceipt(draft.compiled),
        emptyAnswerCheckReceipt(draft.number),
        ...history.receipts,
        ...receipts,
      ],
      draft.authored,
      draft.compiled,
      draft.runId,
      [...history.closing, ...runs],
    );
  }

  /** The draft could not be checked (the checker gave nothing usable, or the draft is not one it reads): it is held as it was before the support repair, and the receipt says so. */
  function publishUnchecked(
    stage: Stage,
    draft: Draft,
    history: History,
    code: string,
    check?: {
      readonly batches: number;
      readonly attempts: readonly ProductionAttemptAccounting[];
      readonly runs: readonly ClosingRun[];
    },
  ): Promise<ProduceScrollResult> {
    const receipt = withAccounting(
      uncheckedReceipt(draft.number, checker.name, code, check?.batches ?? 0),
      check?.attempts ?? [],
    );
    return publishDraft(stage, draft, history, [receipt], check?.runs ?? []);
  }

  /**
   * Checks the sentences of the draft that state a fact against the passages they cite and acts on the verdicts (D-484, D-487). Labels, the names of pictures
   * and signposts are not asked about (`partitionSentences`). The first draft: nothing `unsupported`, it is held; a few `unsupported` sentences earn the
   * writer one repair, and the repaired draft is checked in turn (only the sentences it changed); more than 15 % of the sentences that state a fact is a check
   * failure, not a reason to rework the Scroll, and the draft is held as written with a receipt that says so. The repaired draft: a sentence still
   * `unsupported` ends the take `rejected` (`support_unsupported`), unless the same share is over; nothing left, it is held. A check that gave nothing usable
   * holds the draft unchecked, the receipt saying so; a spent budget or quota pauses the job, which resumes from the ledger. Sentences the checker could not
   * verify (`unclear`) never go back and never reject: they are counted in the receipt.
   */
  async function supportCheckDraft(stage: Stage, draft: Draft, history: History): Promise<ProduceScrollResult> {
    const { row } = stage;
    const listed = sentencesOfDraft(draft.compiled);
    if (listed.kind === 'refused') return publishUnchecked(stage, draft, history, listed.code);
    // A repair never changes the title or a heading (`restoreLabels` puts them back); one that still brings a new label, because the drafts do not line up, ends the take.
    if (history.first !== undefined && newLabels(history.first.labels, listed.labels).length > 0)
      return ops.end(
        row,
        'rejected',
        ['support_repair_labels_changed'],
        [draft.receipt, ...history.receipts],
        [...history.closing, { runId: draft.runId, state: 'failed' }],
      );
    const toCheck =
      history.first === undefined
        ? listed.sentences
        : sentencesToRecheck(listed.sentences, history.first.sentences, history.first.results);
    const checked = await supportStep.check({
      jobId: row.id,
      draft: draft.number,
      sentences: toCheck,
      passages: listed.evidence.passages,
      maxBatches: draft.number === 1 ? SUPPORT_CHECK_MAX_BATCHES : SUPPORT_RECHECK_MAX_BATCHES,
      signal: stage.signal,
    });
    if (checked.kind === 'advanced') return ops.replayCurrent(row);
    if (checked.kind === 'paused') return paused(row, checked.code);
    if (checked.kind === 'unchecked')
      return publishUnchecked(stage, draft, history, `support_check_${checked.code}`, checked);

    const receipt = withAccounting(
      supportReceipt({
        draft: draft.number,
        checker: checker.name,
        results: checked.results,
        rechecked: toCheck.length,
        batches: checked.batches,
        skipped: listed.skipped.length,
        checkable: listed.sentences.length,
      }),
      checked.attempts,
    );
    const unsupported = repairableOf(checked.results);
    // More than the share a repair may be asked about is a checker that has not read the passages as a reader would: held as written, the receipt keeping what it marked.
    const heldAsWritten = (results: readonly LibrarySentenceResult[]) =>
      overFlagged(results.length, listed.sentences.length)
        ? publishDraft(
            stage,
            draft,
            history,
            [receipt, uncheckedReceipt(draft.number, checker.name, OVER_FLAGGED_CODE, checked.batches)],
            checked.runs,
          )
        : undefined;
    if (draft.number === 1) {
      if (unsupported.length === 0) return publishDraft(stage, draft, history, [receipt], checked.runs);
      const over = heldAsWritten(unsupported);
      if (over !== undefined) return over;
      // The first draft is superseded by its repair: its writer receipt is kept as history, not as the Scroll's writer.
      const earlier: History = {
        receipts: [
          ...history.receipts,
          { ...draft.receipt, role: 'checks', kind: 'draft_unsupported', runId: draft.runId },
          receipt,
        ],
        closing: [...history.closing, { runId: draft.runId, state: 'failed' }, ...checked.runs],
        first: {
          sentences: listed.sentences,
          results: checked.results,
          authored: draft.authored,
          labels: listed.labels,
        },
      };
      return repairDraft(stage, draft, listed, unsupported.slice(0, SUPPORT_REPAIR_MAX_SENTENCES), earlier);
    }
    const rejecting = rejectingOf(checked.results);
    if (rejecting.length === 0) return publishDraft(stage, draft, history, [receipt], checked.runs);
    const over = heldAsWritten(rejecting);
    if (over !== undefined) return over;
    return ops.end(
      row,
      'rejected',
      ['support_unsupported'],
      [draft.receipt, ...history.receipts, receipt],
      [...history.closing, { runId: draft.runId, state: 'failed' }, ...checked.runs],
    );
  }

  /** The one repair the flagged sentences earn: the writer sees them with the passages they cite and its draft, and the new draft is checked in turn. */
  async function repairDraft(
    stage: Stage,
    draft: Draft,
    listed: Extract<ReturnType<typeof sentencesOfDraft>, { kind: 'sentences' }>,
    flagged: readonly LibrarySentenceResult[],
    history: History,
  ): Promise<ProduceScrollResult> {
    const { row } = stage;
    // The check numbers the passages `e1`… in the order of the Scroll's provenance; the writer's reply cites them by the handles it was offered.
    const handleOfClaim = new Map(stage.passages.map((passage) => [passage.claimId, passage.handle]));
    const writerHandleOf = new Map(
      [...listed.claimOfHandle].flatMap(([handle, claimId]) => {
        const own = handleOfClaim.get(claimId);
        return own === undefined ? [] : [[handle, own] as const];
      }),
    );
    const repaired = await supportStep.repair({
      jobId: row.id,
      policyVersion: productionVersionOf(stage.subject.key, stage.arm),
      writerHarness: stage.harness,
      writer: supportRepairWriterRole(stage.plan.role),
      items: [
        ...stage.items,
        ...supportRepairItems(
          flagged,
          listed.sentences,
          placesOf(draft.authored as WrittenScrollV3),
          writerHandleOf,
          new Map(stage.passages.map((passage) => [passage.handle, passage.text])),
          draft.authored,
        ),
      ],
      signal: stage.signal,
    });
    if (repaired.kind === 'advanced') return ops.replayCurrent(row);
    if (repaired.kind === 'paused') return paused(row, repaired.code);
    if (repaired.kind === 'ended')
      return ops.end(
        row,
        repaired.state,
        [repaired.code],
        [...history.receipts, repaired.receipt],
        [...history.closing, { runId: repaired.runId, state: 'failed' }],
      );
    const second = await acceptDraft(stage, repaired.runId, repaired.writer, 2, history);
    return isResult(second) ? second : supportCheckDraft(stage, second, history);
  }

  /** The first draft is in: a library Scroll's sentences are checked against their passages, any other is published as it is. */
  async function settleFirstDraft(stage: Stage, writer: Proposed): Promise<ProduceScrollResult> {
    const draft = await acceptDraft(stage, stage.row.writer_run_id, writer, 1, NO_HISTORY);
    if (isResult(draft)) return draft;
    if (isHeldForReview(stage.subject)) {
      // The off switch (D-487): held as before D-484, with a receipt that says the check did not run.
      if (deps.supportRepair === 'off') return publishUnchecked(stage, draft, NO_HISTORY, 'support_repair_off');
      return supportCheckDraft(stage, draft, NO_HISTORY);
    }
    return ops.publish(stage.subject, stage.row, [draft.receipt], draft.authored, draft.compiled, draft.runId, []);
  }

  /** The writer stage: ask once (the harness allows a repair, and a second one for copies, D-445), then check and settle the answer. */
  return async function writeAndPublish(
    subject: ProductionSubject,
    row: ProductionRow,
    pages: readonly ResearchPage[],
    signal: AbortSignal,
    arm: Exclude<WriterArm, 'story'> = 'minimax',
  ): Promise<ProduceScrollResult> {
    const armDeps = arm === 'anthropic' ? deps.anthropic : { harness: deps.harness, model: deps.model };
    // A process without the arm's port never sends its job: the job ends nothing and is sent again where the arm is held.
    if (armDeps === undefined) throw new Error('SCROLL_WRITER_ARM_UNAVAILABLE');
    let passages;
    try {
      passages = evidencePassages(pages);
    } catch (error) {
      return ops.end(row, 'rejected', [error instanceof EvidenceRefusal ? error.code : 'evidence_failed'], [], []);
    }
    const plan = writerPlanFor({
      subject,
      revision: row.target_revision,
      runId: row.writer_run_id,
      model: armDeps.model,
      passages,
      pages,
      writerRole: { roleId: WRITER_ROLE_IDS[arm], ...(armDeps.budget === undefined ? {} : { budget: armDeps.budget }) },
    });
    const items: readonly ContextItem[] = [
      { ref: `brief:${subject.key}`, kind: 'production_brief', text: subject.brief },
      { ref: `evidence:${row.id}`, kind: 'public_research_passages', text: evidenceText(passages) },
    ];
    const writer = await armDeps.harness.proposeProduction(
      {
        run: {
          id: row.writer_run_id,
          authority: deps.authority,
          ownerModule: 'content',
          purpose: 'scroll-writer',
          policyVersion: productionVersionOf(subject.key, arm),
        },
        role: plan.role,
        context: { bundleRef: `scroll:${row.id}:research`, items },
        limits: { allowRepair: true },
      },
      signal,
    );
    if (writer.kind === 'refused' && writer.reason === 'run_closed') return ops.replayCurrent(row);
    // A spent budget or quota stops the run before anything is sent: the job stays open to resume.
    if (writer.kind === 'budget_exhausted' || writer.kind === 'quota_unavailable')
      return paused(
        row,
        writer.kind === 'budget_exhausted' ? `budget_${writer.dimension}_${writer.limit}` : writer.kind,
      );
    if (writer.kind !== 'proposed') {
      const attempts = await attemptsOf(row.writer_run_id);
      const receipt = attempts === undefined ? writerReceipt(writer) : withAccounting(writerReceipt(writer), attempts);
      return ops.end(
        row,
        writer.kind === 'unknown' ? 'unknown' : 'rejected',
        [writer.kind],
        [receipt],
        [{ runId: row.writer_run_id, state: 'failed' }],
      );
    }
    return settleFirstDraft(
      { subject, row, plan, model: armDeps.model, harness: armDeps.harness, passages, items, signal, arm },
      writer,
    );
  };
}
