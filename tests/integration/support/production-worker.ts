import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeRunScrollProduction, produceScrollUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import { produceScrollJob, type ProduceScrollJob } from '@knowscroll/backend/modules/content';
import type { ProductionReasoningHarness } from '@knowscroll/backend/reasoning';
import {
  guardedModelPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
} from '@knowscroll/backend/reasoning/nest-providers';
import type { TestDatabase } from './database.js';
import { fixtureModel, fixtureSettings, silent } from './fixture-model.js';
import type { FixtureCall, FixtureScenario } from './fixture-model-port.js';
import type { ResearchPage } from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import { fixtureResearchFor, routedScript, writerView } from './generated-scroll.js';

/** The job of a take by the writer of the document v3, which nothing in the product orders any more (D-526). */
export const oldWriterJob = (recipe: string, take = 1): ProduceScrollJob => produceScrollJob(recipe, take, 'minimax');

/** The fixture model's quota observation per attempt. */
export type QuotaScript = NonNullable<Parameters<typeof fixtureModel>[1]>['quota'];

/**
 * The production job's consumer over a labelled fixture model (CI fixture, never provider output). The
 * transport carries a MiniMax stand-in identity so a publication passes the same identity checks as a
 * real run. `producer` builds the use case over another harness, to simulate a crash.
 */
export function fixtureProductionWorker(
  database: TestDatabase<Database>,
  script: (sequence: number, call: FixtureCall) => FixtureScenario | Promise<FixtureScenario>,
  options: {
    readonly quota?: QuotaScript;
    /** The checker's verdicts; by default every call is consistent. */
    readonly checker?: Parameters<typeof routedScript>[1];
    /** The support checker's replies for an ask order's answer; by default every sentence is supported. */
    readonly support?: Parameters<typeof routedScript>[2];
    /** The library support checker's replies for a stored Scroll revision (D-415); by default every sentence is supported or states no fact. */
    readonly librarySupport?: Parameters<typeof routedScript>[3];
    /** The research fetch; defaults to the authored fixture pages. */
    readonly research?: (url: string) => Promise<ResearchPage>;
  } = {},
) {
  const routed = routedScript(script, options.checker, options.support, options.librarySupport);
  const fixture = fixtureModel(routed.script, {
    label: 'production-worker-CI-fixture',
    ...(options.quota ? { quota: options.quota } : {}),
  });
  const model = guardedModelPort({ ...fixture, provider: 'minimax', model: 'MiniMax-M3.1-Flash' });
  const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5000 });
  const harness = makeProductionReasoningHarness(
    postgresProductionHarnessPorts({
      db: database.db,
      withProductionScope: withScope,
      enabled: true,
      model,
      logEvent: silent,
      settings: fixtureSettings,
    }),
  );
  // The fixture answers as the writer of the document v3 does, so that is who is asked unless a test names another.
  const producer = (overrides: { readonly harness?: ProductionReasoningHarness } = {}) => {
    const produce = produceScrollUseCase({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: 1 },
      withScope,
      harness: overrides.harness ?? harness,
      model: model.model,
      research: options.research ?? ((url) => Promise.resolve(fixtureResearchFor(url))),
    });
    const asOldWriter: typeof produce = (key, dryRun, signal, resume, take, arm = 'minimax') =>
      produce(key, dryRun, signal, resume, take, arm);
    return asOldWriter;
  };
  return {
    /** The model, whose `calls` are the writer's requests only (the writer stage's support check, D-484, is in `supportRepairCalls`). */
    fixture: writerView(fixture),
    supportRepairCalls: routed.supportRepairCalls,
    /** The writer's requests only, the answer checker's only, the support checker's only and the library support checker's only (live). `fixture.calls` holds all. */
    writerCalls: routed.writerCalls,
    checkerCalls: routed.checkerCalls,
    supportCalls: routed.supportCalls,
    librarySupportCalls: routed.librarySupportCalls,
    harness,
    producer,
    run: makeRunScrollProduction(producer(), { madeToOrderEnabled: true, arms: ['minimax'] }),
  };
}
