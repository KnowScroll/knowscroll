import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeCatalogue, readCatalogueIn, syncCatalogue } from '@knowscroll/backend/modules/content/nest-providers';
import {
  RELEASE_1_DIGEST,
  RELEASE_1_PLAN,
} from '../../../packages/backend/src/modules/content/domain/catalogue/release-1.fixture.js';
import {
  SYSTEM_CLOSENESS,
  type SystemCloseness,
} from '../../../packages/backend/src/modules/content/domain/library/closeness.js';
import type { LibrarySystem } from '../../../packages/backend/src/modules/content/domain/library/plan.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';

/** A seventh star, invented for this test: labelled CI fixture, never product data. */
const AVIATION: LibrarySystem = {
  id: 'aviation',
  meaning: 'How aircraft fly, are built and are flown, an invented system for a test.',
  topics: [],
};
const PLAN = [...RELEASE_1_PLAN, AVIATION];
// 'aviation' sorts before every star of release 1, so it is the first of each pair.
const AVIATION_PAIRS: readonly SystemCloseness[] = RELEASE_1_PLAN.map((system) => ({
  a: 'aviation',
  b: system.id,
  score: 0.3,
}));

/**
 * A star added later brings its scores (#871) on a real PostgreSQL: the plan import stores a new system's pair with every other
 * star in the release that adds it, a missing or changed pair refuses the whole release, and a release already made never gains a pair.
 */
describe('A star added by the plan import brings its closeness scores (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  const db = () => database.db;
  const pairs = async () => db().selectFrom('content.system_closeness').select('score').execute();
  const live = () => makeCatalogue(db(), { revalidateMs: 0, background: false });

  beforeAll(async () => {
    database = await createTestDatabase<Database>('catalogue_closeness');
  });
  afterAll(async () => {
    await database.drop();
  });

  it('refuses a score that differs from the stored one, even when the plan has nothing else to add', async () => {
    const changed = SYSTEM_CLOSENESS.map((pair) =>
      pair.a === 'earth' && pair.b === 'space' ? { ...pair, score: 0.61 } : pair,
    );
    for (const dryRun of [true, false])
      expect(await syncCatalogue(db(), { dryRun }, RELEASE_1_PLAN, changed)).toMatchObject({
        plan: 'refused',
        refusals: [{ code: 'closeness_changed', nodeId: 'earth' }],
        releaseAfter: 1,
      });
    expect((await readCatalogueIn(db())).closeness('earth', 'space')).toBe(0.6);
  });

  it('refuses a new star with a missing pair, and writes no release, node or pair', async () => {
    const missing = [...SYSTEM_CLOSENESS, ...AVIATION_PAIRS.slice(1)];
    for (const dryRun of [true, false])
      expect(await syncCatalogue(db(), { dryRun }, PLAN, missing)).toMatchObject({
        plan: 'refused',
        refusals: [{ code: 'closeness_missing', nodeId: 'aviation' }],
        releaseAfter: 1,
      });
    expect(await pairs()).toHaveLength(15);
    expect((await readCatalogueIn(db())).has('aviation')).toBe(false);
  });

  it('stores the new star’s pairs in the release that adds it, in the same transaction, and a dry run stores none', async () => {
    const scores = [...SYSTEM_CLOSENESS, ...AVIATION_PAIRS];
    expect(await syncCatalogue(db(), { dryRun: true }, PLAN, scores)).toMatchObject({ plan: 'would_append' });
    expect(await pairs()).toHaveLength(15);
    expect(await syncCatalogue(db(), { dryRun: false }, PLAN, scores)).toMatchObject({
      plan: 'appended',
      planReleaseId: 2,
      releaseAfter: 2,
    });
    const added = await db()
      .selectFrom('content.system_closeness')
      .select(['system_a', 'system_b', 'introduced_in'])
      .where('introduced_in', '=', 2)
      .execute();
    expect(added).toHaveLength(RELEASE_1_PLAN.length);
    expect(added.every((row) => row.system_a === 'aviation')).toBe(true);
    expect(await pairs()).toHaveLength(15 + RELEASE_1_PLAN.length);
    // Running it again is nothing to do.
    expect(await syncCatalogue(db(), { dryRun: false }, PLAN, scores)).toMatchObject({
      plan: 'unchanged',
      releaseAfter: 2,
    });
  });

  it('reads the new pairs from release 2 and none of them from release 1, whose digest is what it was', async () => {
    const current = await readCatalogueIn(db());
    expect(current.closeness('earth', 'aviation')).toBe(0.3);
    expect(current.closeness('aviation', 'earth')).toBe(0.3);
    expect(current.closeness('earth', 'space')).toBe(0.6);
    const first = (await live().release(1))!;
    expect(first.digest).toBe(RELEASE_1_DIGEST);
    expect(first.closeness('earth', 'aviation')).toBeUndefined();
    expect(first.closeness('earth', 'space')).toBe(0.6);
  });
});
