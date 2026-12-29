import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import type { LookRequest } from '@knowscroll/backend/modules/content';
import { makeRunScrollProduction, produceScrollUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import {
  askingInPlainWords,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';
import type { ProductionReasoningHarness } from '@knowscroll/backend/reasoning';
import type { ResearchPage } from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import {
  Recorded,
  recordProgram,
} from '../../../packages/backend/src/modules/content/production/story/sketch/record-program.js';
import type { TestDatabase } from './database.js';
import { fixtureModel, fixtureSettings, silent } from './fixture-model.js';
import type { FixtureScenario } from './fixture-model-port.js';
import { answerOfStory, PROGRAM, seenBy, stepOf, storyResearchFor } from './story-model.js';

/** The fixture model's quota observation per attempt. */
export type QuotaScript = NonNullable<Parameters<typeof fixtureModel>[1]>['quota'];

/** What answers one question about a story. It is given the words of the question, which name the step. */
export type StoryAnswer = (user: string) => FixtureScenario | Promise<FixtureScenario>;

/**
 * The production job that makes a story, over models of this file and real PostgreSQL (CI fixture, never provider output). No browser runs: a
 * picture is the words of its beat, so a changed beat is a changed picture, and the one program there is runs right here.
 */
export function fixtureStoryWorker(
  database: Pick<TestDatabase<Database>, 'db'>,
  options: {
    readonly answer?: StoryAnswer;
    readonly budget?: { readonly requestsPerDay: number; readonly tokensPerDay: number };
    readonly quota?: QuotaScript;
    readonly research?: (url: string, characters: number) => Promise<ResearchPage>;
    /** The caps and brakes of the harness, where a test is about them. */
    readonly settings?: Parameters<typeof postgresProductionHarnessPorts>[0]['settings'];
    /** Another harness over the same model, to simulate a crash or a refusal of the ledger. */
    readonly harness?: (harness: ProductionReasoningHarness) => ProductionReasoningHarness;
  } = {},
) {
  const answer = options.answer ?? answerOfStory;
  /** The step of every question asked, and the whole of every question for a plan. */
  const asked: string[] = [];
  const planned: string[] = [];
  /** How long it waited before each further try of a question. No time passes in a test. */
  const waited: number[] = [];
  let photographs = 0;
  const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5_000 });
  const harnessOver = (model: ModelPort) =>
    makeProductionReasoningHarness(
      postgresProductionHarnessPorts({
        db: database.db,
        withProductionScope: withScope,
        enabled: true,
        model,
        logEvent: silent,
        settings: options.settings ?? fixtureSettings,
      }),
    );
  /** A program is asked for in plain words, without the name of its step in them. */
  const named = (model: string, script: StoryAnswer, unnamed = ''): ModelPort => ({
    ...fixtureModel(
      (_sequence, call) => {
        const step = stepOf(call.request.user) || unnamed;
        asked.push(step);
        if (step.startsWith('plan')) planned.push(call.request.user);
        return script(call.request.user);
      },
      options.quota === undefined ? {} : { quota: options.quota },
    ),
    provider: 'minimax',
    model,
  });
  const plain = harnessOver(named('MiniMax-M3.1-Flash', answer));
  const harness = options.harness?.(plain) ?? plain;
  const produce = produceScrollUseCase({
    db: database.db,
    authority: { scopeId: 'scroll-supply', generation: 1 },
    withScope,
    harness,
    research: options.research ?? ((url, characters) => Promise.resolve(storyResearchFor(url, characters))),
    story: {
      harness,
      model: 'MiniMax-M3.1-Flash',
      eyeModel: 'MiniMax-M3',
      eyeFor: (request: LookRequest) =>
        harnessOver(named('MiniMax-M3', () => ({ kind: 'success', text: seenBy(request) }))),
      programmerFor: (request) =>
        harnessOver(
          askingInPlainWords(
            named('MiniMax-M3.1-Flash', () => ({ kind: 'success', text: PROGRAM }), 'program'),
            request,
          ),
        ),
      record: (order) => Promise.resolve(Recorded.parse(recordProgram(order))),
      draw: ({ stages }) =>
        Promise.resolve(
          stages.flatMap(({ beats }) =>
            beats
              .filter((beat) => !('shot' in beat && beat.shot === 'quote'))
              .map((beat) => {
                const drawing = JSON.stringify(beat);
                // No two photographs of a drawing are the same, as with a real browser.
                photographs += 1;
                return {
                  paragraph: beat.p,
                  jpeg: Buffer.from(`${drawing} ${String(photographs)}`).toString('base64'),
                  drawing,
                };
              }),
          ),
        ),
      photographForLinks: ({ title }) => Promise.resolve(Buffer.from(title)),
      budget: options.budget ?? { requestsPerDay: 1_000, tokensPerDay: 100_000_000 },
      wait: (milliseconds) => {
        waited.push(milliseconds);
        return Promise.resolve();
      },
    },
  });
  return {
    asked,
    planned,
    waited,
    produce,
    run: makeRunScrollProduction(produce),
  };
}
