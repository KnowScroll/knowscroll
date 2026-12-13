import type { ReasoningRole } from '../../../../reasoning/public.js';
import { splitSentences, unsupportedOf, verdictsOf, type SentenceUnderCheck } from '../../../content/public.js';
import {
  ANSWER_MAX_SENTENCES,
  ANSWER_SUPPORT_POLICY,
  type AnswerSupportRecord,
  type CitedPassage,
  type GroundPassage,
} from '../../domain/residents/answer-support.js';
import { sceneRepair, uncitedLines, type PlannedLine, type SceneRules } from '../../domain/residents/scene.js';
import { figureFlags, mergeFlags, supportContext, supportPassagesOf, supportRole } from './answer-check.js';
import type { AnswerModel, ModelRun } from './answer-pipeline.js';
import { unproposedVerdict, type FailedVerdict } from './inhabitant-role.js';
import { sceneContext, type SceneMaterial, type ScenePlanAnswer } from './scene-role.js';

/** What the model steps of a scene or a welcome came to. */
export type ScenePlanResult =
  /** Lines that passed code's checks and the support check, to be said one at a time. */
  | {
      readonly kind: 'planned';
      readonly lines: readonly PlannedLine[];
      readonly attemptId: string;
      readonly support: AnswerSupportRecord;
      readonly runs: readonly ModelRun[];
    }
  /** The residents had nothing worth saying, or nothing the passages support was left: no words are posted, and the call was made. */
  | {
      readonly kind: 'nothing';
      readonly support: AnswerSupportRecord | undefined;
      readonly runs: readonly ModelRun[];
    }
  /** A step failed, was refused or ran out of budget, or the checker gave no usable reply: nothing unchecked is ever posted. */
  | { readonly kind: 'failed'; readonly verdict: FailedVerdict; readonly runs: readonly ModelRun[] };

export interface ScenePlanInput {
  readonly turnId: string;
  readonly role: ReasoningRole<ScenePlanAnswer>;
  readonly material: SceneMaterial;
  readonly ground: readonly GroundPassage[];
  /**
   * What the plan is: a scene, judged again against its rules after the model's own schema (a scene's last line is the one that asks a
   * person in); or a welcome, one line that stands whole or not at all.
   */
  readonly plan: { readonly kind: 'scene'; readonly rules: SceneRules } | { readonly kind: 'greeting' };
  readonly idFor: (name: string) => string;
}

const citedOf = (ground: readonly GroundPassage[], handles: readonly string[]): readonly CitedPassage[] =>
  ground
    .filter((passage) => handles.includes(passage.handle))
    .map(({ assetId, assetRevision, blockId }) => ({ assetId, assetRevision, blockId }));

const record = (
  result: AnswerSupportRecord['result'],
  cited: readonly CitedPassage[],
  flagged: readonly number[],
): AnswerSupportRecord => ({ policy: ANSWER_SUPPORT_POLICY, result, cited, flagged });

/**
 * The model steps of one scene or welcome, outside any transaction (v6 5.4): one call plans the lines, then code checks them, then
 * one call of the shared support check reads every line that rests on a passage against the passages it cites (D-250, D-301).
 * Two paid calls and the harness's one repair of each, never a rewrite. A line that states something with no passage under it is cut
 * by code before the checker is paid for; a line the checker or the figure rule flags is cut after. What stays is judged by the scene's
 * own rules again, so cutting a line can end a scene (one resident twice in a row, no closing question, fewer than two lines) but never
 * leaves one that the rules would have refused. A step that failed, was refused or ran out of budget, or a checker that gave no
 * usable reply, ends it `failed`: nothing unchecked is ever posted, and an attempt of unknown outcome is never resent.
 */
export async function planScene(
  model: AnswerModel,
  input: ScenePlanInput,
  signal: AbortSignal,
): Promise<ScenePlanResult> {
  const runs: ModelRun[] = [];
  const { outcome, run } = await model(
    {
      step: 'write',
      runId: input.turnId,
      role: input.role,
      context: sceneContext(input.material, input.ground),
      allowRepair: true,
    },
    signal,
  );
  runs.push(run);
  if (outcome.kind !== 'proposed') return { kind: 'failed', verdict: unproposedVerdict(outcome), runs };
  if (outcome.output.kind === 'nothing_to_add') return { kind: 'nothing', support: undefined, runs };
  const lines = outcome.output.lines;
  const attemptId = outcome.attemptId;

  // The schema already held the rules; they are held again here, because what is posted rests on this function and not on the schema.
  const uncited = uncitedLines(lines);
  const flaggedLines = new Set<number>(uncited);

  // The sentences of every line that rests on a passage, numbered across the scene, each with the passages its line cites.
  const sentences: SentenceUnderCheck[] = [];
  const lineOfSentence = new Map<number, number>();
  for (const [index, line] of lines.entries()) {
    if (flaggedLines.has(index) || line.cites.length === 0) continue;
    for (const text of splitSentences(line.text)) {
      const number = sentences.length + 1;
      sentences.push({ number, text, cites: line.cites });
      lineOfSentence.set(number, index);
    }
  }
  if (sentences.length > ANSWER_MAX_SENTENCES) return failedClosed(runs);
  const passages = supportPassagesOf(input.ground);
  const byCode = figureFlags(sentences, passages);
  let checked: readonly { readonly number: number }[] = byCode;
  if (sentences.length > 0) {
    const check = await model<Parameters<typeof verdictsOf>[0]>(
      {
        step: 'check',
        runId: input.idFor(`rooms-scene:${input.turnId}:check`),
        role: supportRole('unprompted', sentences, passages),
        context: supportContext(input.turnId, 1, sentences, passages),
        allowRepair: true,
      },
      signal,
    );
    runs.push(check.run);
    if (check.outcome.kind !== 'proposed') {
      // Without a usable check nothing is known about the lines: the figure rule alone cannot clear a scene.
      return failedClosed(runs);
    }
    checked = mergeFlags(byCode, unsupportedOf(verdictsOf(check.outcome.output)));
  }
  for (const flag of checked) {
    const index = lineOfSentence.get(flag.number);
    if (index !== undefined) flaggedLines.add(index);
  }

  const cut = [...flaggedLines].sort((first, second) => first - second);
  const flagged = [cut.length];
  // A welcome is one line: it stands whole or not at all. A scene keeps what is left only if what is left is still a scene.
  const kept =
    input.plan.kind === 'greeting'
      ? cut.length === 0
        ? { ok: true as const, lines }
        : { ok: false as const }
      : sceneRepair(lines, cut, input.plan.rules);
  if (!kept.ok) return { kind: 'nothing', support: record('not_covered', [], flagged), runs };
  const cited = citedOf(input.ground, [...new Set(kept.lines.flatMap((line) => line.cites))]);
  return {
    kind: 'planned',
    lines: kept.lines,
    attemptId,
    support: record('cleared', cited, flagged),
    runs,
  };
}

/** A scene that fails closed because a step could not say whether its lines are supported: nothing is posted, the call was made. */
function failedClosed(runs: readonly ModelRun[]): ScenePlanResult {
  return { kind: 'failed', verdict: { kind: 'failed', dispatched: true }, runs };
}
