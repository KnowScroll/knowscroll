import type {
  BudgetCap,
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import { JUDGE_INSTRUCTIONS, judgeQuestion, parseVerdict } from '../../domain/live-picture/judge.js';
import { judgePictures } from '../picture-judge.js';
import { spendOfRun, stopsTheRun } from './writer.js';
import type { JudgeOutcome, JudgeProgram } from './types.js';

/**
 * The strict judge of a live code picture over the shared picture judge (#895, D-477, D-480): Sonnet looks at screenshots of the picture at each
 * paragraph (role `content.picture-judge`, its own cap, through the same engine and ledger) and answers in the lines `domain/live-picture/judge.ts`
 * reads. One request per clean attempt.
 */

/** One screenshot as the picture port wants it. */
export interface JudgedPicture {
  readonly mediaType: 'image/jpeg';
  readonly bytes: Uint8Array;
}

export interface HarnessJudgeDependencies {
  /**
   * The production harness over the Anthropic port wrapped with these pictures (`withPictures`): a port is built for one set of pictures, so
   * the harness is built per judgement. Same ledger, scope and caps as every other production harness.
   */
  readonly harnessFor: (pictures: readonly JudgedPicture[]) => ProductionReasoningHarness;
  readonly withScope: WithProductionScope;
  readonly authority: ProductionAuthority;
  /** The judge's own daily cap (`KS_REASONING_PICTURE_JUDGE_*`). */
  readonly budget: BudgetCap;
  readonly newRunId: () => string;
}

export function makeHarnessJudge(deps: HarnessJudgeDependencies): JudgeProgram {
  return async (request, signal): Promise<JudgeOutcome> => {
    const runId = deps.newRunId();
    const harness = deps.harnessFor(
      request.pictures.map((picture) => ({ mediaType: picture.shot.mediaType, bytes: picture.shot.bytes })),
    );
    const judgement = await judgePictures(
      { harness, withScope: deps.withScope, authority: deps.authority, budget: deps.budget },
      {
        instructions: JUDGE_INSTRUCTIONS,
        question: judgeQuestion(request.pictures.map((picture) => ({ label: picture.label, text: picture.paragraph }))),
        pictureLabels: request.pictures.map((picture) => picture.label),
        runId,
      },
      signal,
    );
    const usage = await spendOfRun({ harness, withScope: deps.withScope, authority: deps.authority }, runId);
    if (judgement.kind === 'not_judged')
      return {
        kind: 'not_judged',
        code: judgement.code === undefined ? judgement.outcome : `${judgement.outcome}_${judgement.code}`,
        usage,
        // A request the judge refused as invalid is this one picture's problem, and so is an unknown outcome (never sent again; the other
        // attempts' judgements are separate requests); every other refusal ends the run.
        stop: stopsTheRun(judgement.outcome) && judgement.code !== 'request_invalid',
      };
    const verdict = parseVerdict(judgement.text);
    if (verdict === undefined) return { kind: 'not_judged', code: 'verdict_unreadable', usage, stop: false };
    return { kind: 'judged', verdict, usage };
  };
}
