import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../modules/identity/public.js';
import type { BudgetCap, BudgetClass, BudgetDimension, ReportedUsage } from '../domain/budgets.js';
import { validSafeCustomIssues, type SafeCustomIssues } from '../domain/output.js';
import type { ModelPort, ReasoningEffort } from './ports.js';

/**
 * The most a role may ask a provider to produce in one answer. 32,768 since the live code writer (#895, D-480), whose program and the
 * thinking before it did not fit in 16,384 (the round-6 prototype's MiniMax calls ran out at 16,000 often); every other role asks for far less.
 */
export const MAX_ROLE_OUTPUT_TOKENS = 32_768;
/** Context bounds (before the request-size check). */
export const MAX_CONTEXT_ITEMS = 64;
export const MAX_CONTEXT_ITEM_CHARS = 32_768;
export const MAX_INSTRUCTION_CHARS = 32_768;

/**
 * A role, owned by its module (blueprint §15 "Shared engine, module-owned roles"): instructions,
 * output schema and limits. The module also owns the context builder, the semantic validator and
 * the applier; the harness only executes.
 */
export interface ReasoningRole<T> {
  /** `<module>.<role>`, e.g. `planning.planner`, or `<module>.<role>.<variant>` for a role that has a variant with its own cap. */
  readonly id: string;
  /** The role's own version (instructions + schema); recorded on every run and attempt. */
  readonly version: string;
  readonly instructions: string;
  /**
   * The contract of an answer: structure plus any semantic checks the owning module expresses as
   * refinements. Schema acceptance is not a quality judgement.
   */
  readonly outputSchema: z.ZodType<T>;
  /**
   * Optional static code → hint catalogue for custom issues with `params.safeCode`. Owned by
   * role code, never context/provider/user data. At most 128 codes (lowercase, digits, `_`, 64
   * chars), each hint 1–256 characters without Unicode Cc/Cf controls. Only enumerable string
   * data properties are accepted; hidden, accessor and symbol entries refuse admission.
   * Unknown codes/messages stay suppressed.
   * Changes to this feedback contract require a role version change.
   */
  readonly safeCustomIssues?: SafeCustomIssues;
  /** Output ceiling per attempt (reasoning + answer), 1 … `MAX_ROLE_OUTPUT_TOKENS`. */
  readonly maxOutputTokens: number;
  /** How hard a model that thinks should think; omitted leaves the provider's default. */
  readonly effort?: ReasoningEffort;
  /**
   * The one repair also carries the refused answer, as delimited data to revise. Only nonpersonal
   * production keeps refused answers, so a personal role never receives it.
   */
  readonly repairWithPreviousAnswer?: boolean;
  /**
   * Opts the role into one more repair (a second one), for a refusal of these kinds only (D-445). After the first repair's answer is
   * conclusively invalid, the harness runs exactly one more repair when every finding of that answer carries one of these codes (a code of
   * the role's `safeCustomIssues`); any other refusal stands, and so does one cut at `MAX_ISSUES` findings, whose closing `more` entry is
   * not one of these codes. The second repair is a new admitted attempt (step `repair2`) with its own reservation, budget check and
   * causation (the first repair), and carries the first repair's answer, with the role's `repairNotes` rebuilt from it. Never a third:
   * a proposal sends at most three requests. Never after an unknown, failed or unavailable first repair, nor when the caller set
   * `allowRepair: false`; `ProposeLimits.repairOnlyFor` keeps its meaning for the first repair. Needs `repairWithPreviousAnswer` (the role
   * is refused as invalid without it) and a request that carries the first repair's kept answer: none is sent where the ledger keeps no
   * refused answer (the personal one) or no such request fits. Not set, the role has one repair, as every role did before.
   */
  readonly secondRepairOnlyFor?: readonly string[];
  /**
   * Facts the role can derive from the refused answer that a fixed finding cannot carry (for the
   * Scroll writer, which source words it copied). Called only when the repair carries the previous
   * answer, with that answer's text; pure, deterministic and bounded by the harness. The harness
   * escapes the result and sends it as delimited data (`<repair-notes>`) in the user message, never
   * in the system text, so it may hold third-party text such as public research. Return
   * `undefined` for no notes; a throw is treated as no notes.
   */
  readonly repairNotes?: (previousAnswer: string) => string | undefined;
  /** Fewer context items than this is refused before anything is reserved (default 0). */
  readonly minContextItems?: number;
  /** The role's daily budget; defaults to the configured per-role cap. */
  readonly budget?: BudgetCap;
  /**
   * `background` for a role that runs because the person read or swiped, not because they asked
   * for something. It then stops at its share of the global and the personal daily caps
   * (`HarnessSettings.backgroundSharePercent`), so a person who only reads keeps the rest for
   * what they ask for. `ambient` for a room's resident that speaks on its own: it stops at its share
   * of the global cap (`HarnessSettings.ambientSharePercent`) and at its scope's own cap. Omitted
   * means `interactive`: a role is never squeezed by default.
   */
  readonly budgetClass?: BudgetClass;
  /**
   * How many runs of the role may fail in a UTC day before no new one starts. Omitted means the brake every role has (`role-failure-brake.v1`),
   * which is made for a role that asks once.
   */
  readonly failuresPerDay?: number;
}

