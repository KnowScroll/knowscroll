import { createHash } from 'node:crypto';
import { z } from 'zod';
import { stableUuid } from '../../../../infrastructure/ids/index.js';
import type {
  BudgetCap,
  ProductionAuthority,
  ProductionReasoningHarness,
  ProposeOutcome,
} from '../../../../reasoning/public.js';
import {
  EXPERT_READ_VERSION,
  FACT_CHECK_VERSION,
  PICTURE_CHECK_VERSION,
  STAGE_WRITER_VERSION,
  STORY_EDITOR_VERSION,
  STORY_PLAN_VERSION,
  STORY_WRITER_VERSION,
  SKETCH_CHECK_VERSION,
  SKETCH_WRITER_VERSION,
  THING_MAKER_VERSION,
  WORDS_TO_PICTURES_VERSION,
  type Ask,
  type Eyes,
  type LookRequest,
  type StepRequest,
} from '../story/index.js';
import { SCROLL_PRODUCTION_V4_VERSION, STORY_REQUEST_BOUND } from '../topics.js';
import type { ClosingRun } from '../types.js';

/**
 * The questions of a story, asked through the production harness (D-526). Each question is a run of its own, named by the job, the step and what
 * is asked. A job that broke off asks everything again, and the ledger gives the kept answers back for nothing: so it goes on where it stopped.
 */
export interface StoryModels {
  /** Over the streamed port: the model thinks for minutes. It keeps only an answer that is one JSON object. */
  readonly harness: ProductionReasoningHarness;
  /** The same model, for this one question whose answer is a program. */
  readonly programmerFor: (request: StepRequest) => ProductionReasoningHarness;
  /** Over the model that sees, for this one question and its pictures. */
  readonly eyeFor: (request: LookRequest) => ProductionReasoningHarness;
  readonly draw: Eyes['draw'];
  readonly record: Eyes['record'];
  /** What all steps together may spend in a day. */
  readonly budget: BudgetCap;
}

/** Why the making stopped although nothing is wrong with the story. */
export class StoryStopped extends Error {
  constructor(
    readonly kind: 'paused' | 'unknown' | 'closed' | 'failed',
    readonly code: string,
  ) {
    super(`the story stopped: ${kind} (${code})`);
    this.name = 'StoryStopped';
  }
}

export interface AskedStep {
  readonly step: string;
  readonly runId: string;
  readonly version: string;
  readonly attemptId: string;
}

export interface StorySteps {
  readonly ask: Ask;
  readonly look: Eyes['look'];
  /** Every answer that was used, in the order it came. */
  readonly answered: () => readonly AskedStep[];
  /** Every run that has to be closed with the job. One whose answer was lost stays open, so that nothing sends it again. */
  readonly opened: () => readonly ClosingRun[];
}

const ROLE_ID = 'content.story';
/** Thinking counts against this. */
const MOST_TOKENS = 32_000;
const MOST_SEEING_TOKENS = 4_000;
/** A context item holds this many letters, and no more. */
const ITEM_LETTERS = 32_000;
const TRIES = ['', ':again'] as const;

/** What a step ran on: a repair is asked by the step that wrote the words, not by the check that found the fault. */
export function versionOfStep(step: string): string {
  if (step.startsWith('plan')) return STORY_PLAN_VERSION;
  if (step === 'edit') return STORY_EDITOR_VERSION;
  if (step === 'fit' || step.startsWith('fit-')) return WORDS_TO_PICTURES_VERSION;
  if (step === 'draft' || step.startsWith('edit-') || step.startsWith('mended')) return STORY_WRITER_VERSION;
  if (step.startsWith('facts')) return FACT_CHECK_VERSION;
  if (step.startsWith('expert-')) return EXPERT_READ_VERSION;
  if (step.startsWith('pictures')) return STAGE_WRITER_VERSION;
  if (step.startsWith('thing-')) return THING_MAKER_VERSION;
  if (step.startsWith('sketch-')) return SKETCH_WRITER_VERSION;
  if (step.startsWith('right-sketch-')) return SKETCH_CHECK_VERSION;
  if (step.startsWith('seen-') || step.startsWith('right-')) return PICTURE_CHECK_VERSION;
  throw new Error(`no version is known for the story step ${step}`);
}

