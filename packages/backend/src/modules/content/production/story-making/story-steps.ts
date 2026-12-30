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
  BoundReached,
  type Ask,
  type Eyes,
  type LookRequest,
  type QuestionsLeft,
  type StepRequest,
} from '../story/index.js';
import { STORY_PRODUCTION_VERSION, STORY_REQUEST_BOUND } from '../topics.js';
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
  /** What photographs the pictures of one story. It keeps every photograph it took, so each story gets a new one. */
  readonly photographer: () => Eyes['draw'];
  readonly record: Eyes['record'];
  /** What all steps together may spend in a day. */
  readonly budget: BudgetCap;
  /** Passes the time between two tries of a question. Ends at once, with an error, when the signal is aborted. */
  readonly wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

/** The job whose questions are asked. */
export interface StoryJob {
  readonly id: string;
  readonly planRunId: string;
  readonly authority: ProductionAuthority;
  /** Whether an earlier delivery got nothing from this run and can get nothing from it any more: the provider refused it, or could not be asked. */
  readonly usedUp: (runId: string) => Promise<boolean>;
  /** Whether this run was sent and nobody knows what came of it. */
  readonly lost: (runId: string) => Promise<boolean>;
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
  /** How many more it may ask before it has to stop. */
  readonly left: QuestionsLeft;
}

export const STORY_ROLE_ID = 'content.story';
/**
 * So many questions may fail in a day before none is asked any more (D-540). Two stories are made at a time, each asks up to a dozen questions at
 * once and each question three times, so ten minutes without the provider cost up to seventy. What a day may cost is bound by its budget.
 */
export const STORY_FAILURES_PER_DAY = 500;
/** The most a model may write for one question. Thinking counts against this. */
export const STORY_ANSWER_TOKENS = 32_000;
const MOST_SEEING_TOKENS = 4_000;
/** A context item holds this many letters, and no more. */
const ITEM_LETTERS = 32_000;
/** How long a question waits before its second and its third try. When the third fails too, the provider is down, and the story pauses. */
const WAITS_MS = [20_000, 120_000] as const;
/** So often may the answer to one question be lost. A lost answer may have been paid for, so a person has to settle the second. */
const MOST_LOST = 2;
/** What the provider says about the question itself. The same question gets the same answer, however often it is asked. */
const WRONG_QUESTION = /^(?:HTTP_4(?:00|13|22)(?:_|$)|REQUEST_|PICTURE_MISSING$)/u;

/** How the context of every run of a job begins. By this the ones that nobody asks for any more are found when the job ends. */
export const bundleOf = (jobId: string): string => `story:${jobId}:`;

/** The name of a try among the runs of a job. The first two have the names they always had, so that a story under way keeps its answers. */
const tryName = (number: number): string => (number === 1 ? '' : number === 2 ? ':again' : `:again-${String(number)}`);

