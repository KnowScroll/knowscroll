import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../modules/identity/public.js';
import { reservedTokensFor, shareOf, type BudgetCaps, type BudgetClass } from '../domain/budgets.js';
import {
  MAX_ANSWER_DEPTH,
  exceedsDepth,
  extractJsonObject,
  issueFor,
  issueForExtraction,
  validateOutput,
  type OutputIssue,
  type SafeCustomIssues,
} from '../domain/output.js';
import { HARNESS_PROMPT_VERSION, buildPrompt } from '../domain/prompt.js';
import {
  makeExecuteAttempt,
  type AttemptPlan,
  type AttemptResult,
  type AttemptStep,
  type Judgement,
} from './execute-attempt.js';
import { PersonalCall, guardPersonalLedger, requirePersonalAccess } from './personal-guard.js';
import {
  MAX_STORED_OUTPUT_BYTES,
  PersonalReasoningRefused,
  type PersonalRecordingPurpose,
  type HarnessPorts,
  type ExecutionPorts,
  type ModelPort,
  type ModelReply,
  type RecordingRunProof,
  type RunDescriptor,
} from './ports.js';
import {
  admitProposal,
  uuidPattern,
  repairNotesOf,
  type ReasoningRole,
  type ProposeLimits,
  type ProposeInput,
  type ProposeRefusal,
  type ProposeOutcome,
  type ReasoningHarness,
} from './role-and-admission.js';

export {
  MAX_ROLE_OUTPUT_TOKENS,
  MAX_CONTEXT_ITEMS,
  MAX_CONTEXT_ITEM_CHARS,
  MAX_INSTRUCTION_CHARS,
  type ReasoningRole,
  type ReasoningRun,
  type ContextItem,
  type ReasoningContext,
  type ProposeLimits,
  type ProposeInput,
  type ProposeRefusal,
  type ProposeOutcome,
  type ReasoningHarness,
  MAX_REPAIR_NOTES_CHARS,
} from './role-and-admission.js';

const utf8 = new TextEncoder();

/**
 * The identity of a run as the ledger compares it: the same run ID with any other role, policy,
 * model, bundle or owner is a mismatch. `model` is absent only when no provider is configured, which
 * refuses the proposal before the descriptor is used.
 */
function describeRun<T, A>(
  input: ProposeInput<T, A>,
  model: Pick<ModelPort, 'provider' | 'model'> | undefined,
  recording?: RecordingRunProof,
): RunDescriptor {
  return {
    id: input.run.id,
    ownerModule: input.run.ownerModule,
    purpose: input.run.purpose,
    roleId: input.role.id,
    roleVersion: input.role.version,
    policyVersion: input.run.policyVersion,
    provider: model?.provider ?? '',
    model: model?.model ?? '',
    contextBundleRef: input.context.bundleRef,
    contextRefs: input.context.items.map((item) => item.ref),
    ...(recording === undefined ? {} : { recording }),
  };
}

const recordingProofOf = (purpose: PersonalRecordingPurpose): RecordingRunProof => ({
  accountId: purpose.accountId,
  generation: purpose.recordingGeneration,
  contextSha256: purpose.contextSha256,
  modelContextSha256: purpose.modelContextSha256,
});

/**
 * Creates the reasoning harness (blueprint §15) for personal runs. Every port is injected: the
 * provider transport (already wrapped by the transaction guard), the attempt ledger, authority
 * checks, hashing, redaction, IDs, clock, diagnostics and settings.
 */
export function makeReasoningHarness(ports: HarnessPorts): ReasoningHarness {
  return makeBoundPersonalHarness(ports);
}

/**
 * The harness for personal runs: the shared engine with every ledger access and scope entry bound to
 * the owner's authority (`personal-guard.ts`). `purpose`, present for the recording-aware Planner and
 * Cartographer roles, adds the run's recording proof to its admission and its checks.
 *
 * Failure: refuses at construction (`PERSONAL_REASONING_ACCESS_REQUIRED`) when `ports` carries no
 * personal access adapter, so no private read can run unguarded. Per call, an authority refusal is
 * answered as a `refused` outcome, never thrown. Any other error is an infrastructure failure and
 * propagates for the job to retry.
 *
 * Each call builds its own engine and per-call state; only the purge throttle is shared (per `ports`).
 */
