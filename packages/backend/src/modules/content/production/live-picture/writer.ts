import { z } from 'zod';
import type {
  BudgetCap,
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import {
  essayText,
  exampleText,
  judgeFixText,
  repairText,
  type WriterContextItem,
} from '../../domain/live-picture/request.js';
import { LIVE_PICTURE_WRITER_INSTRUCTIONS } from '../../domain/live-picture/writer-instructions.js';
import { NO_SPEND, type Usage, type WriteOutcome, type WriteProgram, type WriteRequest } from './types.js';

/**
 * The live code writer (#895, D-480): MiniMax writes a program for one picture through the production harness and its ledger, under a role id
 * and a daily cap of its own. One call is one run with one attempt and no harness repair: the generator's own repair rounds (the checker's exact
 * fault lines, sent as a new request) are the loop; a repair the harness did on its own would send the request again for a schema fault the
 * checker will find anyway. The role asks for 32,000 output tokens, as the prototype had to (thinking used up 16,000 often). Its harness is
 * given the streamed MiniMax port (`configuredLivePictureWriterPort`, D-485), so an answer that takes over 300 s still arrives.
 */

export const LIVE_PICTURE_WRITER_ROLE_ID = 'content.live-picture-writer';
/** The role's version: its instructions and answer shape. Change it with `writer-instructions.ts`. */
export const LIVE_PICTURE_WRITER_VERSION = 'live-writer.v2';
/** The policy version recorded on every run. */
const POLICY_VERSION = 'live-picture.v1';
/**
 * What a run is for, recorded on it: the ordinary request (a first answer, or a repair from the checker's faults) or the judge-fix round's
 * (#895, Q44 A), so the ledger tells the extra round's requests apart. The role, its cap and its harness are the same.
 */
export const LIVE_PICTURE_WRITE_PURPOSE = 'live-picture-write';
export const LIVE_PICTURE_JUDGE_FIX_PURPOSE = 'live-picture-judge-fix';
/** Thinking counts against this: the prototype saw 16,000 tokens of thinking often. */
export const LIVE_PICTURE_WRITER_MAX_OUTPUT_TOKENS = 32_000;
/** The most characters of a program the answer may carry; the store's own check (16,000) is what refuses a long one, with a reason the writer sees. */
const MAX_ANSWER_CODE_CHARS = 24_000;

/** The shape of an answer: the program, and the few words about it. The plan and the numbers are for the model's own care: kept out of anything stored. */
const WriterAnswerSchema = z.object({
  title: z.string().max(400).optional(),
  controls: z.string().max(400).optional(),
  plan: z.unknown().optional(),
  numbers: z.unknown().optional(),
  code: z.string().min(1).max(MAX_ANSWER_CODE_CHARS),
});

export function liveWriterRole(budget?: BudgetCap) {
  return {
    id: LIVE_PICTURE_WRITER_ROLE_ID,
    version: LIVE_PICTURE_WRITER_VERSION,
    instructions: LIVE_PICTURE_WRITER_INSTRUCTIONS,
    outputSchema: WriterAnswerSchema,
    maxOutputTokens: LIVE_PICTURE_WRITER_MAX_OUTPUT_TOKENS,
    effort: 'medium' as const,
    ...(budget === undefined ? {} : { budget }),
  };
}

/**
 * The context of one request: the essay, the examples, and on a repair the answer to fix and the faults found in it. In the judge-fix round
 * (#895) the first request holds the program the judge scored (`judged_answer`) and the judge's scores and fixes (`judge_fixes`); a repair of
 * that round's answer holds the answer to repair and its faults and still the judge's fixes.
 */
export function writerContext(request: WriteRequest): readonly WriterContextItem[] {
  const items: WriterContextItem[] = [{ ref: 'essay:picture', kind: 'essay', text: essayText(request.sample) }];
  request.examples.forEach((example, index) =>
    items.push({ ref: `example:${String(index + 1)}`, kind: 'example', text: exampleText(example) }),
  );
  const fix = request.judgeFix;
  if (fix !== undefined && request.repair === undefined)
    items.push({ ref: 'judged:answer', kind: 'judged_answer', text: JSON.stringify(fix.judged) });
  if (request.repair !== undefined) {
    items.push(
      { ref: 'previous:answer', kind: 'previous_answer', text: JSON.stringify(request.repair.previous) },
      { ref: 'checker:faults', kind: 'checker_faults', text: repairText(request.repair.faultLines) },
    );
  }
  if (fix !== undefined)
    items.push({ ref: 'judge:fixes', kind: 'judge_fixes', text: judgeFixText(fix.scores, fix.total, fix.fixes) });
  return items;
}

export interface HarnessWriterDependencies {
  readonly harness: ProductionReasoningHarness;
  readonly withScope: WithProductionScope;
  readonly authority: ProductionAuthority;
  /** The writer's own daily cap (`KS_REASONING_LIVE_PICTURE_WRITER_*`): without one the role may not run at all. */
  readonly budget: BudgetCap;
  /** A fresh UUID for each call (a run is one request and is never redelivered). */
  readonly newRunId: () => string;
}

/**
 * What a run cost, read from the ledger's own attempt rows (a refused or invalid answer used tokens too). Reading never fails a call: a run the
 * ledger cannot be read for counts as nothing.
 */
export async function spendOfRun(
  deps: {
    readonly harness: ProductionReasoningHarness;
    readonly withScope: WithProductionScope;
    readonly authority: ProductionAuthority;
  },
  runId: string,
): Promise<Usage> {
  try {
    const read = await deps.withScope(deps.authority, (scope) =>
      deps.harness.readProductionRunAccounting(scope, runId),
    );
    if (read.kind !== 'entered' || read.value.kind !== 'accounted') return NO_SPEND;
    return read.value.attempts.reduce<Usage>(
      (sum, attempt) => ({
        requests: sum.requests + 1,
        inputTokens: sum.inputTokens + (attempt.usage.inputTokens ?? 0),
        outputTokens: sum.outputTokens + (attempt.usage.outputTokens ?? 0),
      }),
      NO_SPEND,
    );
  } catch {
    return NO_SPEND;
  }
}

/**
 * Whether an outcome of the harness ends every attempt of a run: a cap is used up, the quota is not there, or the harness refused. An
 * `unknown` outcome (the request left and the deadline passed) is not here: it may have been paid for and is never sent again, but it
 * says nothing about the other attempts' requests, which are separate calls. MiniMax answers took up to 810 s in round 6 (15 of 200 took
 * over 300 s), so one late answer must end only its own attempt.
 */
export const stopsTheRun = (outcome: string): boolean =>
  outcome === 'budget_exhausted' || outcome === 'quota_unavailable' || outcome === 'refused';

/** The `WriteProgram` over the production harness (the MiniMax port). */
export function makeHarnessWriter(deps: HarnessWriterDependencies): WriteProgram {
  return async (request, signal): Promise<WriteOutcome> => {
    const runId = deps.newRunId();
    const outcome = await deps.harness.proposeProduction(
      {
        run: {
          id: runId,
          authority: deps.authority,
          ownerModule: 'content',
          purpose: request.judgeFix === undefined ? LIVE_PICTURE_WRITE_PURPOSE : LIVE_PICTURE_JUDGE_FIX_PURPOSE,
          policyVersion: POLICY_VERSION,
        },
        role: liveWriterRole(deps.budget),
        context: { bundleRef: `live-picture:${runId}`, items: writerContext(request) },
        limits: { allowRepair: false },
      },
      signal,
    );
    const usage = await spendOfRun(deps, runId);
    // An unknown attempt keeps its run open (nothing may resend it); a run already closed has nothing more to do.
    if (outcome.kind !== 'unknown' && !(outcome.kind === 'refused' && outcome.reason === 'run_closed'))
      await deps.withScope(deps.authority, (scope) =>
        deps.harness.closeProductionRun(scope, {
          runId,
          state: outcome.kind === 'proposed' ? 'completed' : 'failed',
        }),
      );
    if (outcome.kind === 'proposed') return { kind: 'written', answer: outcome.output, usage };
    const code =
      outcome.kind === 'failed'
        ? `failed_${outcome.code}`
        : outcome.kind === 'refused'
          ? `refused_${outcome.reason}`
          : outcome.kind === 'budget_exhausted'
            ? `budget_${outcome.dimension}_${outcome.limit}`
            : outcome.kind;
    return {
      kind: 'failed',
      code,
      usage,
      stop: stopsTheRun(outcome.kind),
      ...(outcome.kind === 'unknown' ? { unknown: true } : {}),
    };
  };
}