/** Cut between lines where that is possible, so that a passage stays in one piece. */
export function itemsOf(text: string): readonly string[] {
  const items: string[] = [];
  let rest = text;
  while (rest.length > ITEM_LETTERS) {
    const line = rest.lastIndexOf('\n', ITEM_LETTERS);
    const cut = line > 0 ? line : ITEM_LETTERS;
    items.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return rest === '' ? items : [...items, rest];
}

const Written = z.looseObject({});
const Said = z.strictObject({ text: z.string().min(1) });

export function makeStorySteps(
  models: StoryModels,
  job: { readonly id: string; readonly planRunId: string; readonly authority: ProductionAuthority },
  signal: AbortSignal,
): StorySteps {
  const answered: AskedStep[] = [];
  const opened = new Map<string, ClosingRun>();
  const lost = new Set<string>();

  /**
   * One question. A refusal of the provider is worth one more try, as a run of its own, and so is an answer that was lost on its way: a story
   * is some eighty questions, and one lost answer must not throw the others away. An answer nobody can read is an empty one.
   */
  async function through<Output>(
    harness: ProductionReasoningHarness,
    step: string,
    request: StepRequest,
    shows: string,
    role: { readonly outputSchema: z.ZodType<Output>; readonly maxOutputTokens: number },
  ): Promise<Output | null> {
    const asked = createHash('sha256').update(`${request.system}\n${request.user}\n${shows}`).digest('hex');
    const items = itemsOf(request.user);
    let stop = new StoryStopped('failed', 'not_asked');
    for (const again of TRIES) {
      const runId = step === 'plan' && again === '' ? job.planRunId : stableUuid(`${job.id}:${step}:${asked}${again}`);
      if (!opened.has(runId) && !lost.has(runId) && opened.size + lost.size >= STORY_REQUEST_BOUND)
        throw new StoryStopped('failed', 'request_bound');
      opened.set(runId, { runId, state: 'completed' });
      const outcome = await harness.proposeProduction(
        {
          run: {
            id: runId,
            authority: job.authority,
            ownerModule: 'content',
            purpose: 'scroll-story',
            policyVersion: SCROLL_PRODUCTION_V4_VERSION,
          },
          role: {
            id: ROLE_ID,
            version: versionOfStep(step),
            instructions: request.system,
            effort: 'medium',
            budget: models.budget,
            ...role,
          },
          context: {
            bundleRef: `story:${job.id}:${step}`,
            items: items.map((text, index) => ({
              ref: `${step}:${String(index + 1)}`,
              kind: 'story_step',
              text,
            })),
          },
          limits: { allowRepair: false },
        },
        signal,
      );
      if (outcome.kind === 'proposed') {
        answered.push({ step, runId, version: versionOfStep(step), attemptId: outcome.attemptId });
        return outcome.output;
      }
      opened.set(runId, { runId, state: 'failed' });
      if (outcome.kind === 'invalid_output') return null;
      stop = stopOf(outcome);
      if (outcome.kind === 'unknown') {
        opened.delete(runId);
        lost.add(runId);
      } else if (outcome.kind !== 'failed') throw stop;
    }
    throw stop;
  }

  return {
    ask: async (step, request) => {
      if (request.reply === 'words') {
        const said = await through(models.programmerFor(request), step, request, '', {
          outputSchema: Said,
          maxOutputTokens: MOST_TOKENS,
        });
        return said?.text ?? '';
      }
      const output = await through(models.harness, step, request, '', {
        outputSchema: Written,
        maxOutputTokens: MOST_TOKENS,
      });
      // The chain reads an empty answer as a wrong one, and asks for it once more in its own words.
      return output === null ? '' : JSON.stringify(output);
    },
    look: async (step, request) => {
      const shows = request.stills.map(({ paragraph, jpeg }) => `${paragraph}:${jpeg}`).join('\n');
      const output = await through(models.eyeFor(request), step, request, shows, {
        outputSchema: Said,
        maxOutputTokens: MOST_SEEING_TOKENS,
      });
      return output?.text ?? '';
    },
    answered: () => answered,
    opened: () => [...opened.values()],
  };
}

type Stop = Exclude<ProposeOutcome<unknown>, { readonly kind: 'proposed' | 'invalid_output' }>;
function stopOf(outcome: Stop): StoryStopped {
  switch (outcome.kind) {
    case 'failed':
      return new StoryStopped('failed', outcome.code);
    case 'unknown':
      return new StoryStopped('unknown', 'unknown');
    case 'budget_exhausted':
      return new StoryStopped('paused', `budget_${outcome.dimension}_${outcome.limit}`);
    case 'quota_unavailable':
      return new StoryStopped('paused', outcome.kind);
    case 'refused':
      if (outcome.reason === 'run_closed') return new StoryStopped('closed', outcome.reason);
      // Too many calls failed today. That says nothing about this story.
      if (outcome.reason === 'failure_brake') return new StoryStopped('paused', outcome.reason);
      return new StoryStopped('failed', outcome.reason);
  }
}
