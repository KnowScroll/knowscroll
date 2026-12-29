import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  admitLibraryContinuityUseCase,
  lockCurrentCoverageAuthorities,
  makeReviewGate,
  readAdmittedCoverageMapping,
  readDiscoveryCandidates,
  readEncounterAttribution,
  readEncounterTopics,
  readExactEncounter,
  readLibraryStatus,
  readRegionEncounterCandidates,
  readSavedMetadata,
  readShareableContent,
} from '@knowscroll/backend/modules/content/nest-providers';
import { planLibraryProduction } from '@knowscroll/backend/modules/content';
import { findAssetForAction } from '../../../packages/backend/src/modules/content/adapters/postgres-store.js';
import { chooseScrollRecipe } from '../../../packages/backend/src/modules/content/adapters/production-state.js';
import { makeRenderScroll } from '../../../packages/backend/src/modules/content/adapters/render-scroll.js';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { storyClient as capabilities } from '../support/capabilities.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { seedPerson } from '../support/fixtures.js';
import { enableProductionScope } from '../support/generated-scroll.js';
import { scrollUseCases } from '../support/scroll.js';
import { storeOldRow } from '../support/stored-old-row.js';
import { fixtureStoryWorker } from '../support/story-worker.js';

/**
 * The operator review gate for library Scrolls (D-138). Every Scroll is made by the real production job over a labelled CI fixture model; nothing
 * here is provider output.
 */
