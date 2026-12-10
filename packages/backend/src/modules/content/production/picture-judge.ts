import { z } from 'zod';
import type {
  BudgetCap,
  ProductionAuthority,
  ProductionReasoningHarness,
  ReportedUsage,
  WithProductionScope,
} from '../../../reasoning/public.js';

/**
 * The picture judge (#895, D-477): one strict reading of pictures and text by Claude Sonnet, for the operator commands that need a
 * second pair of eyes on something a model drew or a screenshot of something it wrote. The first user is the live-code slice, which has
 * the model write a picture as code, shows the judge screenshots of it and keeps it only on the judge's say. It is generic: the caller
 * brings the instructions (what a good picture is), the question and the pictures, and gets the judge's text back.
 *
 * It runs through the same engine and ledger as every other role: its own role id (`content.picture-judge`) with its own small daily
 * cap, a run per call, one attempt, no repair (a repair would send the pictures again), the usage recorded. The pictures are not in this
 * file's arguments: the harness it is given was built over `withPictures(port, pictures)` (`reasoning/adapters/anthropic/pictures.ts`), so the
 * request the ledger keeps names each picture by hash and the wire request carries the pixels. The context here lists the pictures in
 * the order the model sees them, so the question can say "the second picture".
 */

export const PICTURE_JUDGE_ROLE_ID = 'content.picture-judge';
/** The role's version (its contract: instructions framing and the shape of the answer). */
export const PICTURE_JUDGE_ROLE_VERSION = 'picture-judge.v1';
/** The policy version recorded on the judge's runs. */
const POLICY_VERSION = 'picture-judge.v1';
/** The judge's answer, at most this many characters. */
export const MAX_JUDGE_TEXT_CHARS = 8_000;
/** The most a judgement may take in output tokens, thinking included. */
export const JUDGE_MAX_OUTPUT_TOKENS = 4_000;
/** The most characters of the caller's instructions and of its question. */
export const MAX_JUDGE_INSTRUCTION_CHARS = 8_000;
export const MAX_JUDGE_QUESTION_CHARS = 4_000;

const JudgeAnswer = z.strictObject({ text: z.string().min(1).max(MAX_JUDGE_TEXT_CHARS) });

/** The judge's contract, added after the caller's instructions so no caller can change the shape of the answer. */
const CONTRACT =
  'The pictures in the user message are in the order the context lists them. Look at every one of them before you answer. Answer with one JSON object {"text": "<your judgement as plain text>"} and nothing else: the "text" holds your whole judgement.';

/** The role of one judgement: the caller's instructions under the fixed contract. Strict (high effort), one attempt's worth of output, its own cap. */
export function pictureJudgeRole(instructions: string, budget?: BudgetCap) {
  return {
    id: PICTURE_JUDGE_ROLE_ID,
    version: PICTURE_JUDGE_ROLE_VERSION,
    instructions: `${instructions.trim()}\n\n${CONTRACT}`,
    outputSchema: JudgeAnswer,
    maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
    effort: 'high' as const,
    ...(budget === undefined ? {} : { budget }),
  };
}

/** What a caller asks of the judge. */
export interface PictureJudgeRequest {
  /** What a good result is, and how to judge it: the caller's standard, in plain sentences. */
  readonly instructions: string;
  /** What to decide about these pictures. */
  readonly question: string;
  /** One label for each picture, in the order the harness's port shows them (a state name, a screenshot id). Never the pixels. */
  readonly pictureLabels: readonly string[];
  /** A UUID naming this judgement: the same id on a redelivery answers from the ledger and never sends again. */
  readonly runId: string;
}

export type PictureJudgement =
  /** The judge answered; `text` is its judgement. */
  | { readonly kind: 'judged'; readonly text: string; readonly attemptId: string; readonly usage: ReportedUsage }
  /** Nothing usable came back, and why: the harness's outcome (`budget_exhausted`, `failed`, `unknown`, `invalid_output`, `refused`, …). */
  | { readonly kind: 'not_judged'; readonly outcome: string; readonly code?: string; readonly attemptId?: string };

export interface PictureJudgeDependencies {
  /** The production harness built over the Anthropic port wrapped with the pictures for this call. */
  readonly harness: ProductionReasoningHarness;
  readonly withScope: WithProductionScope;
  readonly authority: ProductionAuthority;
  /** The judge's own daily cap (`KS_REASONING_PICTURE_JUDGE_*`). */
  readonly budget?: BudgetCap;
}

/**
 * Asks the judge once. Never throws for a provider outcome; the run is closed whatever came of it (an `unknown` attempt keeps its run
 * open, as everywhere, so nothing resends it). Inputs beyond their bounds are refused here, before anything is reserved.
 */
export async function judgePictures(
  deps: PictureJudgeDependencies,
  request: PictureJudgeRequest,
  signal: AbortSignal,
): Promise<PictureJudgement> {
  const labels = request.pictureLabels;
  if (
    request.instructions.trim() === '' ||
    request.instructions.length > MAX_JUDGE_INSTRUCTION_CHARS ||
    request.question.trim() === '' ||
    request.question.length > MAX_JUDGE_QUESTION_CHARS ||
    labels.length < 1 ||
    labels.length > 8 ||
    labels.some((label) => !/^[A-Za-z0-9_.:@/ -]{1,64}$/u.test(label))
  )
    return { kind: 'not_judged', outcome: 'refused', code: 'request_invalid' };
  const outcome = await deps.harness.proposeProduction(
    {
      run: {
        id: request.runId,
        authority: deps.authority,
        ownerModule: 'content',
        purpose: 'picture-judge',
        policyVersion: POLICY_VERSION,
      },
      role: pictureJudgeRole(request.instructions, deps.budget),
      context: {
        bundleRef: `picture-judge:${request.runId}`,
        items: [
          {
            ref: `pictures:${request.runId}`,
            kind: 'pictures_in_order',
            text: labels.map((label, index) => `${String(index + 1)}. ${label}`).join('\n'),
          },
          { ref: `question:${request.runId}`, kind: 'question', text: request.question },
        ],
      },
      limits: { allowRepair: false },
    },
    signal,
  );
  const finish = async (state: 'completed' | 'failed'): Promise<void> => {
    await deps.withScope(deps.authority, (scope) =>
      deps.harness.closeProductionRun(scope, { runId: request.runId, state }),
    );
  };
  if (outcome.kind === 'proposed') {
    await finish('completed');
    return { kind: 'judged', text: outcome.output.text, attemptId: outcome.attemptId, usage: outcome.usage };
  }
  // An unknown attempt keeps its run open: nothing may resend it. A run already closed is a redelivery that has nothing more to do.
  if (outcome.kind !== 'unknown' && !(outcome.kind === 'refused' && outcome.reason === 'run_closed'))
    await finish('failed');
  return {
    kind: 'not_judged',
    outcome: outcome.kind,
    ...(outcome.kind === 'failed' ? { code: outcome.code } : {}),
    ...(outcome.kind === 'refused' ? { code: outcome.reason } : {}),
    ...(outcome.kind === 'budget_exhausted' ? { code: `${outcome.dimension}_${outcome.limit}` } : {}),
    ...('attemptId' in outcome && outcome.attemptId !== undefined ? { attemptId: outcome.attemptId } : {}),
  };
}
