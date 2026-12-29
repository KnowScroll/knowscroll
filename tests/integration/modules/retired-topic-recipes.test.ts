import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stableUuid } from '@knowscroll/backend/infrastructure/ids';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { planSnapshot } from '@knowscroll/backend/modules/content';
import {
  appendRelease,
  chooseScrollRecipeIn,
  listStoredRecipes,
  readGapRecipes,
  readLibraryStatus,
  retireStoredRecipe,
} from '@knowscroll/backend/modules/content/nest-providers';
import { fixtureReplyV3 } from '../../../packages/backend/src/modules/content/production/spike-v3/writer-v3.fixture.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { answerWith, enableProductionScope, fixtureProduction } from '../support/generated-scroll.js';
import { orrinResearchFor } from '../support/scroll-v2.js';

/**
 * A recipe of a topic the owner turned down is not produced, even when it was queued before (#895, D-482). A stored recipe is
 * retired by hand, and a retired one is not produced either. Both end without research or a model request, with a code, and the
 * operator's lists say why. Authored fixtures about an invented moon; no provider.
 */
describe('Recipes of a topic that was turned down, and a recipe retired by hand (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  const PLANET = 'earth.tides';
  const planet = planSnapshot()
    .all()
    .find((concept) => concept.id === PLANET)!;
  const FACET = planet.facets[0]!.id;
  const OTHER_PLANET = planSnapshot()
    .all()
    .find((concept) => concept.id !== PLANET && (concept.facets?.length ?? 0) > 0 && concept.parent !== null)!;

  /** A checked stored recipe, as a proposal leaves it, for a planet and its first facet. */
  async function storeRecipe(label: string, topicId: string, facetId: string, status = 'checked'): Promise<string> {
    const key = `gen-${label}-000000${label.length}`;
    await database.db
      .insertInto('content.recipes')
      .values({
        key,
        origin: 'proposal',
        status,
        title: `CI fixture recipe ${label}`,
        topic_id: topicId,
        facet_id: facetId,
        asset_id: stableUuid(`content.recipe-asset:${key}`),
        explanation_unit_id: `${key}-v1`,
        brief:
          'Explain how the invented moon Orrin raises two bulges in its seas and why they follow it round. Ask only for what the pages say about the bulges and their timing. Do not claim the sea is pulled flat.',
        pages: ['https://en.wikipedia.org/wiki/Tide'],
        scroll_v2: null,
        scroll_v3: JSON.stringify({ shape: 'mechanism', sections: ['What happens', 'Why it matters'] }),
        proposing_run_id: randomUUID(),
      })
      .execute();
    return key;
  }

  beforeAll(async () => {
    database = await createTestDatabase<Database>('retired_topic_recipes');
    await enableProductionScope(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  const runs = (key: string) =>
    database.db.selectFrom('content.scroll_production_runs').selectAll().where('topic', '=', key).execute();

  it('a recipe retired by hand is stopped, says so, is never chosen and is not produced', async () => {
    const key = await storeRecipe('by-hand', PLANET, FACET);
    expect(await readLibraryStatus(database.db, [key as `gen-${string}`], 'minimax')).toMatchObject([
      { state: 'not_started' },
    ]);
    expect(await retireStoredRecipe(database.db, key, 'a copy of the Scroll about the same two bulges')).toEqual({
      kind: 'retired',
      key,
      was: 'checked',
    });
    expect(await retireStoredRecipe(database.db, key, 'again')).toEqual({ kind: 'already_retired', key });
    expect(await retireStoredRecipe(database.db, 'gen-nothing-here-0000', 'no such recipe')).toEqual({
      kind: 'not_found',
      key: 'gen-nothing-here-0000',
    });
    expect(await retireStoredRecipe(database.db, 'greenhouse', 'a code recipe')).toEqual({
      kind: 'not_stored',
      key: 'greenhouse',
    });

    expect(await readLibraryStatus(database.db, [key as `gen-${string}`], 'minimax')).toMatchObject([
      { state: 'stopped', stoppedBy: 'recipe_retired' },
    ]);
    const listed = (await listStoredRecipes(database.db, {})).find((recipe) => recipe.key === key);
    expect(listed).toMatchObject({
      status: 'retired',
      stoppedBy: 'recipe_retired',
      retiredReason: 'a copy of the Scroll about the same two bulges',
    });
    const run = fixtureProduction(database.db, () => answerWith(fixtureReplyV3()), orrinResearchFor);
    expect(await run.produce(key as `gen-${string}`, false, signal())).toMatchObject({ outcome: 'unknown_recipe' });
    expect(run.calls).toHaveLength(0);
    expect(await runs(key)).toEqual([]);
  });

  it('a recipe of a topic that is turned down ends its queued job without research or a model request', async () => {
    const queued = await storeRecipe('queued', PLANET, FACET, 'queued');
    const waiting = await storeRecipe('waiting', PLANET, FACET);
    const alive = await storeRecipe('alive', OTHER_PLANET.id, OTHER_PLANET.facets[0]!.id);

    // Before the topic is turned down, the standing is ordinary: a queued recipe may be chosen and produced.
    expect(await readLibraryStatus(database.db, [queued as `gen-${string}`], 'minimax')).toMatchObject([
      { state: 'not_started' },
    ]);
    expect(
      await chooseScrollRecipeIn(
        database.db,
        { topicId: PLANET, facetId: FACET },
        { allow: { code: false, generated: true } },
      ),
    ).toMatchObject({ kind: 'recipe' });

    // The owner turns the topic down: a release retires it (as `content topic reject` does).
    expect(await appendRelease(database.db, [{ kind: 'retire', nodeId: PLANET }], 'operator')).toMatchObject({
      kind: 'appended',
    });

    const run = fixtureProduction(database.db, () => answerWith(fixtureReplyV3()), orrinResearchFor);
    const result = await run.produce(queued as `gen-${string}`, false, signal(), true);
    expect(result).toMatchObject({ outcome: 'rejected', codes: ['topic_retired'] });
    expect(run.calls).toHaveLength(0);
    expect(run.checks).toHaveLength(0);
    // It ended at the research stage: nothing was frozen and nothing was sent.
    expect(await runs(queued)).toMatchObject([{ state: 'rejected', research: [] }]);
    // The same delivery again reports the same end and starts nothing.
    expect(await run.produce(queued as `gen-${string}`, false, signal(), true)).toMatchObject({ outcome: 'rejected' });
    expect(await runs(queued)).toHaveLength(1);

    // Its standing, and the standing of a recipe nothing ever started, is a stop that names the cause.
    expect(await readLibraryStatus(database.db, [queued, waiting] as `gen-${string}`[], 'minimax')).toMatchObject([
      { state: 'stopped', stoppedBy: 'topic_retired', job: 'rejected' },
      { state: 'stopped', stoppedBy: 'topic_retired' },
    ]);
    expect(await readLibraryStatus(database.db, [alive as `gen-${string}`], 'minimax')).toMatchObject([
      { state: 'not_started' },
    ]);
    const listed = await listStoredRecipes(database.db, {});
    expect(listed.find((recipe) => recipe.key === waiting)).toMatchObject({ stoppedBy: 'topic_retired' });
    expect(listed.find((recipe) => recipe.key === alive)?.stoppedBy).toBeUndefined();

    // Nothing chooses it, and the gap loop sees no recipe it could commission for the topic.
    expect(
      await chooseScrollRecipeIn(
        database.db,
        { topicId: PLANET, facetId: FACET },
        { allow: { code: false, generated: true } },
      ),
    ).toEqual({ kind: 'none' });
    const gap = await readGapRecipes(database.db, { topicId: PLANET, facetId: FACET });
    expect(gap.filter((recipe) => [queued, waiting].includes(recipe.key))).toEqual([
      expect.objectContaining({ key: queued, state: 'stopped' }),
      expect.objectContaining({ key: waiting, state: 'stopped' }),
    ]);
    for (const recipe of gap) expect(recipe.take).toBeUndefined();

    // A recipe of a topic that lives is produced as always.
    const other = fixtureProduction(database.db, () => answerWith(fixtureReplyV3()), orrinResearchFor);
    expect((await other.produce(alive as `gen-${string}`, false, signal(), true)).outcome).not.toBe('plan_refused');
    expect((await runs(alive))[0]?.outcomes).not.toContainEqual(expect.objectContaining({ code: 'topic_retired' }));
  });

  it('a topic the owner rejected counts as turned down even when its release was refused', async () => {
    const grown = 'earth.rejected-fixture';
    const key = await storeRecipe('rejected', grown, `${grown}.one`);
    await database.db
      .insertInto('content.topic_candidates')
      .values({
        page_url: 'https://en.wikipedia.org/wiki/Rejected_fixture',
        host: 'en.wikipedia.org',
        status: 'admitted',
        passages: JSON.stringify(['An invented fixture paragraph about the moon Orrin and its two small seas.']),
        passage_count: 1,
        topic_id: grown,
        approval: 'rejected',
        decided_by: 'cli:ci-owner',
        decided_at: new Date(),
        policy_version: 'topic-growth.v1',
      })
      .execute();
    expect(await readLibraryStatus(database.db, [key as `gen-${string}`], 'minimax')).toMatchObject([
      { state: 'stopped', stoppedBy: 'topic_retired' },
    ]);
  });
});
