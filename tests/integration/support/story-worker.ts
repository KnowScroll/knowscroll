import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import type { LookRequest } from '@knowscroll/backend/modules/content';
import { makeRunScrollProduction, produceScrollUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import {
  askingInPlainWords,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';
import {
  Recorded,
  recordProgram,
} from '../../../packages/backend/src/modules/content/production/story/sketch/record-program.js';
import type { TestDatabase } from './database.js';
import { fixtureModel, fixtureSettings, silent } from './fixture-model.js';
import type { FixtureScenario } from './fixture-model-port.js';
import type { QuotaScript } from './production-worker.js';
import { answerOfStory, PROGRAM, seenBy, stepOf, storyResearchFor } from './story-model.js';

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
  } = {},
) {
  const answer = options.answer ?? answerOfStory;
  /** The step of every question asked, and the whole of every question for a plan. */
  const asked: string[] = [];
  const planned: string[] = [];
  const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5_000 });
  const harnessOver = (model: ModelPort) =>
    makeProductionReasoningHarness(
      postgresProductionHarnessPorts({
        db: database.db,
        withProductionScope: withScope,
        enabled: true,
        model,
        logEvent: silent,
        settings: fixtureSettings,
      }),
    );
  const named = (model: string, script: StoryAnswer): ModelPort => ({
    ...fixtureModel(
      (_sequence, call) => {
        const step = stepOf(call.request.user);
        asked.push(step);
        if (step.startsWith('plan')) planned.push(call.request.user);
        return script(call.request.user);
      },
      options.quota === undefined ? {} : { quota: options.quota },
    ),
    provider: 'minimax',
    model,
  });
  const harness = harnessOver(named('MiniMax-M3.1-Flash', answer));
  const produce = produceScrollUseCase({
    db: database.db,
    authority: { scopeId: 'scroll-supply', generation: 1 },
    withScope,
    harness,
    model: 'MiniMax-M3.1-Flash',
    research: (url, characters) => Promise.resolve(storyResearchFor(url, characters)),
    story: {
      harness,
      model: 'MiniMax-M3.1-Flash',
      eyeModel: 'MiniMax-M3',
      eyeFor: (request: LookRequest) =>
        harnessOver(named('MiniMax-M3', () => ({ kind: 'success', text: seenBy(request) }))),
      programmerFor: (request) =>
        harnessOver(
          askingInPlainWords(
            named('MiniMax-M3.1-Flash', () => ({ kind: 'success', text: PROGRAM })),
            request,
          ),
        ),
      record: (order) => Promise.resolve(Recorded.parse(recordProgram(order))),
      draw: ({ stages }) =>
        Promise.resolve(
          stages.flatMap(({ beats }) =>
            beats
              .filter((beat) => !('shot' in beat && beat.shot === 'quote'))
              .map((beat) => ({ paragraph: beat.p, jpeg: Buffer.from(JSON.stringify(beat)).toString('base64') })),
          ),
        ),
      photographForLinks: ({ title }) => Promise.resolve(Buffer.from(title)),
      budget: options.budget ?? { requestsPerDay: 1_000, tokensPerDay: 100_000_000 },
    },
  });
  return {
    asked,
    planned,
    produce,
    run: makeRunScrollProduction(produce, { madeToOrderEnabled: true, arms: ['story'] }),
  };
}