export function makeBoundPersonalHarness(ports: HarnessPorts, purpose?: PersonalRecordingPurpose): ReasoningHarness {
  requirePersonalAccess(ports);
  return {
    propose: (input, signal) => proposePersonal(ports, purpose, input, signal),
    closeRun: (scope, run) => ports.personalAccess.closeLegacy(scope, run),
  };
}

async function proposePersonal<T>(
  ports: HarnessPorts,
  purpose: PersonalRecordingPurpose | undefined,
  input: ProposeInput<T, PersonalAuthority>,
  signal: AbortSignal,
): Promise<ProposeOutcome<T>> {
  const descriptor = describeRun(input, ports.model, purpose === undefined ? undefined : recordingProofOf(purpose));
  const call = new PersonalCall(ports, purpose, input.run.authority, descriptor);
  const engine = makeScopedReasoningHarness<PersonalAuthority, PersonalScopeTx>({
    ...ports,
    ledger: guardPersonalLedger(call, ports),
    beforeAttempt: (step, requestHash) => call.plan(step, requestHash),
    withScope: (authority, work) => call.enter(authority, work),
    authorityHolds: (authority) => call.authorityHolds(authority),
    scopeId: (authority) => authority.universeId,
    generation: (authority) => authority.privacyEpoch,
  });
  try {
    return await engine.propose(input, signal);
  } catch (error) {
    if (!(error instanceof PersonalReasoningRefused)) throw error;
    return { kind: 'refused', reason: await call.refusalReason(error) };
  }
}

/** Answers `refused` and records the reason code (the run ID only when it is well formed). */
function refuse<T>(logEvent: HarnessPorts['logEvent'], runId: string, reason: ProposeRefusal): ProposeOutcome<T> {
  logEvent('reasoning.admission_refused', { ...(uuidPattern.test(runId) ? { runId } : {}), reasonCode: reason });
  return { kind: 'refused', reason };
}

/** Rows deleted per opportunistic purge. */
const PURGE_BATCH = 500;

/**
 * Creates the opportunistic purge a proposal runs before its first attempt.
 *
 * Purpose: expired protected request bytes are deleted even when the scheduled purge job
 * (`reasoning.purge-expired-requests`, every 15 minutes) is late. Inputs: none per call; the
 * throttle is `settings.purgeIntervalMs`, kept per engine. Outputs: none.
 *
 * Authority: none. Like the scheduled job it is ledger-owned bookkeeping: in its own short
 * transaction it deletes up to `PURGE_BATCH` expired request bodies of any run in the database
 * (not only this proposal's), never those of a dispatched attempt, and first settles expired
 * reserved attempts `not_sent`. Side effects: those deletions, and `reasoning.requests_purged`
 * with the count.
 *
 * Failure/retry: an error is logged as `reasoning.purge_failed` and swallowed, so a purge never
 * fails a proposal. The interval is spent either way: the next opportunistic try is one interval
 * later, and the scheduled job is the backstop. A personal harness builds an engine per call, so
 * its ledger guard keeps the throttle per ports object instead (`personal-guard.ts`).
 */
function makeOpportunisticPurge<A, S>(ports: ExecutionPorts<A, S>): () => Promise<void> {
  let lastPurgeAt = Number.NEGATIVE_INFINITY;
  return async () => {
    const now = ports.now();
    if (now - lastPurgeAt < ports.settings.purgeIntervalMs) return;
    lastPurgeAt = now;
    try {
      const purged = await ports.ledger.purgeExpiredRequests(PURGE_BATCH);
      if (purged > 0) ports.logEvent('reasoning.requests_purged', { count: purged });
    } catch (error) {
      ports.logEvent('reasoning.purge_failed', { error });
    }
  };
}