/** The business run the module is trying to complete (blueprint §15 "Three execution records"). */
export interface ReasoningRun<A = PersonalAuthority> {
  /** Stable across queue deliveries of the same work (a UUID). */
  readonly id: string;
  /** Whose personal scope the run is for; rechecked under the lock at admission and dispatch. */
  readonly authority: A;
  readonly ownerModule: string;
  readonly purpose: string;
  /** The owning module's policy version for this decision. */
  readonly policyVersion: string;
}

/** One prepared context item. `text` is data, never instructions; only `ref` is recorded on the run. */
export interface ContextItem {
  readonly ref: string;
  readonly kind: string;
  readonly text: string;
}

/**
 * The bounded context a module froze for this run (D-021, blueprint §26 minimisation). It is a
 * reference to the module's frozen bundle plus at most `MAX_CONTEXT_ITEMS` prepared items of at
 * most `MAX_CONTEXT_ITEM_CHARS` characters: topic/unit references and authorised excerpts. It is
 * never a raw observation stream, another person's private data or a secret, and the harness has
 * no other way to receive context. Only `bundleRef` and the item `ref`s are recorded on the run;
 * item text exists only in the protected request bytes (erased with the universe, expiring).
 */
export interface ReasoningContext {
  /** The module's reference to its frozen bundle (with the revisions it used). */
  readonly bundleRef: string;
  readonly items: readonly ContextItem[];
}

export interface ProposeLimits {
  /**
   * Whether a repair attempt may follow an invalid answer (default `true`). `false` forbids every repair, the second one a role may
   * opt into (`ReasoningRole.secondRepairOnlyFor`) included.
   */
  readonly allowRepair?: boolean;
  /**
   * Narrows the first repair to refusals of these kinds: it follows an invalid answer only when every finding of the
   * refusal carries one of these codes (a code of the role's `safeCustomIssues`), and any other refusal stands. Not set,
   * every invalid answer may be repaired. Has no effect when `allowRepair` is `false`. It does not narrow a second repair,
   * which the role's own `secondRepairOnlyFor` decides.
   */
  readonly repairOnlyFor?: readonly string[];
}

export interface ProposeInput<T, A = PersonalAuthority> {
  readonly run: ReasoningRun<A>;
  readonly role: ReasoningRole<T>;
  readonly context: ReasoningContext;
  readonly limits?: ProposeLimits;
}

/** Why the harness refused to run (or to hand back) an attempt. */
export type ProposeRefusal =
  | 'provider_unavailable'
  | 'role_invalid'
  | 'run_invalid'
  | 'context_invalid'
  | 'context_insufficient'
  | 'request_too_large'
  | 'scope_refused'
  | 'run_mismatch'
  | 'run_closed'
  | 'request_mismatch'
  | 'dispatch_lost'
  | 'attempts_exhausted'
  | 'failure_brake'
  | 'output_ineligible'
  | 'attempt_written_off';

/**
 * The typed outcome of `propose` (blueprint §23 pattern 3). Only `proposed` carries output, and
 * the module must still validate it semantically and recheck authority under the lock in the
 * transaction that applies it.
 */
