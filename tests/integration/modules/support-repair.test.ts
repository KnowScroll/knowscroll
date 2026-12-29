import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeReviewGate, readLibraryStatus } from '@knowscroll/backend/modules/content/nest-providers';
import {
  guardedModelPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
} from '@knowscroll/backend/reasoning/nest-providers';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import type { ScrollV3Plan } from '../../../packages/backend/src/modules/content/domain/library/plan.js';
import { makeProduceScroll } from '../../../packages/backend/src/modules/content/production/produce.js';
import { spikePlanV3 } from '../../../packages/backend/src/modules/content/production/spike-v3/plans.js';
import {
  cleanDraft,
  MENDED,
  UNCITED,
  withSentence,
} from '../../../packages/backend/src/modules/content/production/support-repair.fixture.js';
import { supportRepairRunId } from '../../../packages/backend/src/modules/content/production/support-repair-step.js';
import { TOPICS } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel, fixtureSettings, signal, silent } from '../support/fixture-model.js';
import type { FixtureCall, FixtureScenario } from '../support/fixture-model-port.js';
import {
  answerWith,
  enableProductionScope,
  routedScript,
  supportReply,
  supportRequestOf,
} from '../support/generated-scroll.js';
import { LIBRARY_CHECK_RULES } from '../../../packages/backend/src/modules/content/domain/library-support.js';
import { orrinResearchFor } from '../support/scroll-v2.js';

/**
 * The writer stage's support repair (#895, D-484) through the real production job, ledger and publication over real PostgreSQL. The writer and
 * the checker are labelled CI fixtures: the first draft carries one sentence no cited passage states, the checker finds exactly that sentence
 * unsupported, and the repair answers with a sentence a passage does state. Nothing here is provider output; it proves that the job sends the
 * repair once, checks only what changed, names the repaired draft's run as the Scroll's writer and publishes it with its lineage, and rejects a
 * take that still has the sentence.
 */
