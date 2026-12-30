import type { ResearchPage } from '../../../../infrastructure/research/public-pages.js';
import { MAX_STEP_SEQUENCE, type ProductionAuthority, type WithProductionScope } from '../../../../reasoning/public.js';
import type { PhotographForLinks } from '../../adapters/share-picture.js';
import type { StoryPictures } from '../../adapters/story-pictures.js';
import type { CompileOutcome } from '../../application/ports.js';
import { EvidenceRefusal, evidencePassages, STORY_EVIDENCE_PASSAGES, type EvidencePassage } from '../evidence.js';
import { withAccounting } from '../receipts.js';
import {
  PICTURE_CHECK_VERSION,
  STORY_PLAN_VERSION,
  finishStory,
  stageStory,
  tellStory,
  BoundReached,
  type Ask,
  type Eyes,
  type FinishedStory,
} from '../story/index.js';
import type { ProductionRow } from '../store.js';
import type { ProductionSubject } from '../subject.js';
import { STORY_REQUEST_BOUND } from '../topics.js';
import type { ClosingRun, ProduceScrollResult, RoleReceipt } from '../types.js';
import { scrollOfStory } from './story-scroll.js';
import { makeStorySteps, StoryStopped, type AskedStep, type StoryModels, type StorySteps } from './story-steps.js';

/** The writer arm that makes a `scroll-document.v4`: its models, and the names of them for the record. */
export interface StoryArmDependencies extends StoryModels {
  readonly model: string;
  readonly eyeModel: string;
  /** The picture of the finished Scroll that its public link shows in other apps. */
  readonly photographForLinks: PhotographForLinks;
}

export interface StoryStageOperations {
  readonly replayCurrent: (row: ProductionRow) => Promise<ProduceScrollResult>;
  readonly end: (
    row: ProductionRow,
    state: 'rejected' | 'unknown',
    codes: readonly string[],
    receipts: readonly RoleReceipt[],
    closing: readonly ClosingRun[],
  ) => Promise<ProduceScrollResult>;
  readonly publish: (
    subject: ProductionSubject,
    row: ProductionRow,
    receipts: readonly RoleReceipt[],
    authored: unknown,
    compiled: Extract<CompileOutcome, { kind: 'compiled' }>,
    writerRunId: string,
    alsoClose: readonly ClosingRun[],
    pictures: StoryPictures,
  ) => Promise<ProduceScrollResult>;
}

type Made =
  { readonly kind: 'made'; readonly finished: FinishedStory } | { readonly kind: 'refused'; readonly code: string };

async function makeStory(ask: Ask, eyes: Eyes, research: Parameters<typeof tellStory>[1]): Promise<Made> {
  const told = await tellStory(ask, research);
  if (told.kind === 'none') return { kind: 'refused', code: 'story_none' };
  if (told.kind === 'failed') return { kind: 'refused', code: `story_${told.step}` };
  const staged = await stageStory(ask, eyes, told);
  if (staged.kind === 'failed') return { kind: 'refused', code: `story_${staged.step}` };
  return { kind: 'made', finished: await finishStory(ask, research, told, staged, eyes.questionsLeft) };
}

/**
 * The writer stage of the story arm (D-526): the story is told and staged, and stored held, with what the eye said about each picture for
 * whoever reviews it. The verdicts refuse nothing here. A stop of the model or of a budget leaves the job open, to be resumed.
 */
