import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { estimateRegeneration, planRegeneration } from '@knowscroll/backend/modules/content';
import {
  makeReviewGate,
  readLibraryStatus,
  readProducedStoredRecipeKeys,
  readRegenerationFacts,
} from '@knowscroll/backend/modules/content/nest-providers';
import {
  guardedModelPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
} from '@knowscroll/backend/reasoning/nest-providers';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import type { ScrollV3Plan } from '../../../packages/backend/src/modules/content/domain/library/plan.js';
import { productionStatusCommand, regenerateCommand } from '../../../apps/worker/src/library-operator.js';
import { LIBRARY_SUPPORT_V3_CHECK_VERSION } from '../../../packages/backend/src/modules/content/production/library-support-v3.js';
import { makeProduceScroll } from '../../../packages/backend/src/modules/content/production/produce.js';
import { spikePlanV3 } from '../../../packages/backend/src/modules/content/production/spike-v3/plans.js';
import {
  productionVersionOf,
  SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
  TOPICS,
  WRITER_ROLE_IDS,
  type WriterArm,
} from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel, fixtureSettings, signal, silent } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { answerWith, enableProductionScope, withSupportRepair, writerRequestsOf } from '../support/generated-scroll.js';
import { orrinResearchFor } from '../support/scroll-v2.js';
import { orrinV3 } from '../support/scroll-v3.js';

/**
 * The Sonnet writer's arm of the production version (#895, D-477), through the real production job over real PostgreSQL. The Scrolls are the
 * labelled Orrin fixture; the two "models" are labelled CI fixtures that carry the identity of the real transports (MiniMax's and Anthropic's),
 * so the harness, the ledger, the caps and the publication lineage are exercised as they would be. Nothing here is provider output.
 */
