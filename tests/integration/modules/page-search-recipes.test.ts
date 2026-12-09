import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  guardedModelPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
} from '@knowscroll/backend/reasoning/nest-providers';
import type { WithProductionScope } from '@knowscroll/backend/reasoning';
import { makeProposeRecipes, previewRecipeProposal } from '@knowscroll/backend/modules/content/nest-providers';
import { extractResearch } from '../../../packages/backend/src/infrastructure/research/public-pages.js';
import { recordFoundPage } from '../../../packages/backend/src/modules/content/adapters/research-pages.js';
import { PAGE_SEARCH_POLICY } from '../../../packages/backend/src/modules/content/domain/library/page-search.js';
import { SCROLL_PRODUCTION_VERSION } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel, fixtureSettings, signal, silent } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { answerWith, enableProductionScope } from '../support/generated-scroll.js';

/**
 * The recipe proposal and the pages web search found (#895): the candidates the brief role is shown include the planet's eligible stored pages
 * beside the pages its production jobs froze, newest first, marked as not yet used, at most eight; code still refuses a page that is not one of
 * them. The model is a labelled CI fixture and every page is an authored fixture about an invented moon: nothing here is provider output.
 */
describe('Recipe proposals and pages found by search (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  const PLANET = 'earth.tides';
  const FACET_A = 'earth.tides.forcing';
  const FACET_B = 'earth.tides.alignment';
  const wiki = (title: string) => `https://en.wikipedia.org/wiki/${title}`;
  const HELD_PAGE = wiki('Tidal_bore');
  const fresh = (n: number) => wiki(`Fresh_tide_${String(n)}`);
  const BRIEFS = [
    'Explain how the invented moon Orrin raises two bulges in its seas and why they follow it round. Ask only for what the pages say about the bulges and their timing. Do not claim the sea is pulled flat.',
    'Show why a spring tide on Orrin is the strongest of its month, when the two moons line up. Ask only for what the pages say about alignment and range. Do not offer a forecast.',
    'Explain how the invented moon Orrin locks one face toward its planet over long ages, and why the locked face never changes. Ask only for what the pages say about locking and the face. Do not describe how fast it happens.',
  ] as const;

  let calls: () => number;
  let script: (sequence: number) => FixtureScenario;
  let propose: ReturnType<typeof makeProposeRecipes>;

  const draft = (pages: string[], title: string, brief: string = BRIEFS[0], facetId = FACET_A) => ({
    title,
    facetId,
    brief,
    shape: 'mechanism' as const,
    sections: ['What the two bulges are', 'Why they follow the moon round'],
    pages,
  });

  /** A fixed UTC day each: the request is the same request on the same day, so each test asks on a day of its own. */
  const dayNamed =
    (dayNumber: number, hour = 12) =>
    () =>
      new Date(Date.UTC(2026, 10, dayNumber, hour));

  function proposing(dayNumber: number, options: { readonly storeScope?: WithProductionScope } = {}) {
    const fixture = fixtureModel((sequence) => script(sequence), { label: 'recipe-brief-CI-fixture' });
    const model = guardedModelPort({ ...fixture, provider: 'minimax', model: 'MiniMax-M3.1-Flash' });
    const production = makeWithProductionScope(database.db, { enabled: true, lockTimeoutMs: 5000 });
    const harness = makeProductionReasoningHarness(
      postgresProductionHarnessPorts({
        db: database.db,
        withProductionScope: production,
        enabled: true,
        model,
        logEvent: silent,
        settings: fixtureSettings,
      }),
    );
    calls = () => fixture.calls.length;
    propose = makeProposeRecipes({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: 1 },
      withScope: options.storeScope ?? production,
      harness,
      now: dayNamed(dayNumber),
    });
  }

  /** Stores a page that search found and code read, as eligible with `passages` evidence passages, read a second after the one before. */
  let readAt = 0;
  const found = (url: string, passages = 12) =>
    recordFoundPage(database.db, {
      topicId: PLANET,
      pageUrl: url,
      host: 'en.wikipedia.org',
      foundBy: 'c'.repeat(64),
      policyVersion: PAGE_SEARCH_POLICY.version,
      checkedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, (readAt += 1))),
      verdict: { status: 'eligible', title: `Fresh tide ${url.slice(-2)}`, passages, excerpt: `Opening of ${url}` },
    });

  const frozenContext = async (runId: string) =>
    (
      await sql<{ context: { kind: string; text: string }[] }>`select context from content.recipe_proposals
        where run_id = ${runId}::uuid`.execute(database.db)
    ).rows[0]!.context;
  const preview = (day: number, facetId?: string) =>
    previewRecipeProposal(
      database.db,
      { topicId: PLANET, ...(facetId === undefined ? {} : { facetId }) },
      dayNamed(day, 9),
    );

  beforeAll(async () => {
    database = await createTestDatabase<Database>('page_search_recipes');
    await enableProductionScope(database.db);
    // The pages code already holds for the planet: research frozen on an earlier, finished job of one of its code recipes.
    const page = extractResearch(
      `<html><title>CI fixture page</title><main>${Array.from(
        { length: 12 },
        (_, n) =>
          `<p>Fixture paragraph ${String(n + 1)} of the held page states one invented fact about the moon Orrin.</p>`,
      ).join('')}</main></html>`,
      HELD_PAGE,
      '2026-11-01T00:00:00.000Z',
    );
    await sql`insert into content.scroll_production_runs
      (id, topic, policy_version, take, target_revision, scope_generation, state, writer_run_id, research, completed_at)
      values (${randomUUID()}, 'tides', ${SCROLL_PRODUCTION_VERSION}, 1, 1, 1, 'rejected', ${randomUUID()},
        ${JSON.stringify([page])}::jsonb, now())`.execute(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  it('are the held pages, and nothing is marked new, while search found none', async () => {
    expect(await preview(1)).toMatchObject({ kind: 'dry_run', candidatePages: 1, freshPages: 0 });
  });

  it('list the pages search found first, marked as not yet used, then the old ones, and make a recipe from one', async () => {
    for (let n = 1; n <= 3; n += 1) await found(fresh(n));
    expect(await preview(2, FACET_A)).toMatchObject({ kind: 'dry_run', candidatePages: 4, freshPages: 3 });
    script = () => answerWith({ drafts: [draft([fresh(3)], 'Why the moon Orrin raises two bulges in its seas')] });
    proposing(2);
    const result = await propose({ topicId: PLANET, facetId: FACET_A, dryRun: false }, signal());
    expect(result).toMatchObject({ kind: 'proposed', accepted: [{ facetId: FACET_A, pool: 12 }] });
    expect(calls()).toBe(1);
    if (result.kind !== 'proposed') return;
    const context = await frozenContext(result.runId);
    const pages = context.filter((item) => item.kind === 'candidate_page');
    // Newest first: the page found last, then the others found, then the page a job froze; only the found ones carry the mark.
    expect(pages.map((item) => item.text.split('\n')[0])).toEqual([fresh(3), fresh(2), fresh(1), HELD_PAGE]);
    expect(pages.map((item) => item.text.includes('\nnew: no recipe of this planet rests on this page yet\n'))).toEqual(
      [true, true, true, false],
    );
    expect(context.find((item) => item.kind === 'target')?.text).toContain('Prefer a page marked new');
    // The recipe names the page now: it is no longer new, and it stays a candidate as an old page.
    expect(await preview(2, FACET_A)).toMatchObject({ kind: 'dry_run', candidatePages: 4, freshPages: 2 });
  });

  it('keep at most eight, the fresh ones first', async () => {
    for (let n = 4; n <= 12; n += 1) await found(fresh(n));
    // Eleven are fresh now (the page a recipe names is not): eight are listed and the old pages make no room.
    expect(await preview(3, FACET_B)).toMatchObject({ kind: 'dry_run', candidatePages: 8, freshPages: 8 });
  });

  it('check a paid answer against the pages the model was shown, even when later search pushed them out of the eight', async () => {
    const refusing: WithProductionScope = () =>
      Promise.resolve({ kind: 'refused', refusal: { kind: 'production_disabled' } });
    // The model is shown the eight newest fresh pages and picks the oldest of those eight.
    const picked = fresh(5);
    script = () =>
      answerWith({
        drafts: [draft([picked], 'How the tidal bulges of Orrin stay lined up with its moon', BRIEFS[1], FACET_B)],
      });
    proposing(4, { storeScope: refusing });
    const request = { topicId: PLANET, facetId: FACET_B, dryRun: false };
    expect(await propose(request, signal())).toMatchObject({ kind: 'failed', code: 'scope_refused', closed: false });
    expect(calls()).toBe(1);
    // Meanwhile search finds eight newer pages: the eight the planet lists no longer include the page the model picked.
    for (let n = 13; n <= 20; n += 1) await found(fresh(n));
    expect(await preview(4, FACET_B)).toMatchObject({ kind: 'dry_run', candidatePages: 8 });
    script = () => answerWith({ drafts: [] });
    proposing(4);
    const redelivered = await propose(request, signal());
    // The kept answer came back from the ledger (no second call) and was stored: its page is one the model was shown.
    expect(calls()).toBe(0);
    expect(redelivered).toMatchObject({ kind: 'proposed', accepted: [{ facetId: FACET_B, pool: 12 }] });
    if (redelivered.kind === 'proposed') expect(redelivered.refused['page_not_candidate']).toBeUndefined();
  });

  it('still refuse a page that was not offered and is not held, whatever search found', async () => {
    script = () =>
      answerWith({
        drafts: [
          draft([wiki('Not_offered')], 'A page nobody offered about the tides of Orrin and its seas', BRIEFS[2]),
        ],
      });
    proposing(5);
    expect(await propose({ topicId: PLANET, facetId: FACET_A, dryRun: false }, signal())).toMatchObject({
      kind: 'proposed',
      accepted: [],
      refused: { page_not_candidate: 1 },
    });
  });

  it('refuse a page search found that is on the list but whose count puts the pool out of range', async () => {
    const thin = wiki('Thin_page_with_few_passages');
    await found(thin, 4);
    script = () =>
      answerWith({ drafts: [draft([thin], 'A tide explained from one thin page about Orrin', BRIEFS[2])] });
    proposing(6);
    // It was listed only if it was among the eight newest; make it the newest so the model was shown it.
    expect(await propose({ topicId: PLANET, facetId: FACET_A, dryRun: false }, signal())).toMatchObject({
      kind: 'proposed',
      accepted: [],
      refused: { pool_out_of_range: 1 },
    });
  });
});