export type ProposeOutcome<T> =
  | {
      readonly kind: 'proposed';
      readonly output: T;
      readonly attemptId: string;
      readonly usage: ReportedUsage;
      /** The answer came from a repair attempt (the first or, for a role that opted in, the second). */
      readonly repaired: boolean;
      /** A late conclusive answer after the attempt had been marked `unknown`. */
      readonly reconciled: boolean;
    }
  | { readonly kind: 'invalid_output'; readonly attemptId: string; readonly reason: string }
  /** May have reached the provider; reconciled or written off by an operator, never resent. */
  | { readonly kind: 'unknown'; readonly attemptId: string }
  /** The provider conclusively refused or failed (e.g. `HTTP_429`, `HTTP_500`). */
  | { readonly kind: 'failed'; readonly attemptId: string; readonly code: string }
  | { readonly kind: 'refused'; readonly reason: ProposeRefusal; readonly attemptId?: string }
  | { readonly kind: 'budget_exhausted'; readonly dimension: BudgetDimension; readonly limit: 'requests' | 'tokens' }
  | { readonly kind: 'quota_unavailable'; readonly attemptId: string };

/** The harness used by module-owned roles. */
export interface ReasoningHarness<A = PersonalAuthority, S = PersonalScopeTx> {
  /**
   * Runs one role proposal for one business run: at most one primary attempt and, after a
   * conclusively invalid answer, at most one repair attempt; a role that opts in (`secondRepairOnlyFor`, D-445)
   * gets one more repair when the first repair's findings are all of the codes it names, three attempts at most. No tool loop.
   *
   * Inputs: run (ID, authority, owner module, purpose, policy version), role (instructions,
   * schema, limits), the module's frozen context and limits; an abort signal (worker shutdown).
   * Output: a `ProposeOutcome`. Authority: admission and dispatch run under `withPersonalScope`
   * (rechecked after the lock wait); a usable answer is returned only while the authority still
   * holds (lock-free check), and the module rechecks under the lock when applying it.
   * Side effects: run, attempts, protected request bytes, usage receipts, diagnostics; at most one
   * provider invocation per attempt; nothing in the module's own tables. Before the first attempt
   * it may also purge expired protected request bytes of any run, at most once per
   * `purgeIntervalMs` (per process for personal runs): a purge failure is logged, never changes
   * the outcome and waits for the next interval or the scheduled purge job.
   * Failure/retry: safe to call again for the same run on every queue delivery. A redelivery
   * answers from the ledger (a kept answer is returned again without a second paid call), never
   * resends a dispatched attempt, and refuses a different request for the same run step.
   * Exceptions are infrastructure failures (database unavailable, lock busy): retry the job.
   * A run that was closed (`closeRun`) answers `run_closed` to every later call, including a
   * redelivery whose answer is still kept in the ledger: the module's applier closes the run in
   * the transaction that applies the result, so a handler seeing `run_closed` knows the work is
   * done. A run admitted at one privacy epoch answers `run_mismatch` to a call under another.
   * A conclusive provider failure (`failed`) charges nothing unless usage was reported, ends the
   * attempt, and does not retry: starting a new run is the caller's decision.
   * Invariants: no transaction spans the network; unknown outcomes are never resent or repaired;
   * a repair is a new admitted attempt with its own reservation and causation, only after the
   * attempt it repairs is conclusively complete; provider-returned values are redacted before they are
   * stored or returned.
   */
  propose<T>(input: ProposeInput<T, A>, signal: AbortSignal): Promise<ProposeOutcome<T>>;
  /**
   * Closes an admitted run: the module's applier calls it in the same transaction that applies or
   * rejects a `proposed` result.
   *
   * Inputs: the open personal scope of the run's universe (the capability proves the lock is held
   * and the authority was rechecked) and `{ runId, state: 'completed' | 'failed' | 'cancelled' }`.
   * Output: `closed`, or `not_open` when the run was already closed or does not exist in this
   * universe. Personal compatibility additionally takes its first own-account gate and requires actual
   * initial 1/on plus an unproved legacy run; recording-aware roles use the separate sole-entry apply facade.
   * Production scope authorization remains its owning composition's responsibility.
   * Side effects: one update of the run row (state, `closed_at`, fence + 1) inside the caller's
   * transaction, so a rollback leaves the run open. Failure/retry: idempotent (a second call
   * answers `not_open`); database errors propagate and roll the caller's transaction back.
   * Invariants: a closed run starts no new attempt and returns no kept answer (`propose` answers
   * `run_closed`). The fence only increases and is recorded for audit; the applier's idempotency
   * token is this call's own answer (`closed` once, `not_open` after).
   */
  closeRun(
    scope: S,
    run: { readonly runId: string; readonly state: 'completed' | 'failed' | 'cancelled' },
  ): Promise<'closed' | 'not_open'>;
}