describe('the support repair of a take (labelled CI fixtures, real PostgreSQL)', () => {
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
  beforeEach(async () => {
    database = await createTestDatabase<Database>('support_repair');
    await enableProductionScope(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const flaggedFirst = withSentence(cleanDraft(), 5, UNCITED);
  const isRepair = (call: FixtureCall) => call.request.system.includes('SUPPORT REPAIR.');

  /** A production use case whose writer answers `first`, then `repaired` when it is sent the repair, and whose checker finds `UNCITED` unsupported. */
  function production(options: {
    readonly first?: unknown;
    readonly repaired: unknown;
    readonly checkerFails?: boolean;
  }) {
    const writer = (_n: number, call: FixtureCall): FixtureScenario =>
      answerWith(isRepair(call) ? options.repaired : (options.first ?? flaggedFirst));
    const routed = routedScript(writer, undefined, undefined, undefined, (_n, call) => {
      if (options.checkerFails === true) return { kind: 'server_error', status: 503 };
      const flagged = Object.fromEntries(
        supportRequestOf(call)
          .sentences.filter((sentence) => sentence.text === UNCITED)
          .map((sentence) => [sentence.n, { kind: 'not_stated', problem: 'No cited passage says this.' }]),
      );
      return supportReply(call, { unsupported: flagged }, LIBRARY_CHECK_RULES);
    });
    const fixture = fixtureModel(routed.script, { label: 'support-repair-CI-fixture' });
    const model = guardedModelPort({ ...fixture, provider: 'minimax', model: 'MiniMax-M3.1-Flash' });
    const withScope = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5000 });
    const produce = makeProduceScroll({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: 1 },
      withScope,
      harness: makeProductionReasoningHarness(
        postgresProductionHarnessPorts({
          db: database.db,
          withProductionScope: withScope,
          enabled: true,
          model,
          logEvent: silent,
          settings: fixtureSettings,
        }),
      ),
      model: model.model,
      research: (url) => Promise.resolve(orrinResearchFor(url)),
    });
    return { produce, routed };
  }

  const jobRow = () =>
    database.db
      .selectFrom('content.scroll_production_runs')
      .select(['id', 'state', 'writer_run_id', 'outcomes', 'asset_revision'])
      .where('topic', '=', key)
      .executeTakeFirstOrThrow();
  const runs = () =>
    sql<{ id: string; purpose: string; state: string }>`
      select id, purpose, state from reasoning.production_runs order by created_at, id`.execute(database.db);

  it('sends a flagged sentence back once, checks only what the repair wrote, and holds the repaired draft with its lineage intact', async () => {
    const run = production({ repaired: withSentence(cleanDraft(), 5, MENDED) });
    const result = await run.produce(key, false, signal(), true, 1);
    expect(result).toMatchObject({ outcome: 'published', held: true, revision: 1 });
    // The writer, three batches of the first check, the repair and one batch of the second: six requests.
    expect(run.routed.writerCalls).toHaveLength(2);
    expect(run.routed.supportRepairCalls).toHaveLength(4);
    expect(isRepair(run.routed.writerCalls[1]!)).toBe(true);
    expect(run.routed.librarySupportCalls).toHaveLength(0);

    const job = await jobRow();
    expect(job.state).toBe('published');
    // The job names the repair's run as its writer, as the answer check's repair run once was.
    expect(job.writer_run_id).toBe(supportRepairRunId(job.id));
    const outcomes = JSON.stringify(job.outcomes);
    expect(outcomes).toContain('draft_unsupported');
    // The Scroll is attributed to its planet: the lineage found exactly one writer receipt and its attempts.
    expect(outcomes).not.toContain('attribution_unverified');
    expect(outcomes).not.toContain('attribution_conflict');
    const receipts = job.outcomes as unknown as readonly {
      role: string;
      kind: string;
      draft?: number;
      flagged?: { text: string }[];
    }[];
    expect(receipts.filter((receipt) => receipt.role === 'writer')).toHaveLength(1);
    const checks = receipts.filter((receipt) => receipt.role === 'support_check');
    expect(checks.map((receipt) => [receipt.kind, receipt.draft])).toEqual([
      ['checked', 1],
      ['checked', 2],
    ]);
    expect(checks[0]?.flagged?.map((sentence) => sentence.text)).toEqual([UNCITED]);
    expect(checks[1]).not.toHaveProperty('flagged');

    // The stored Scroll is the repaired draft: the sentence is gone and the one that took its place is there; its provenance names the repair run.
    const stored = await sql<{
      document: unknown;
      provenance: { production: { runId: string; attemptIds: string[] } };
    }>`
      select revision.document, provenance.provenance
      from content.asset_revisions revision
      join content.asset_provenance provenance on provenance.asset_id = revision.asset_id and provenance.revision = revision.revision
      where revision.asset_id = ${recipe.assetId}::uuid and revision.revision = 1`.execute(database.db);
    const text = JSON.stringify(stored.rows[0]?.document);
    expect(text).not.toContain(UNCITED);
    expect(text).toContain(MENDED);
    expect(stored.rows[0]?.provenance.production.runId).toBe(supportRepairRunId(job.id));
    expect(stored.rows[0]?.provenance.production.attemptIds).toHaveLength(1);

    // Every run the take used is finished: the first draft's and the checks' with it.
    const used = (await runs()).rows;
    expect(used.map((entry) => entry.purpose)).toEqual([
      'scroll-writer',
      'support-repair-check',
      'support-repair-check',
      'support-repair-check',
      'scroll-writer-support-repair',
      'support-repair-check',
    ]);
    expect(used.every((entry) => entry.state === 'completed' || entry.state === 'failed')).toBe(true);
    expect(used.filter((entry) => entry.state === 'failed').map((entry) => entry.purpose)).toEqual(['scroll-writer']);
    expect(await readLibraryStatus(database.db, [key], 'minimax')).toMatchObject([{ state: 'held', job: 'held' }]);
    // A person can release it, and it is served: the repaired draft passes the review gate as any take does.
    expect(
      await makeReviewGate(database.db).release({ assetId: recipe.assetId, revision: 1, decidedBy: 'cli:ci-reviewer' }),
    ).toMatchObject({ kind: 'released' });
  });

  it('rejects a take whose repair leaves the sentence: nothing is stored, the take is spent, and the receipt says what it was rejected for', async () => {
    const run = production({ repaired: flaggedFirst });
    const result = await run.produce(key, false, signal(), true, 1);
    expect(result).toMatchObject({ outcome: 'rejected', codes: ['support_unsupported'] });
    const job = await jobRow();
    expect(job.state).toBe('rejected');
    expect(job.asset_revision).toBeNull();
    const receipts = job.outcomes as unknown as readonly {
      role: string;
      kind: string;
      draft?: number;
      flagged?: { text: string; part: string }[];
    }[];
    const second = receipts.filter((receipt) => receipt.role === 'support_check' && receipt.draft === 2);
    expect(second[0]?.flagged).toMatchObject([{ text: UNCITED, part: 'b4' }]);
    expect(receipts.at(-1)).toMatchObject({ role: 'checks', kind: 'rejected', code: 'support_unsupported' });
    // Both writer runs and the checks are closed with the take, none left open.
    expect((await runs()).rows.every((entry) => entry.state === 'failed' || entry.state === 'completed')).toBe(true);
    const asset = await database.db
      .selectFrom('content.assets')
      .select(['status'])
      .where('id', '=', recipe.assetId)
      .executeTakeFirst();
    expect(asset).toBeUndefined();
    // A second take is allowed: this one was rejected.
    expect((await readLibraryStatus(database.db, [key], 'minimax'))[0]).toMatchObject({ takes: 1, state: 'retryable' });
  });

  it('holds the first draft unchecked, as before, when the checker cannot answer, and says so', async () => {
    const run = production({ repaired: cleanDraft(), checkerFails: true });
    const result = await run.produce(key, false, signal(), true, 1);
    expect(result).toMatchObject({ outcome: 'published', held: true });
    // The first batch with no usable reply makes the check unusable: no repair and no second batch.
    expect(run.routed.writerCalls).toHaveLength(1);
    const job = await jobRow();
    const receipts = job.outcomes as unknown as readonly { role: string; kind: string; code?: string }[];
    expect(receipts.find((receipt) => receipt.role === 'support_check')).toMatchObject({
      kind: 'unchecked',
      code: 'support_check_provider_failed',
    });
    expect(job.writer_run_id).not.toBe(supportRepairRunId(job.id));
  });

  it('sends no repair for a draft the checker finds clean, and a redelivery of the finished job sends nothing', async () => {
    const run = production({ first: cleanDraft(), repaired: cleanDraft() });
    expect(await run.produce(key, false, signal(), true, 1)).toMatchObject({ outcome: 'published', held: true });
    expect(run.routed.writerCalls).toHaveLength(1);
    expect(run.routed.supportRepairCalls).toHaveLength(3);
    const job = await jobRow();
    expect(job.writer_run_id).not.toBe(supportRepairRunId(job.id));
    expect(JSON.stringify(job.outcomes)).not.toContain('draft_unsupported');
    expect(await run.produce(key, false, signal(), true, 1)).toMatchObject({ outcome: 'published', revision: 1 });
    expect(run.routed.writerCalls).toHaveLength(1);
    expect(run.routed.supportRepairCalls).toHaveLength(3);
  });
});