describe('the Sonnet writer arm (labelled CI fixtures, real PostgreSQL)', () => {
  const key = 'seasons-hemispheres';
  const recipe = TOPICS[key];
  const planned = RECIPES[key] as { scrollV3?: ScrollV3Plan };
  const ownPlan = planned.scrollV3;
  beforeAll(() => {
    planned.scrollV3 = spikePlanV3('seasons');
  });
  afterAll(() => {
    planned.scrollV3 = ownPlan;
  });
  let database: TestDatabase<Database>;
  const operator = 'cli:ci-reviewer';

  beforeEach(async () => {
    database = await createTestDatabase<Database>('sonnet_writer_arm');
    await enableProductionScope(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  /** A production use case with MiniMax's writer and, when asked, the Sonnet arm, over fixture transports of those identities. */
  function production(options: {
    readonly minimax?: (sequence: number) => FixtureScenario;
    readonly sonnet?: (sequence: number) => FixtureScenario;
    readonly sonnetBudget?: { readonly requestsPerDay: number; readonly tokensPerDay: number };
  }) {
    const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5000 });
    const harnessOver = (provider: string, model: string, script: (sequence: number) => FixtureScenario) => {
      const fixture = fixtureModel(
        withSupportRepair((sequence) => script(sequence)),
        { label: `${provider}-CI-fixture` },
      );
      const port = guardedModelPort({ ...fixture, provider, model });
      return {
        fixture,
        model,
        harness: makeProductionReasoningHarness(
          postgresProductionHarnessPorts({
            db: database.db,
            withProductionScope: withScope,
            enabled: true,
            model: port,
            logEvent: silent,
            settings: fixtureSettings,
          }),
        ),
      };
    };
    const minimax = harnessOver('minimax', 'MiniMax-M3.1-Flash', options.minimax ?? (() => answerWith(orrinV3())));
    const sonnet =
      options.sonnet === undefined ? undefined : harnessOver('anthropic', 'claude-sonnet-5-5', options.sonnet);
    const produce = makeProduceScroll({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: 1 },
      withScope,
      harness: minimax.harness,
      model: minimax.model,
      ...(sonnet === undefined
        ? {}
        : {
            anthropic: {
              harness: sonnet.harness,
              model: sonnet.model,
              ...(options.sonnetBudget === undefined ? {} : { budget: options.sonnetBudget }),
            },
          }),
      research: (url) => Promise.resolve(orrinResearchFor(url)),
    });
    return {
      produce,
      /** What the writers were asked, live; the writer stage's support check of a draft (D-484) is left out. MiniMax's checks a Sonnet draft too. */
      get minimaxCalls() {
        return writerRequestsOf(minimax.fixture.calls);
      },
      get sonnetCalls() {
        return writerRequestsOf(sonnet?.fixture.calls ?? []);
      },
    };
  }

  const standing = async (arm: WriterArm) => (await readLibraryStatus(database.db, [key], arm))[0]!;
  const jobs = () =>
    database.db
      .selectFrom('content.scroll_production_runs')
      .select(['policy_version', 'take', 'state', 'asset_revision', 'outcomes'])
      .where('topic', '=', key)
      .orderBy('policy_version')
      .orderBy('take')
      .execute();
  const assetState = () =>
    database.db
      .selectFrom('content.assets')
      .select(['status', 'revision'])
      .where('id', '=', recipe.assetId)
      .executeTakeFirst();

  /** The first Scroll is MiniMax's, released: the 55 are in this state when the rewrite starts. */
  async function servedByMiniMax() {
    const run = production({});
    expect(await run.produce(key, false, signal(), true, 1)).toMatchObject({
      outcome: 'published',
      held: true,
      revision: 1,
    });
    expect(
      await makeReviewGate(database.db).release({ assetId: recipe.assetId, revision: 1, decidedBy: operator }),
    ).toMatchObject({ kind: 'released' });
  }

  it('writes a held revision beside the served MiniMax one, under its own version, role id, provider and model, and attributes it', async () => {
    await servedByMiniMax();
    // The arm has its own takes: nothing is spent there yet, and the Scroll that is served makes it available.
    expect(await standing('anthropic')).toMatchObject({ state: 'published', takes: 0, regeneration: 'available' });
    expect(planRegeneration([await standing('anthropic')]).queue).toEqual([{ recipe: key, take: 1 }]);

    const run = production({ sonnet: () => answerWith(orrinV3()) });
    const result = await run.produce(key, false, signal(), true, 1, 'anthropic');
    expect(result).toMatchObject({ outcome: 'published', held: true, take: 1, revision: 2 });
    // Only the arm's model was asked; MiniMax's was not.
    expect(run.sonnetCalls).toHaveLength(1);
    expect(run.minimaxCalls).toHaveLength(0);

    const rows = await jobs();
    expect(rows.map((row) => [row.policy_version, row.take, row.state, row.asset_revision])).toEqual([
      [SCROLL_PRODUCTION_V3_VERSION, 1, 'published', 1],
      [SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, 1, 'published', 2],
    ]);
    // The served revision keeps serving; the new one waits for a person's decision.
    expect(await assetState()).toEqual({ status: 'admitted', revision: 1 });
    expect(await standing('anthropic')).toMatchObject({
      state: 'published',
      takes: 1,
      heldRevision: 2,
      regeneration: 'held',
    });
    expect(await standing('minimax')).toMatchObject({ takes: 1, heldRevision: 2 });

    // The ledger names the arm: its role id, the provider and model of the port.
    const attempts = await sql<{ role_id: string; provider: string; model: string; state: string }>`
      select attempt.role_id, attempt.provider, attempt.model, attempt.state
      from reasoning.production_attempts attempt
      join content.scroll_production_runs job on job.writer_run_id = attempt.run_id
      where job.policy_version = ${SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION}`.execute(database.db);
    expect(attempts.rows).toEqual([
      { role_id: WRITER_ROLE_IDS.anthropic, provider: 'anthropic', model: 'claude-sonnet-5-5', state: 'succeeded' },
    ]);
    expect(WRITER_ROLE_IDS.anthropic).toBe('content.scroll-writer.anthropic');

    // The released lineage accepts it: the Scroll is attributed to its planet and no gap is recorded on the job.
    const sonnetJob = rows.find((row) => row.policy_version === SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION)!;
    expect(JSON.stringify(sonnetJob.outcomes)).not.toContain('attribution_unverified');
    expect(JSON.stringify(sonnetJob.outcomes)).not.toContain('attribution_conflict');
    const provenance = await sql<{
      provenance: { production: { model: string; kind: string; promptVersion: string } };
    }>`
      select provenance from content.asset_provenance where asset_id = ${recipe.assetId} and revision = 2`.execute(
      database.db,
    );
    expect(provenance.rows[0]?.provenance.production).toMatchObject({
      kind: 'model',
      model: 'claude-sonnet-5-5',
      promptVersion: 'scroll-writer-v3.v6',
    });
  });

  it('counts its takes apart from MiniMax’s: a take of one writer never spends one of the other', async () => {
    await servedByMiniMax();
    const first = production({ sonnet: () => answerWith(orrinV3()) });
    expect(await first.produce(key, false, signal(), true, 1, 'anthropic')).toMatchObject({
      outcome: 'published',
      take: 1,
    });
    // A revision waits for a decision, so no take of either writer may start now.
    const refusedSonnet = production({ sonnet: () => answerWith(orrinV3()) });
    expect(await refusedSonnet.produce(key, false, signal(), true, 2, 'anthropic')).toMatchObject({
      outcome: 'take_refused',
    });
    expect(refusedSonnet.sonnetCalls).toHaveLength(0);
    expect(
      await makeReviewGate(database.db).reject({
        assetId: recipe.assetId,
        revision: 2,
        decidedBy: operator,
        reason: 'ci',
      }),
    ).toMatchObject({ kind: 'rejected' });
    // The rejected Sonnet take is spent at its arm and not at MiniMax's.
    expect(await standing('anthropic')).toMatchObject({ takes: 1, takesLeft: 2 });
    expect(await standing('minimax')).toMatchObject({ takes: 1, takesLeft: 2 });
    const second = production({ sonnet: () => answerWith(orrinV3()) });
    expect(await second.produce(key, false, signal(), true, 2, 'anthropic')).toMatchObject({
      outcome: 'published',
      take: 2,
    });
    expect((await jobs()).map((row) => [row.policy_version, row.take])).toEqual([
      [SCROLL_PRODUCTION_V3_VERSION, 1],
      [SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, 1],
      [SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, 2],
    ]);
  });

  it('counts the Sonnet writer under its own daily cap: a spent cap pauses it before anything is sent and leaves MiniMax’s alone', async () => {
    await servedByMiniMax();
    const run = production({
      sonnet: () => answerWith(orrinV3()),
      sonnetBudget: { requestsPerDay: 0, tokensPerDay: 0 },
    });
    expect(await run.produce(key, false, signal(), true, 1, 'anthropic')).toMatchObject({
      outcome: 'paused',
      codes: ['budget_role_requests'],
    });
    expect(run.sonnetCalls).toHaveLength(0);
    // The same scope and the same day: MiniMax's writer, under its own role id, is not held up by it.
    expect(await run.produce(key, false, signal(), true, 2, 'minimax')).toMatchObject({
      outcome: 'published',
      held: true,
    });
    const used = await sql<{ role_id: string; n: string }>`
      select role_id, count(*) as n from reasoning.production_attempts where role_id like 'content.scroll-writer%' group by role_id order by role_id`.execute(
      database.db,
    );
    // MiniMax's two takes, each one request, and none for the Sonnet role: its paused take reserved nothing.
    expect(used.rows.map((row) => [row.role_id, Number(row.n)])).toEqual([[WRITER_ROLE_IDS.minimax, 2]]);
  });

  it('does not write the arm’s job in a process that does not hold the arm: no job row, no request', async () => {
    await servedByMiniMax();
    const run = production({});
    expect(await run.produce(key, false, signal(), true, 1, 'anthropic')).toMatchObject({
      outcome: 'plan_refused',
      codes: ['writer_arm_unavailable'],
    });
    expect((await jobs()).map((row) => row.policy_version)).toEqual([SCROLL_PRODUCTION_V3_VERSION]);
    expect(productionVersionOf(key, 'anthropic')).toBe(SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION);
  });

  it('reads what a rewrite would cost from the served Scroll’s own take, with no model call, and counts the support check once it exists', async () => {
    await servedByMiniMax();
    const facts = await readRegenerationFacts(database.db, [key, 'tides']);
    expect(facts[0]).toMatchObject({ recipe: key, attempts: [{ inputTokens: 40, outputTokens: 12 }] });
    expect(facts[0]?.researchChars).toBeGreaterThan(0);
    expect(facts[0]?.checkerRequests).toBeUndefined();
    // A recipe nobody has produced has no facts, and the estimate then says it used its default.
    expect(facts[1]).toEqual({ recipe: 'tides' });
    const estimate = estimateRegeneration(facts, { writerRequestsPerDay: 150, checkerRequestsPerDay: 100 });
    expect(estimate.recipes.map((row) => [row.recipe, row.basis])).toEqual([
      [key, 'ledger'],
      ['tides', 'default'],
    ]);
    expect(estimate.days).toEqual({ writer: 1, checker: 1, least: 1 });
    // The support check's stored requests of the served revision are used when there are some.
    await sql`insert into content.library_support_checks (asset_id, revision, checker_version, state, code, verdict, policy_version, check_round, batch_failures, sentence_count, batches, requests, sentences, checked_at)
      values (${recipe.assetId}::uuid, 1, ${LIBRARY_SUPPORT_V3_CHECK_VERSION}, 'unchecked', 'revision_too_long', 'unchecked', 'ci', 1, '{}'::jsonb, 0, 0, 11, '[]'::jsonb, now())`.execute(
      database.db,
    );
    expect((await readRegenerationFacts(database.db, [key]))[0]?.checkerRequests).toBe(11);
    expect(await readProducedStoredRecipeKeys(database.db)).toEqual([]);
  });

  describe('the library commands, run against this database with the operator’s environment', () => {
    const printed: Record<string, unknown>[] = [];
    const print = (result: Record<string, unknown>) => void printed.push(result);
    const saved = { ...process.env };
    beforeEach(() => {
      printed.length = 0;
      process.env['KS_WORLD'] = 'ci';
      // The operator's configuration wants a password in the URL; the disposable server trusts every connection.
      process.env['DATABASE_URL'] = database.settings.url.replace('//postgres@', '//postgres:ci@');
      process.env['KS_SCROLL_PRODUCTION_GENERATION'] = '1';
    });
    afterEach(() => {
      for (const name of ['KS_WORLD', 'DATABASE_URL', 'KS_SCROLL_PRODUCTION_GENERATION'])
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
    });

    it('plans the Sonnet arm’s takes apart from MiniMax’s, and prints the cost estimate with no key and no model call', async () => {
      await servedByMiniMax();
      expect(await regenerateCommand({ only: key, writer: 'anthropic', dryRun: true }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({
        command: 'content regenerate',
        writer: 'anthropic',
        dryRun: true,
        wouldQueue: [{ recipe: key, take: 1 }],
      });
      // The estimate: no ANTHROPIC_API_KEY is set in this environment, and nothing is sent.
      expect(process.env['ANTHROPIC_API_KEY']).toBeUndefined();
      expect(
        await regenerateCommand(
          { only: 'all-published', writer: 'anthropic', estimate: true, dryRun: false },
          print,
          silent,
        ),
      ).toBe(0);
      expect(printed.at(-1)).toMatchObject({
        command: 'content regenerate',
        estimate: true,
        writer: 'anthropic',
        wouldQueue: [{ recipe: key, take: 1 }],
        prices: { model: 'claude-sonnet-5-5', asOf: '2026-11-03' },
        totals: { recipes: 1 },
        basisCounts: { ledger: 1, research_size: 0, default: 0 },
        days: { writer: 1, checker: 1 },
      });
      const estimate = printed.at(-1) as { recipes: { recipe: string; usd: number }[]; totals: { usd: number } };
      expect(estimate.recipes.map((row) => row.recipe)).toEqual([key]);
      expect(estimate.totals.usd).toBe(estimate.recipes[0]?.usd);
      // Both flags together, an unknown writer and a missing --only are refused before anything is read.
      expect(await regenerateCommand({ only: key, dryRun: true, estimate: true }, print, silent)).toBe(2);
      expect(await regenerateCommand({ only: key, writer: 'gpt', dryRun: true }, print, silent)).toBe(2);
      expect(await regenerateCommand({ writer: 'anthropic', dryRun: true }, print, silent)).toBe(2);
      // No job row was written by any of it.
      expect((await jobs()).map((row) => row.policy_version)).toEqual([SCROLL_PRODUCTION_V3_VERSION]);
    });

    it('reads the status of each arm apart', async () => {
      await servedByMiniMax();
      expect(await productionStatusCommand({ only: key, writer: 'anthropic' }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({
        command: 'content production-status',
        writer: 'anthropic',
        recipes: [{ recipe: key, takes: 0, regeneration: 'available' }],
      });
      expect(await productionStatusCommand({ only: key }, print, silent)).toBe(0);
      expect(printed.at(-1)).toMatchObject({
        writer: 'minimax',
        recipes: [{ recipe: key, takes: 1 }],
      });
      expect(await productionStatusCommand({ only: key, writer: 'nobody' }, print, silent)).toBe(2);
    });
  });
});