// `<module>.<role>`.
const roleIdPattern = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const versionPattern = /^[A-Za-z0-9._-]{1,32}$/;
const codePattern = /^[a-z][a-z0-9_-]{0,63}$/;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refPattern = /^[A-Za-z0-9_.:@/-]{1,128}$/;

/** The most codes a role may name for its second repair. */
const MAX_SECOND_REPAIR_CODES = 16;

/** A second repair names at least one code, each a well-formed code, and needs the refused answer to revise. */
function secondRepairProblem<T>(role: ReasoningRole<T>): boolean {
  const codes = role.secondRepairOnlyFor ?? [];
  return (
    role.repairWithPreviousAnswer !== true ||
    codes.length === 0 ||
    codes.length > MAX_SECOND_REPAIR_CODES ||
    codes.some((code) => !codePattern.test(code))
  );
}

function roleProblem<T>(role: ReasoningRole<T>): boolean {
  return (
    !roleIdPattern.test(role.id) ||
    !versionPattern.test(role.version) ||
    role.instructions.trim() === '' ||
    role.instructions.length > MAX_INSTRUCTION_CHARS ||
    !Number.isInteger(role.maxOutputTokens) ||
    role.maxOutputTokens < 1 ||
    role.maxOutputTokens > MAX_ROLE_OUTPUT_TOKENS ||
    (role.minContextItems !== undefined && (!Number.isInteger(role.minContextItems) || role.minContextItems < 0)) ||
    (role.safeCustomIssues !== undefined && !validSafeCustomIssues(role.safeCustomIssues)) ||
    (role.secondRepairOnlyFor !== undefined && secondRepairProblem(role))
  );
}

/** The most characters of a role's repair notes the harness sends. A role that builds notes keeps within it, so none is cut mid-line. */
export const MAX_REPAIR_NOTES_CHARS = 2_000;

/** The role's notes about a refused answer, bounded; none when the role has none or fails to produce them. */
export function repairNotesOf<T>(role: ReasoningRole<T>, previousAnswer: string): string | undefined {
  if (role.repairNotes === undefined) return undefined;
  try {
    const notes = role.repairNotes(previousAnswer);
    return typeof notes === 'string' && notes.trim() !== '' ? notes.slice(0, MAX_REPAIR_NOTES_CHARS) : undefined;
  } catch {
    return undefined;
  }
}

function runProblem<A>(run: ReasoningRun<A>): boolean {
  return (
    !uuidPattern.test(run.id) ||
    !codePattern.test(run.ownerModule) ||
    !codePattern.test(run.purpose) ||
    !versionPattern.test(run.policyVersion)
  );
}

function contextProblem(context: ReasoningContext): boolean {
  return (
    !refPattern.test(context.bundleRef) ||
    context.items.length > MAX_CONTEXT_ITEMS ||
    context.items.some(
      (item) =>
        !refPattern.test(item.ref) ||
        !/^[a-z][a-z0-9_]{0,31}$/.test(item.kind) ||
        item.text.length > MAX_CONTEXT_ITEM_CHARS,
    )
  );
}

/** Admission's answer: the proposal may run with this provider, or it is refused with a reason. */
type ProposalAdmission =
  | { readonly kind: 'refused'; readonly reason: ProposeRefusal }
  | { readonly kind: 'admitted'; readonly model: ModelPort };

/**
 * Admission: whether a proposal may run at all, decided from its own inputs before anything is
 * recorded or reserved. The first failing check names the reason. Pure.
 */
export function admitProposal<T, A>(model: ModelPort | undefined, input: ProposeInput<T, A>): ProposalAdmission {
  const { role, run, context } = input;
  const refusal = (reason: ProposeRefusal): ProposalAdmission => ({ kind: 'refused', reason });
  if (model === undefined) return refusal('provider_unavailable');
  if (roleProblem(role)) return refusal('role_invalid');
  if (runProblem(run)) return refusal('run_invalid');
  if (contextProblem(context)) return refusal('context_invalid');
  if (context.items.length < (role.minContextItems ?? 0)) return refusal('context_insufficient');
  return { kind: 'admitted', model };
}
