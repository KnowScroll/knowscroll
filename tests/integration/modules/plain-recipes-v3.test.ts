import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeReviewGate, readLibraryStatus } from '@knowscroll/backend/modules/content/nest-providers';
import { chooseScrollRecipeIn } from '../../../packages/backend/src/modules/content/adapters/production-state.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { TOPICS } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { enableProductionScope } from '../support/generated-scroll.js';
import { storeV1 } from '../support/stored-v1.js';
import { storeV2 } from '../support/stored-v2.js';

/**
 * A recipe whose Scroll is still in an older form changes nothing a reader is served: that Scroll stays, the recipe reads `not_started` for a story,
 * so an operator's `produce-library` offers one, and Create never commissions it. The Scrolls are the stored fixtures.
 */
describe('Recipes whose Scroll is of an older form keep what they serve and are not commissioned by supply (CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('plain_recipes_v3');
    await enableProductionScope(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  const revisionOf = async (key: keyof typeof TOPICS) =>
    database.db
      .selectFrom('content.assets')
      .select(['status', 'revision'])
      .where('id', '=', TOPICS[key].assetId)
      .executeTakeFirstOrThrow();
  const standingOf = async (key: 'exoplanet-kinds' | 'seasons-elsewhere') =>
    (await readLibraryStatus(database.db, [key]))[0];
  const chosenFor = (key: 'exoplanet-kinds' | 'seasons-elsewhere') =>
    chooseScrollRecipeIn(database.db, { topicId: RECIPES[key].topicId, facetId: RECIPES[key].facetId });

  it('keeps serving the v1 Scroll of "exoplanet-kinds", reads not_started for a story, and never commissions it', async () => {
    const key = 'exoplanet-kinds';
    // The Scroll the library held then: a v1 revision, stored as the v1 production job stored it.
    expect(await storeV1(database.db, key)).toMatchObject({ revision: 1 });
    expect(await revisionOf(key)).toMatchObject({ status: 'admitted', revision: 1 });
    expect(await standingOf(key)).toMatchObject({ state: 'not_started', takes: 0 });
    expect(await chosenFor(key)).toEqual({ kind: 'none' });
  });

  it('keeps serving the v2 Scroll of "seasons-elsewhere", reads not_started for a story, and never commissions it', async () => {
    const key = 'seasons-elsewhere';
    // The Scroll the library held then: a released v2 revision, stored as the v2 production job stored it.
    expect(await storeV2(database.db, key, { variant: 'plain' })).toMatchObject({ revision: 1 });
    const released = await makeReviewGate(database.db).release({
      assetId: TOPICS[key].assetId,
      revision: 1,
      decidedBy: 'cli:ci-reviewer',
    });
    expect(released).toMatchObject({ kind: 'released', revision: 1 });
    expect(await revisionOf(key)).toMatchObject({ status: 'admitted', revision: 1 });
    // Its served Scroll is not a story, so the recipe is `not_started`: a library run offers take 1.
    expect(await standingOf(key)).toMatchObject({ state: 'not_started', takes: 0 });
    expect(await chosenFor(key)).toEqual({ kind: 'none' });
  });
});