/** Judges a conclusive reply: the stored answer, or why it is not usable. Pure but for `redact`. */
function judgeWith<T>(
  redact: HarnessPorts['redactRecorded'],
  schema: z.ZodType<T>,
  safeCustomIssues?: SafeCustomIssues,
): (reply: ModelReply) => Judgement {
  /** `reason` is an `InvalidOutputReason` or the adapter's unreadable-reply code. */
  const invalid = (reason: string, issues: readonly OutputIssue[]): Judgement => ({
    valid: false,
    reason,
    issues,
  });
  return (reply) => {
    if (reply.answer.kind === 'unreadable') return invalid(reply.answer.code, [issueFor('REPLY_UNREADABLE')]);
    // A cut-off answer is refused even when what arrived happens to parse.
    if (reply.answer.stop === 'max_tokens') return invalid('OUTPUT_TRUNCATED', [issueFor('OUTPUT_TRUNCATED')]);
    const extracted = extractJsonObject(reply.answer.text);
    if (!extracted.ok) return invalid(extracted.reason, [issueForExtraction(extracted.reason, reply.answer.text)]);
    // Deep nesting is refused before anything is redacted, validated or stored.
    if (exceedsDepth(extracted.value, MAX_ANSWER_DEPTH))
      return invalid('OUTPUT_TOO_DEEP', [issueFor('OUTPUT_TOO_DEEP')]);
    const redacted = redact(extracted.value);
    const verdict = validateOutput(schema, redacted, safeCustomIssues);
    if (!verdict.valid) return invalid(verdict.reason, verdict.issues);
    const stored = { v: 1 as const, text: JSON.stringify(redacted) };
    if (utf8.encode(JSON.stringify(stored)).length > MAX_STORED_OUTPUT_BYTES)
      return invalid('OUTPUT_TOO_LARGE', [issueFor('OUTPUT_TOO_LARGE')]);
    return { valid: true, stored };
  };
}

/** An attempt whose answer the validator refused and a repair may still fix. */
interface Repairable {
  readonly kind: 'repairable';
  readonly attemptId: string;
  readonly reason: string;
  readonly issues: readonly OutputIssue[];
}

type AttemptOutcome<T> = ProposeOutcome<T> | Repairable;

/**
 * Settlement's answer for the caller: what one finished attempt means for the proposal. A usable
 * answer is validated again from its stored text, so a redelivery that reads it from the ledger gets
 * the same typed output.
 */
function outcomeOf<T>(schema: z.ZodType<T>, result: AttemptResult, repaired: boolean): AttemptOutcome<T> {
  switch (result.kind) {
    case 'answered': {
      let value: unknown;
      try {
        value = JSON.parse(result.stored.text);
      } catch {
        return { kind: 'invalid_output', attemptId: result.attemptId, reason: 'OUTPUT_NOT_ONE_JSON_OBJECT' };
      }
      if (typeof value !== 'object' || value === null || Array.isArray(value))
        return { kind: 'invalid_output', attemptId: result.attemptId, reason: 'OUTPUT_NOT_ONE_JSON_OBJECT' };
      const verdict = validateOutput(schema, value as Record<string, unknown>);
      if (!verdict.valid) return { kind: 'invalid_output', attemptId: result.attemptId, reason: verdict.reason };
      return {
        kind: 'proposed',
        output: verdict.output,
        attemptId: result.attemptId,
        usage: result.usage,
        repaired,
        reconciled: result.reconciled,
      };
    }
    case 'answered_invalid':
      return { kind: 'repairable', attemptId: result.attemptId, reason: result.reason, issues: result.issues };
    case 'failed':
      return { kind: 'failed', attemptId: result.attemptId, code: result.code };
    case 'unknown':
      return { kind: 'unknown', attemptId: result.attemptId };
    case 'quota_unavailable':
      return { kind: 'quota_unavailable', attemptId: result.attemptId };
    case 'budget_exhausted':
      return { kind: 'budget_exhausted', dimension: result.dimension, limit: result.limit };
    case 'ineligible':
      return { kind: 'refused', reason: 'output_ineligible', attemptId: result.attemptId };
    case 'written_off':
      return { kind: 'refused', reason: 'attempt_written_off', attemptId: result.attemptId };
    case 'refused':
      return { kind: 'refused', reason: result.reason };
  }
}