describe('The review gate for library Scrolls (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  const gate = () => makeReviewGate(database.db);
  const withScope = () => makeWithPersonalScope(database.db, { lockTimeoutMs: 2000 });
  const operator = 'cli:ci-reviewer';

  beforeAll(async () => {
    database = await createTestDatabase<Database>('review_gate');
    await enableProductionScope(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  /** The job's take of a recipe: it ends held. */
  const make = async (key: RecipeKey, take = 1) => {
    const result = await fixtureStoryWorker(database).produce(key, false, signal(), false, take);
    expect(result).toMatchObject({ outcome: 'published', held: true, take });
    return result.revision!;
  };
  const release = (key: RecipeKey, revision: number, decidedBy = operator) =>
    gate().release({ assetId: RECIPES[key].assetId, revision, decidedBy });
  const assetOf = (key: RecipeKey) =>
    database.db
      .selectFrom('content.assets')
      .select(['status', 'revision', 'availability_revision'])
      .where('id', '=', RECIPES[key].assetId)
      .executeTakeFirst();
  const reviewOf = (key: RecipeKey, revision: number) =>
    database.db
      .selectFrom('content.revision_reviews')
      .selectAll()
      .where('asset_id', '=', RECIPES[key].assetId)
      .where('revision', '=', revision)
      .executeTakeFirst();
  const statusOf = async (key: RecipeKey) => (await readLibraryStatus(database.db, [key]))[0];

  /** What a reader's discovery, exact reads, rendering, coverage and region reads hand out for one revision. */
  async function reachable(key: RecipeKey, revision: number) {
    const recipe = RECIPES[key];
    const ref = { assetId: recipe.assetId, assetRevision: revision };
    const person = await seedPerson(database.db);
    const inScope = async <T>(work: (scope: Parameters<typeof readExactEncounter>[0]) => Promise<T>) => {
      const entered = await withScope()(person.authority, work);
      if (entered.kind !== 'entered') throw new Error('CI scope refused');
      return entered.value;
    };
    const discovered = await inScope((scope) =>
      readDiscoveryCandidates(scope, { languages: ['en'], formats: ['scroll'], capabilities, limit: 100 }),
    );
    const regions = await inScope((scope) =>
      readRegionEncounterCandidates(scope, {
        topicId: recipe.topicId,
        facetId: recipe.facetId,
        truthStatus: 'factual',
        capabilities,
      }),
    );
    const mapping = await inScope((scope) => readAdmittedCoverageMapping(scope, ref));
    const rendition = await makeRenderScroll(database.db)({ assetId: recipe.assetId, revision, capabilities });
    const guess = { ...ref, headRevision: 1, mappingSha256: 'a'.repeat(64) };
    return {
      offered: discovered.filter((encounter) => encounter.assetId === recipe.assetId).map((e) => e.assetRevision),
      exact: (await inScope((scope) => readExactEncounter(scope, { ...ref, capabilities })))?.assetRevision,
      rendered: rendition.kind === 'rendition',
      mapping: mapping.kind,
      regionCandidates:
        regions.kind === 'read'
          ? regions.candidates
              .filter((candidate) => candidate.encounter.assetId === recipe.assetId)
              .map((candidate) => candidate.encounter.assetRevision)
          : 'unsupported',
      locked: await inScope((scope) =>
        lockCurrentCoverageAuthorities(scope, [mapping.kind === 'mapped' ? mapping.head.authority : guess]),
      ),
      shared: (await inScope((scope) => readShareableContent(scope, [ref])))[0]?.status,
      saved: (await inScope((scope) => readSavedMetadata(scope, [ref])))[0]?.availability,
      topics: (await inScope((scope) => readEncounterTopics(scope, ref))).map((topic) => topic.topicId),
      attributed: (await inScope((scope) => readEncounterAttribution(scope, ref)))?.explanationUnitId,
      reportable: (await inScope((scope) => findAssetForAction(scope, recipe.assetId, revision)))?.revisionReleased,
    };
  }

  const invisible = {
    offered: [],
    exact: undefined,
    rendered: false,
    mapping: 'unavailable',
    regionCandidates: [],
    locked: false,
    shared: 'unavailable',
    saved: 'withdrawn',
    topics: [],
    attributed: undefined,
    reportable: false,
  } as const;

  /** What opening the Scroll of a recipe by its address gives a new reader. */
  async function openedBy(key: RecipeKey) {
    const useCases = await scrollUseCases(database);
    try {
      const person = await seedPerson(database.db);
      return await useCases.openExposure(person.authority, {
        commandId: randomUUID(),
        target: { kind: 'scroll', assetId: RECIPES[key].assetId },
        origin: { kind: 'direct' },
        capabilities,
      });
    } finally {
      await useCases.close();
    }
  }

  /** What Create would commission for what this recipe tells. */
  async function chosenFor(key: RecipeKey) {
    const person = await seedPerson(database.db);
    return withScope()(person.authority, (scope) =>
      chooseScrollRecipe(scope, { topicId: RECIPES[key].topicId, facetId: RECIPES[key].facetId }),
    );
  }

  describe('a recipe with no Scroll yet, whose first revision is held', () => {
    const key = 'seasons-hemispheres';
    const { assetId, topicId, facetId, explanationUnitId } = RECIPES[key];

    it('is stored held, with its topic and its coverage, and reads as held and never as published', async () => {
      expect(await make(key)).toBe(1);
      expect(await assetOf(key)).toMatchObject({ status: 'held', revision: 1 });
      expect(await reviewOf(key, 1)).toMatchObject({ state: 'held', decided_at: null, decided_by: null, reason: null });
      const bound = await database.db
        .selectFrom('content.region_bindings')
        .select('facet_id')
        .where('asset_id', '=', assetId)
        .execute();
      expect(bound.map((row) => row.facet_id)).toContain(facetId);

      const status = (await statusOf(key))!;
      expect(status).toMatchObject({ recipe: key, state: 'held', heldRevision: 1 });
      expect(status).not.toHaveProperty('revision');
      expect(planLibraryProduction([status])).toEqual({ queue: [], skipped: [{ recipe: key, reason: 'held' }] });
      // No ask can be answered by a Scroll that waits for a read.
      expect(await chosenFor(key)).toMatchObject({ kind: 'entered', value: { kind: 'none' } });
    });

    it('is invisible to discovery, exact reads, rendering, coverage, regions, sharing and a series', async () => {
      expect(await reachable(key, 1)).toEqual(invisible);
      expect(await openedBy(key)).toEqual({ kind: 'refused', reason: 'asset_not_found' });
      // The series that would carry it is skipped whole while a part is held.
      expect(JSON.stringify(await admitLibraryContinuityUseCase(database.db)({ dryRun: false }))).toContain(key);
      expect(
        await database.db
          .selectFrom('content.series_units')
          .select('asset_id')
          .where('asset_id', '=', assetId)
          .execute(),
      ).toEqual([]);
    });

    it('is listed for the operator with counts and no body text, and shown with its text and its passages', async () => {
      const listed = await gate().list({ all: false });
      expect(listed).toMatchObject([
        { assetId, recipe: key, revision: 1, state: 'held', coverage: 'mapped', servedRevision: null, decidedBy: null },
      ]);
      expect(listed[0]!.words).toBeGreaterThan(100);
      const { document } = await database.db
        .selectFrom('content.asset_revisions')
        .select('document')
        .where('asset_id', '=', assetId)
        .executeTakeFirstOrThrow();
      const first = (document as { paragraphs: { text: string }[] }).paragraphs[0]!.text;
      expect(JSON.stringify(listed)).not.toContain(first.slice(0, 40));

      const shown = await gate().show({ assetId, withSources: true });
      if (shown.kind !== 'shown') throw new Error('CI expected the text');
      expect(shown.text).toContain(first);
      expect(shown.text).toContain('> source passage:');
      expect(await gate().show({ assetId: randomUUID(), withSources: false })).toEqual({
        kind: 'refused',
        reason: 'not_under_review',
      });
    });

    it('is served once an operator releases exactly that revision, and a repeat changes nothing', async () => {
      const before = await assetOf(key);
      expect(await release(key, 2)).toEqual({ kind: 'refused', reason: 'not_under_review' });
      expect(await assetOf(key)).toEqual(before);

      expect(await release(key, 1)).toEqual({ kind: 'released', assetId, revision: 1, replacedRevision: null });
      const released = await reviewOf(key, 1);
      expect(released).toMatchObject({ state: 'released', decided_by: operator, reason: null });
      expect(released?.decided_at).toBeInstanceOf(Date);
      const after = await assetOf(key);
      expect(after).toMatchObject({ status: 'admitted', revision: 1 });
      expect(after!.availability_revision).toBeGreaterThan(before!.availability_revision);
      expect(await reachable(key, 1)).toEqual({
        offered: [1],
        exact: 1,
        rendered: true,
        mapping: 'mapped',
        regionCandidates: [1],
        locked: true,
        shared: 'available',
        saved: 'available',
        topics: [topicId],
        attributed: explanationUnitId,
        reportable: true,
      });
      expect(await statusOf(key)).toMatchObject({ state: 'published', revision: 1 });
      expect(await gate().list({ all: false })).toEqual([]);

      expect(await release(key, 1, 'cli:someone-else')).toMatchObject({ kind: 'already_released', revision: 1 });
      expect(await reviewOf(key, 1)).toEqual(released);
      expect(await assetOf(key)).toEqual(after);
      expect(await gate().list({ all: true })).toMatchObject([
        { state: 'released', decidedBy: operator, servedRevision: 1 },
      ]);
      // A served revision cannot be rejected afterwards.
      expect(await gate().reject({ assetId, revision: 1, reason: 'too late', decidedBy: operator })).toEqual({
        kind: 'refused',
        reason: 'revision_released',
      });
    });
  });

  describe('a recipe that already serves a Scroll and holds a later one', () => {
    const key = 'seasons';
    const { assetId } = RECIPES[key];

    it('keeps serving the first, and shows the held one to nobody', async () => {
      await make(key);
      expect(await release(key, 1)).toMatchObject({ kind: 'released' });
      expect(await make(key, 2)).toBe(2);
      expect(await assetOf(key)).toMatchObject({ status: 'admitted', revision: 1 });
      expect(await reachable(key, 2)).toEqual({ ...invisible, offered: [1], regionCandidates: [1] });
      expect(await reachable(key, 1)).toMatchObject({ offered: [1], exact: 1, rendered: true, mapping: 'mapped' });
      expect(await openedBy(key)).toMatchObject({ kind: 'opened', outcome: { assetRevision: 1 } });
      // It is listed with the revision it would replace.
      expect(await gate().list({ all: false })).toMatchObject([
        { recipe: key, revision: 2, state: 'held', servedRevision: 1, coverage: 'mapped' },
      ]);
    });

    it('serves the released one in its place, and an earlier one is never released over it', async () => {
      expect(await release(key, 2)).toEqual({ kind: 'released', assetId, revision: 2, replacedRevision: 1 });
      expect(await assetOf(key)).toMatchObject({ status: 'admitted', revision: 2 });
      expect(await reachable(key, 2)).toMatchObject({ exact: 2, rendered: true, regionCandidates: [2] });
      expect(await release(key, 1)).toMatchObject({ kind: 'already_released' });
      expect(await assetOf(key)).toMatchObject({ status: 'admitted', revision: 2 });
    });
  });

  describe('a rejection', () => {
    it('keeps a held revision out for good, leaves the earlier one served, and frees the next take', async () => {
      const key = 'black-hole-horizon';
      const { assetId } = RECIPES[key];
      const reason = 'A claim is not in the cited page.';
      const reject = (words: string, decidedBy = operator) =>
        gate().reject({ assetId, revision: 2, reason: words, decidedBy });
      await make(key);
      await release(key, 1);
      await make(key, 2);
      expect(await reject('   ')).toEqual({ kind: 'refused', reason: 'reason_invalid' });
      expect(await reviewOf(key, 2)).toMatchObject({ state: 'held' });

      expect(await reject(reason)).toEqual({ kind: 'rejected', assetId, revision: 2 });
      expect(await reviewOf(key, 2)).toMatchObject({ state: 'rejected', reason, decided_by: operator });
      expect(await reachable(key, 2)).toEqual({ ...invisible, offered: [1], regionCandidates: [1] });
      expect(await reachable(key, 1)).toMatchObject({ offered: [1], exact: 1 });
      // Rejected is final: it is never released, and repeating the rejection keeps the first reason.
      expect(await release(key, 2)).toEqual({ kind: 'refused', reason: 'revision_rejected' });
      expect(await reject('another reason', 'cli:other')).toEqual({ kind: 'already_rejected', assetId, revision: 2 });
      expect((await reviewOf(key, 2))?.reason).toBe(reason);

      expect(await make(key, 3)).toBe(3);
      expect(await release(key, 3)).toMatchObject({ kind: 'released', replacedRevision: 1 });
      expect(await assetOf(key)).toMatchObject({ status: 'admitted', revision: 3 });
    });

    it('of the only revision leaves the Scroll unreachable, and a later take can still be released', async () => {
      const key = 'seasons-elsewhere';
      const { assetId } = RECIPES[key];
      await make(key);
      await gate().reject({ assetId, revision: 1, reason: 'Uranus is described wrongly.', decidedBy: operator });
      expect(await assetOf(key)).toMatchObject({ status: 'held', revision: 1 });
      expect(await reachable(key, 1)).toEqual(invisible);
      expect(await statusOf(key)).toMatchObject({ state: 'retryable', job: 'rejected', takes: 1 });
      expect(planLibraryProduction([(await statusOf(key))!]).queue).toEqual([{ recipe: key, take: 2 }]);

      await make(key, 2);
      expect(await reachable(key, 2)).toEqual(invisible);
      expect(await release(key, 2)).toEqual({ kind: 'released', assetId, revision: 2, replacedRevision: null });
      expect(await reachable(key, 2)).toMatchObject({ offered: [2], exact: 2, rendered: true });
      expect(await reachable(key, 1)).toMatchObject({ exact: undefined, rendered: false, mapping: 'unavailable' });
    });
  });

  it('has nothing to say about a held Scroll of an older format: it is not listed, shown, released or rejected', async () => {
    const old = await storeOldRow(database.db, { held: true });
    expect((await gate().list({ all: true })).filter((entry) => entry.assetId === old.assetId)).toEqual([]);
    const refused = { kind: 'refused', reason: 'not_under_review' };
    expect(await gate().show({ assetId: old.assetId, withSources: false })).toEqual(refused);
    expect(await gate().release({ ...old, decidedBy: operator })).toEqual(refused);
    expect(await gate().reject({ ...old, reason: 'an old one', decidedBy: operator })).toEqual(refused);
  });

  it('keeps the table honest: a rejection needs a reason, and a decision needs who and when', async () => {
    const { assetId } = RECIPES['seasons-hemispheres'];
    for (const broken of [sql`state = 'rejected'`, sql`decided_by = null`, sql`state = 'held'`])
      await expect(
        sql`update content.revision_reviews set ${broken} where asset_id = ${assetId}::uuid and revision = 1`.execute(
          database.db,
        ),
      ).rejects.toThrow();
  });
});