/** What a step ran on: a repair is asked by the step that wrote the words, not by the check that found the fault. */
export function versionOfStep(step: string): string {
  if (step.startsWith('plan')) return STORY_PLAN_VERSION;
  if (step === 'edit') return STORY_EDITOR_VERSION;
  if (/^(?:fit|refit|shorten)(?:-|$)/u.test(step)) return WORDS_TO_PICTURES_VERSION;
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

export function makeStorySteps(models: StoryModels, job: StoryJob, signal: AbortSignal): StorySteps {
  const answered: AskedStep[] = [];
  const opened = new Map<string, ClosingRun>();
  const lost = new Set<string>();
  /**
   * The runs that gave an earlier delivery nothing. They are closed with the job, and take no room from its questions: a provider that was away,
   * or a model that has changed, is no fault of the story.
   */
  const past = new Map<string, ClosingRun>();
  const left = (): number => STORY_REQUEST_BOUND - opened.size - lost.size;

  /**
   * One question. A story is some eighty questions, and neither a lost answer nor an hour without the provider may throw the others away. So a
   * question that failed is asked again after a while, each time as a run of its own, and when the provider stays away the story pauses with
   * every answer it has: the next delivery goes on with a new try. An answer nobody can read is an empty one.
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
    let lostHere = 0;
    let failedHere = 0;
    for (let number = 1; ; number += 1) {
      const runId =
        step === 'plan' && number === 1 ? job.planRunId : stableUuid(`${job.id}:${step}:${asked}${tryName(number)}`);
      if (!opened.has(runId) && !lost.has(runId) && left() <= 0) throw new BoundReached();
      if (await job.usedUp(runId)) {
        if (!opened.has(runId)) past.set(runId, { runId, state: 'failed' });
        continue;
      }
      const pause = WAITS_MS[lostHere + failedHere - 1];
      if (pause !== undefined) await models.wait(pause, signal);
      // A worker that stops, or that lost the lock of this story, says nothing about the provider.
      signal.throwIfAborted();
      opened.set(runId, { runId, state: 'completed' });
      const outcome = await harness.proposeProduction(
        {
          run: {
            id: runId,
            authority: job.authority,
            ownerModule: 'content',
            purpose: 'scroll-story',
            policyVersion: STORY_PRODUCTION_VERSION,
          },
          role: {
            id: STORY_ROLE_ID,
            version: versionOfStep(step),
            instructions: request.system,
            effort: 'medium',
            budget: models.budget,
            failuresPerDay: STORY_FAILURES_PER_DAY,
            ...role,
          },
          context: {
            bundleRef: `${bundleOf(job.id)}${step}`,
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
      // An earlier delivery asked this in other bytes: a photograph differs by a few dots, or the model has changed since. Its answer is not given back.
      const inOtherBytes = outcome.kind === 'refused' && outcome.reason === 'request_mismatch';
      const wasLost = outcome.kind === 'unknown' || (inOtherBytes && (await job.lost(runId)));
      if (inOtherBytes && !wasLost) {
        opened.delete(runId);
        past.set(runId, { runId, state: 'failed' });
        continue;
      }
      if (wasLost) {
        opened.delete(runId);
        lost.add(runId);
        lostHere += 1;
        if (lostHere >= MOST_LOST) throw new StoryStopped('unknown', 'unknown');
        continue;
      }
      failedHere += 1;
      if (!mayPass(outcome) || failedHere > WAITS_MS.length) throw stopOf(outcome);
    }
  }

  return {
    ask: async (step, request) => {
      if (request.reply === 'words') {
        const said = await through(models.programmerFor(request), step, request, '', {
          outputSchema: Said,
          maxOutputTokens: STORY_ANSWER_TOKENS,
        });
        return said?.text ?? '';
      }
      const output = await through(models.harness, step, request, '', {
        outputSchema: Written,
        maxOutputTokens: STORY_ANSWER_TOKENS,
      });
      // The chain reads an empty answer as a wrong one, and asks for it once more in its own words.
      return output === null ? '' : JSON.stringify(output);
    },
    look: async (step, request) => {
      const shows = request.stills.map(({ paragraph, drawing }) => `${paragraph}:${drawing}`).join('\n');
      const output = await through(models.eyeFor(request), step, request, shows, {
        outputSchema: Said,
        maxOutputTokens: MOST_SEEING_TOKENS,
      });
      return output?.text ?? '';
    },
    answered: () => answered,
    opened: () => [...opened.values(), ...past.values()],
    left,
  };
}

/**
 * Whether the same question may get an answer a little later. The brake is one of these: it counts the questions that are under way, too, and two
 * stories ask several at a time.
 */
const mayPass = (outcome: Stop): boolean =>
  outcome.kind === 'failed'
    ? !WRONG_QUESTION.test(outcome.code)
    : outcome.kind === 'refused' && outcome.reason === 'failure_brake';

type Stop = Exclude<ProposeOutcome<unknown>, { readonly kind: 'proposed' | 'invalid_output' | 'unknown' }>;
function stopOf(outcome: Stop): StoryStopped {
  switch (outcome.kind) {
    case 'failed':
      return new StoryStopped(WRONG_QUESTION.test(outcome.code) ? 'failed' : 'paused', outcome.code);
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