type ExecuteAttempt<A> = (
  model: ModelPort,
  plan: AttemptPlan<A>,
  judge: (reply: ModelReply) => Judgement,
  signal: AbortSignal,
) => Promise<AttemptResult>;

/** The ports and the one-attempt executor that every step of a proposal needs. */
interface Engine<A, S> {
  readonly ports: ExecutionPorts<A, S>;
  readonly executeAttempt: ExecuteAttempt<A>;
}

/** What the primary attempt and the repair share once a proposal is admitted. Built once, never changed. */
interface Proposal<T, A> {
  readonly input: ProposeInput<T, A>;
  readonly model: ModelPort;
  readonly descriptor: RunDescriptor;
  readonly caps: BudgetCaps;
  readonly budgetClass: BudgetClass;
  readonly judge: (reply: ModelReply) => Judgement;
}

function admittedProposal<T, A, S>(
  ports: ExecutionPorts<A, S>,
  input: ProposeInput<T, A>,
  model: ModelPort,
): Proposal<T, A> {
  const { role } = input;
  const { caps, backgroundSharePercent, ambientSharePercent } = ports.settings;
  const budgetClass = role.budgetClass ?? 'interactive';
  return {
    input,
    model,
    descriptor: describeRun(input, model),
    caps: {
      global: caps.global,
      scope: caps.scope,
      role: role.budget ?? caps.roleDefault,
      ...(budgetClass === 'background'
        ? {
            background: {
              global: shareOf(caps.global, backgroundSharePercent),
              scope: shareOf(caps.scope, backgroundSharePercent),
            },
          }
        : {}),
      ...(budgetClass === 'ambient' ? { ambient: { global: shareOf(caps.global, ambientSharePercent) } } : {}),
    },
    budgetClass,
    judge: judgeWith(ports.redactRecorded, role.outputSchema, role.safeCustomIssues),
  };
}

/** What a repair request adds to the primary one: the validator's findings, and optionally the answer they refer to. */
interface RepairFeedback {
  readonly issues: readonly OutputIssue[];
  readonly previousAnswer?: string | undefined;
  readonly notes?: string | undefined;
}

/** The exact request bytes, or `undefined` when they would exceed the protected store's limit. */
function encodeRequest<T, A>(
  proposal: Proposal<T, A>,
  maxRequestBytes: number,
  feedback?: RepairFeedback,
): Uint8Array | undefined {
  const { role, context } = proposal.input;
  const text = buildPrompt({
    roleId: role.id,
    roleVersion: role.version,
    instructions: role.instructions,
    bundleRef: context.bundleRef,
    items: context.items,
    ...(feedback === undefined ? {} : { feedback: feedback.issues }),
    ...(feedback?.previousAnswer === undefined ? {} : { previousAnswer: feedback.previousAnswer }),
    ...(feedback?.notes === undefined ? {} : { repairNotes: feedback.notes }),
  });
  const body = proposal.model.encode({
    system: text.system,
    user: text.user,
    maxOutputTokens: role.maxOutputTokens,
    ...(role.effort === undefined ? {} : { effort: role.effort }),
  });
  return body.length > maxRequestBytes ? undefined : body;
}

/**
 * Dispatch plan of one attempt: the exact bytes and their hash, the reservation it makes and the
 * budgets it counts against. Tells the authority binding which attempt is next (`beforeAttempt`),
 * so private reads for it can be checked against exactly this request.
 */
