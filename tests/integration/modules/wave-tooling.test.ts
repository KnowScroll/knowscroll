import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { planLibraryProduction, planRegeneration } from '@knowscroll/backend/modules/content';
import { makeReviewGate, readLibraryStatus } from '@knowscroll/backend/modules/content/nest-providers';
import { chooseScrollRecipeIn } from '../../../packages/backend/src/modules/content/adapters/production-state.js';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { enableProductionScope } from '../support/generated-scroll.js';
import { fixtureStoryWorker } from '../support/story-worker.js';
import { storeOldRow } from '../support/stored-old-row.js';

/**
 * The tooling for the library waves (S-6a, D-197 to D-199): regenerating a Scroll that is already served. The stories are labelled CI fixtures,
 * made through the real production job; nothing here is provider output.
 */
describe('regenerating a served library Scroll (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  const operator = 'cli:ci-reviewer';
  const gate = () => makeReviewGate(database.db);

  beforeEach(async () => {
    database = await createTestDatabase<Database>('wave_tooling');
    await enableProductionScope(database.db);
  });
  afterEach(async () => {
    await database.drop();
  });

  const statusOf = async (key: RecipeKey) => (await readLibraryStatus(database.db, [key]))[0]!;
  const assetOf = (key: RecipeKey) =>
    database.db
      .selectFrom('content.assets')
      .select(['status', 'revision'])
      .where('id', '=', RECIPES[key].assetId)
      .executeTakeFirst();
  const jobsOf = (key: RecipeKey) =>
    database.db
      .selectFrom('content.scroll_production_runs')
      .selectAll()
      .where('topic', '=', key)
      .orderBy('take')
      .execute();

  /** Produces the first take of a recipe and releases it, the way a wave does, and returns what was released. */
  async function producedAndReleased(key: RecipeKey) {
    const run = fixtureStoryWorker(database);
    expect(await run.produce(key, false, signal())).toMatchObject({ outcome: 'published', held: true, revision: 1 });
    expect(await gate().release({ assetId: RECIPES[key].assetId, revision: 1, decidedBy: operator })).toMatchObject({
      kind: 'released',
    });
    return run;
  }

  describe('regenerating a recipe whose Scroll is served (seasons-hemispheres)', () => {
    const key = 'seasons-hemispheres';
    const assetId = RECIPES[key].assetId;

    it('is available once the Scroll is served, with two takes left; a recipe that serves no story is not', async () => {
      expect(await statusOf(key)).toMatchObject({ regeneration: 'not_published', takes: 0 });
      await producedAndReleased(key);
      expect(await statusOf(key)).toMatchObject({
        state: 'published',
        takes: 1,
        takesLeft: 2,
        regeneration: 'available',
      });
      const standing = await readLibraryStatus(database.db, [key, 'tides', 'seasons']);
      expect(standing.map((row) => [row.recipe, row.regeneration])).toEqual([
        [key, 'available'],
        ['tides', 'not_published'],
        ['seasons', 'not_published'],
      ]);
      expect(planRegeneration(standing)).toEqual({
        queue: [{ recipe: key, take: 2 }],
        skipped: [
          { recipe: 'tides', reason: 'not_published' },
          { recipe: 'seasons', reason: 'not_published' },
        ],
      });
      // A first production is not a regeneration: produce-library sends nothing for a served recipe.
      expect(planLibraryProduction(standing).queue).not.toContainEqual(expect.objectContaining({ recipe: key }));
    });

    it('stores the new take held as the next revision, and leaves the served revision served until it is released', async () => {
      await producedAndReleased(key);
      const again = fixtureStoryWorker(database);
      const result = await again.produce(key, false, signal(), true, 2);
      expect(result).toMatchObject({ outcome: 'published', held: true, take: 2, revision: 2, assetId });

      expect(await assetOf(key)).toEqual({ status: 'admitted', revision: 1 });
      expect(await gate().list({ all: false })).toMatchObject([
        { recipe: key, revision: 2, state: 'held', servedRevision: 1, coverage: 'mapped' },
      ]);
      expect(await statusOf(key)).toMatchObject({
        state: 'published',
        revision: 1,
        heldRevision: 2,
        takes: 2,
        regeneration: 'held',
      });
      // Nothing more is started while a revision waits for a decision: the next take is refused, and sends nothing.
      const third = fixtureStoryWorker(database);
      expect(await third.produce(key, false, signal(), true, 3)).toMatchObject({ outcome: 'take_refused' });
      expect(third.asked).toEqual([]);
      expect(planRegeneration([await statusOf(key)])).toEqual({
        queue: [],
        skipped: [{ recipe: key, reason: 'held' }],
      });

      expect(await gate().release({ assetId, revision: 2, decidedBy: operator })).toMatchObject({
        kind: 'released',
        replacedRevision: 1,
      });
      expect(await assetOf(key)).toEqual({ status: 'admitted', revision: 2 });
    });

    it('can be taken again after a release or a rejection, up to three takes in all, and then never again in this version', async () => {
      await producedAndReleased(key);
      for (const take of [2, 3]) {
        const run = fixtureStoryWorker(database);
        expect(await run.produce(key, false, signal(), true, take)).toMatchObject({
          outcome: 'published',
          held: true,
          take,
        });
        if (take === 2) {
          await gate().release({ assetId, revision: 2, decidedBy: operator });
          expect(await statusOf(key)).toMatchObject({ takes: 2, takesLeft: 1, regeneration: 'available' });
        }
      }
      // The third take is rejected at the gate: the served Scroll is still revision 2, and the takes are spent.
      await gate().reject({ assetId, revision: 3, reason: 'a CI rejection', decidedBy: operator });
      expect(await assetOf(key)).toEqual({ status: 'admitted', revision: 2 });
      expect(await statusOf(key)).toMatchObject({ takes: 3, takesLeft: 0, regeneration: 'spent' });
      expect(planRegeneration([await statusOf(key)]).skipped).toEqual([{ recipe: key, reason: 'spent' }]);

      // A fourth take cannot start, however it is asked for, and sends nothing: paid production cannot loop.
      const fourth = fixtureStoryWorker(database);
      expect(await fourth.produce(key, false, signal(), true, 4)).toMatchObject({ outcome: 'take_refused' });
      // Asking for the third again reports the job it already is; nothing is sent.
      expect(await fourth.produce(key, false, signal(), true, 3)).toMatchObject({ take: 3, revision: 3 });
      expect(fourth.asked).toEqual([]);
      expect((await jobsOf(key)).map((job) => job.take)).toEqual([1, 2, 3]);
    });

    it('does not count the takes of an earlier production version, so a new writer gets fresh ones', async () => {
      await producedAndReleased(key);
      // Pretend an earlier production version made the served Scroll and was then spent on rejections:
      // its three takes are history, not a budget.
      await sql`update content.scroll_production_runs set policy_version = 'scroll-production.v15' where topic = ${key}`.execute(
        database.db,
      );
      await sql`insert into content.scroll_production_runs (id, topic, policy_version, take, target_revision, scope_generation, state, writer_run_id, completed_at)
        select gen_random_uuid(), ${key}, 'scroll-production.v15', take, 2, 1, 'rejected', gen_random_uuid(), now()
        from generate_series(2, 3) as take`.execute(database.db);
      expect(await jobsOf(key)).toHaveLength(3);
      const status = await statusOf(key);
      expect(status).toMatchObject({ state: 'published', takes: 0, takesLeft: 3, regeneration: 'available' });
      expect(planRegeneration([status]).queue).toEqual([{ recipe: key, take: 1 }]);
    });

    it('keeps a revision that an earlier production version left held from being piled on by a new first take', async () => {
      const run = fixtureStoryWorker(database);
      expect(await run.produce(key, false, signal())).toMatchObject({ outcome: 'published', held: true });
      await sql`update content.scroll_production_runs set policy_version = 'scroll-production.v15' where topic = ${key}`.execute(
        database.db,
      );
      const status = await statusOf(key);
      expect(status).toMatchObject({ state: 'held', heldRevision: 1, takes: 0 });
      expect(planLibraryProduction([status])).toEqual({
        queue: [],
        skipped: [{ recipe: key, reason: 'held' }],
      });
    });

    it('does not regenerate an older Scroll: its recipe reads as not started, and the library run makes its story', async () => {
      await storeOldRow(database.db, { assetId: RECIPES.tides.assetId, unit: RECIPES.tides.explanationUnitId });
      const status = await statusOf('tides');
      expect(status).toMatchObject({ state: 'not_started', regeneration: 'not_published' });
      expect(planLibraryProduction([status]).queue).toEqual([{ recipe: 'tides', take: 1 }]);
      // An ask never commissions it: only an operator's run does.
      const { topicId, facetId } = RECIPES.tides;
      expect(await chooseScrollRecipeIn(database.db, { topicId, facetId })).toEqual({ kind: 'none' });
      // The story waits for a person like any other, as the next revision of the same Scroll.
      expect(await fixtureStoryWorker(database).produce('tides', false, signal(), true, 1)).toMatchObject({
        outcome: 'published',
        held: true,
        revision: 2,
      });
      expect(await assetOf('tides')).toEqual({ status: 'admitted', revision: 1 });
    });
  });
});