export function makeStoryStage(
  deps: { readonly authority: ProductionAuthority; readonly withScope: WithProductionScope },
  arm: StoryArmDependencies,
  ops: StoryStageOperations,
) {
  const attemptsOf = async (runId: string) => {
    const read = await deps.withScope(deps.authority, (scope) => arm.harness.readProductionRunAccounting(scope, runId));
    return read.kind === 'entered' && read.value.kind === 'accounted' ? read.value.attempts : undefined;
  };

  const usedUp = async (runId: string): Promise<boolean> => {
    const attempts = (await attemptsOf(runId)) ?? [];
    const unsent = attempts.filter(({ state }) => state === 'not_sent').length;
    return unsent >= MAX_STEP_SEQUENCE || attempts.some(({ state }) => state === 'failed' || state === 'written_off');
  };
  const lost = async (runId: string): Promise<boolean> =>
    ((await attemptsOf(runId)) ?? []).some(({ state }) => state === 'dispatched' || state === 'unknown');

  async function stopped(row: ProductionRow, stop: StoryStopped, steps: StorySteps): Promise<ProduceScrollResult> {
    switch (stop.kind) {
      case 'closed':
        return ops.replayCurrent(row);
      case 'paused':
        return {
          outcome: 'paused',
          requestBound: STORY_REQUEST_BOUND,
          runId: row.id,
          take: row.take,
          codes: [stop.code],
        };
      case 'unknown':
        return ops.end(row, 'unknown', [stop.code], [], steps.opened());
      case 'failed':
        return ops.end(row, 'rejected', [stop.code], [], steps.opened());
    }
  }

  return async function writeStory(
    subject: ProductionSubject,
    row: ProductionRow,
    pages: readonly ResearchPage[],
    signal: AbortSignal,
  ): Promise<ProduceScrollResult> {
    let passages: readonly EvidencePassage[];
    try {
      passages = evidencePassages(pages, STORY_EVIDENCE_PASSAGES);
    } catch (error) {
      return ops.end(row, 'rejected', [error instanceof EvidenceRefusal ? error.code : 'evidence_failed'], [], []);
    }
    const job = { id: row.id, planRunId: row.writer_run_id, authority: deps.authority, usedUp, lost };
    const steps = makeStorySteps(arm, job, signal);
    const watch = watching();
    let made: Made;
    try {
      const eyes = {
        questionsLeft: steps.left,
        draw: watch.over(arm.photographer()),
        look: watch.over(steps.look),
        record: watch.over(arm.record),
      };
      made = await makeStory(watch.over(steps.ask), eyes, { brief: subject.brief, passages, pages });
    } catch (error) {
      const broken = watch.broken();
      if (broken instanceof StoryStopped) return stopped(row, broken, steps);
      // Chrome or the database: nothing is known about the story, and the job stays open.
      if (broken !== undefined) throw error;
      const code = error instanceof BoundReached ? 'request_bound' : 'story_check_unreadable';
      return ops.end(row, 'rejected', [code], [], steps.opened());
    }
    if (made.kind === 'refused') return ops.end(row, 'rejected', [made.code], [], steps.opened());
    const { told, staging, verdicts } = made.finished;
    // The run whose plan was followed stands for the job: a plan that had to be mended is a later run than the first.
    const plan = steps.answered().findLast(({ version }) => version === STORY_PLAN_VERSION);
    if (plan === undefined) throw new Error('STORY_WITHOUT_PLAN');
    const compiled = scrollOfStory(
      {
        assetId: subject.identity.assetId,
        revision: row.target_revision,
        explanationUnitId: subject.identity.explanationUnitId,
      },
      made.finished,
      { passages, pages },
      { kind: 'model', runId: plan.runId, steps: stepsOfRecord(plan, steps.answered(), arm) },
    );
    if (compiled.kind === 'refused') {
      const codes = compiled.issues.map(({ code, path }) => `${code}:${path}`);
      return ops.end(row, 'rejected', codes, [], steps.opened());
    }
    const receipt: RoleReceipt = { role: 'writer', kind: 'proposed', attemptId: plan.attemptId };
    return ops.publish(
      subject,
      row,
      [withAccounting(receipt, (await attemptsOf(plan.runId)) ?? [])],
      { plan: told.plan, story: told.story },
      compiled,
      plan.runId,
      steps.opened().filter(({ runId }) => runId !== plan.runId),
      {
        check: { checker: PICTURE_CHECK_VERSION, verdicts },
        share: await arm.photographForLinks({ title: told.story.title, staging }),
      },
    );
  };
}

/** The record names the plan first, then the last answer of each other version. Every single attempt stays in the ledger under the job. */
function stepsOfRecord(
  plan: AskedStep,
  answered: readonly AskedStep[],
  arm: Pick<StoryArmDependencies, 'model' | 'eyeModel'>,
) {
  const recorded = ({ step, version, attemptId }: AskedStep) => ({
    version,
    model: step.startsWith('seen-') ? arm.eyeModel : arm.model,
    attemptId,
  });
  const others = answered.map(recorded).filter(({ version }) => version !== STORY_PLAN_VERSION);
  const last = new Map(others.map((each) => [`${each.version}:${each.model}`, each]));
  return [recorded(plan), ...last.values()];
}

/** Tells a stop of the machine from a verdict of the chain: the chain throws too when a check cannot be read. */
function watching() {
  let broken: unknown;
  return {
    broken: () => broken,
    over:
      <Args extends readonly unknown[], Value>(does: (...args: Args) => Promise<Value>) =>
      async (...args: Args): Promise<Value> => {
        try {
          return await does(...args);
        } catch (error) {
          // At the bound the chain goes on with what it has.
          if (!(error instanceof BoundReached)) broken ??= error;
          throw error;
        }
      },
  };
}