function planAttempt<T, A, S>(
  ports: ExecutionPorts<A, S>,
  proposal: Proposal<T, A>,
  body: Uint8Array,
  step: AttemptStep,
  causationAttemptId?: string,
): AttemptPlan<A> {
  const { run, role } = proposal.input;
  const requestHash = ports.hashBytes(body);
  // The personal binding knows two steps. A second repair needs a kept refused answer, which only the production ledger keeps,
  // so it never runs where this binding is set.
  if (step !== 'repair2') ports.beforeAttempt?.(step, requestHash);
  return {
    authority: run.authority,
    run: proposal.descriptor,
    step,
    roleId: role.id,
    roleVersion: role.version,
    promptVersion: HARNESS_PROMPT_VERSION,
    body,
    requestHash,
    maxOutputTokens: role.maxOutputTokens,
    reservedTokens: reservedTokensFor(body.length, role.maxOutputTokens),
    caps: proposal.caps,
    budgetClass: proposal.budgetClass,
    ...(role.failuresPerDay === undefined ? {} : { failuresPerDay: role.failuresPerDay }),
    ...(causationAttemptId === undefined ? {} : { causationAttemptId }),
  };
}

/** Admission, dispatch and settlement of one attempt (`executeAttempt`), read back as an outcome. */
async function runAttempt<T, A, S>(
  engine: Engine<A, S>,
  proposal: Proposal<T, A>,
  plan: AttemptPlan<A>,
  signal: AbortSignal,
): Promise<AttemptOutcome<T>> {
  const result = await engine.executeAttempt(proposal.model, plan, proposal.judge, signal);
  return outcomeOf(proposal.input.role.outputSchema, result, plan.step !== 'primary');
}

/** The primary attempt. A request too large for the protected store is refused before anything is reserved. */
async function runPrimary<T, A, S>(
  engine: Engine<A, S>,
  proposal: Proposal<T, A>,
  signal: AbortSignal,
): Promise<AttemptOutcome<T>> {
  const { ports } = engine;
  const body = encodeRequest(proposal, ports.settings.maxRequestBytes);
  if (body === undefined) return refuse(ports.logEvent, proposal.input.run.id, 'request_too_large');
  return runAttempt(engine, proposal, planAttempt(ports, proposal, body, 'primary'), signal);
}

const invalidOutputOf = <T>(attempt: Repairable): ProposeOutcome<T> => ({
  kind: 'invalid_output',
  attemptId: attempt.attemptId,
  reason: attempt.reason,
});

/** Whether the caller's limits let the one repair follow this refusal (`ProposeLimits`). */
function repairFollows(refused: Repairable, limits: ProposeLimits | undefined): boolean {
  if (limits?.allowRepair === false) return false;
  const only = limits?.repairOnlyFor;
  return (
    only === undefined || (refused.issues.length > 0 && refused.issues.every((issue) => only.includes(issue.code)))
  );
}

/** Whether the role's second repair follows this refusal: every finding of it carries one of the codes the role named. */
function secondRepairFollows<T>(refused: Repairable, role: ReasoningRole<T>): boolean {
  const only = role.secondRepairOnlyFor;
  return only !== undefined && refused.issues.length > 0 && refused.issues.every((issue) => only.includes(issue.code));
}

/**
 * The model's own refused answer, for a role that asks to revise it. Only nonpersonal production
 * keeps refused answers, so a personal role gets none.
 */
async function keptAnswerFor<T, A, S>(
  ports: ExecutionPorts<A, S>,
  proposal: Proposal<T, A>,
  refusedAttemptId: string,
): Promise<string | undefined> {
  const { run, role } = proposal.input;
  if (role.repairWithPreviousAnswer !== true) return undefined;
  return ports.ledger.readRejectedAnswerText?.({ scopeId: ports.scopeId(run.authority), attemptId: refusedAttemptId });
}

/**
 * The richest repair request that fits: answer and notes, then the answer alone, then the findings alone. With `answerRequired`
 * (the second repair, which exists to revise the answer it is given) the findings alone are not a request: none fits, and none is sent.
 */
function repairRequest<T, A, S>(
  ports: ExecutionPorts<A, S>,
  proposal: Proposal<T, A>,
  issues: readonly OutputIssue[],
  previousAnswer: string | undefined,
  answerRequired = false,
): Uint8Array | undefined {
  const { maxRequestBytes } = ports.settings;
  const notes = previousAnswer === undefined ? undefined : repairNotesOf(proposal.input.role, previousAnswer);
  return (
    encodeRequest(proposal, maxRequestBytes, { issues, previousAnswer, notes }) ??
    encodeRequest(proposal, maxRequestBytes, { issues, previousAnswer }) ??
    (answerRequired ? undefined : encodeRequest(proposal, maxRequestBytes, { issues }))
  );
}

/**
 * A repair: a new attempt, caused by the conclusively complete attempt it repairs (`refused`), that sends the
 * validator's findings and, only for a production role that opts in, the model's own refused answer as delimited data (a raw
 * provider reply is never returned by the ledger). `step` is `repair` for the first and `repair2` for the second. `undefined` when no
 * repair request fits the protected store: the refusal stands. A second repair needs the refused answer to revise, so it is also
 * `undefined` without one, or when no request that carries it fits.
 */
async function runRepairAttempt<T, A, S>(
  engine: Engine<A, S>,
  proposal: Proposal<T, A>,
  refused: Repairable,
  step: 'repair' | 'repair2',
  signal: AbortSignal,
): Promise<AttemptOutcome<T> | undefined> {
  const { ports } = engine;
  const previousAnswer = await keptAnswerFor(ports, proposal, refused.attemptId);
  if (step === 'repair2' && previousAnswer === undefined) return undefined;
  const body = repairRequest(ports, proposal, refused.issues, previousAnswer, step === 'repair2');
  if (body === undefined) return undefined;
  return runAttempt(engine, proposal, planAttempt(ports, proposal, body, step, refused.attemptId), signal);
}

/**
 * The first repair, and for a role that opted in (`ReasoningRole.secondRepairOnlyFor`) the one more that follows it when the
 * first repair's answer is conclusively invalid with findings of only those codes. Never a third attempt of this kind.
 */
async function runRepair<T, A, S>(
  engine: Engine<A, S>,
  proposal: Proposal<T, A>,
  refused: Repairable,
  signal: AbortSignal,
): Promise<ProposeOutcome<T>> {
  const first = await runRepairAttempt(engine, proposal, refused, 'repair', signal);
  if (first === undefined) return invalidOutputOf(refused);
  if (first.kind !== 'repairable') return first;
  if (!secondRepairFollows(first, proposal.input.role)) return invalidOutputOf(first);
  const second = await runRepairAttempt(engine, proposal, first, 'repair2', signal);
  if (second === undefined) return invalidOutputOf(first);
  return second.kind === 'repairable' ? invalidOutputOf(second) : second;
}

/**
 * The shared proposal and attempt engine, selected only by the two concrete composition adapters
 * (personal: `makeBoundPersonalHarness`; nonpersonal production). A proposal runs admission, an
 * opportunistic purge, the primary attempt and, after a conclusively invalid answer and unless the
 * caller forbids it, one repair, and for a role that opts in one more when only its codes are left. No tool loop; every step passes its values explicitly.
 */
export function makeScopedReasoningHarness<A, S>(ports: ExecutionPorts<A, S>): ReasoningHarness<A, S> {
  const engine: Engine<A, S> = { ports, executeAttempt: makeExecuteAttempt(ports) };
  const purgeIfDue = makeOpportunisticPurge(ports);

  return {
    async propose<T>(input: ProposeInput<T, A>, signal: AbortSignal): Promise<ProposeOutcome<T>> {
      const admission = admitProposal(ports.model, input);
      if (admission.kind === 'refused') return refuse(ports.logEvent, input.run.id, admission.reason);
      await purgeIfDue();
      const proposal = admittedProposal(ports, input, admission.model);
      const primary = await runPrimary(engine, proposal, signal);
      if (primary.kind !== 'repairable') return primary;
      if (!repairFollows(primary, input.limits)) return invalidOutputOf(primary);
      return runRepair(engine, proposal, primary, signal);
    },

    closeRun(scope, run) {
      return ports.ledger.closeRun(scope, { runId: run.runId, state: run.state });
    },
  };
}
