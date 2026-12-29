import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { spikePlanV3 } from '../../../packages/backend/src/modules/content/production/spike-v3/plans.js';
import { TOPICS } from '../../../packages/backend/src/modules/content/production/topics.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { signal } from '../support/fixture-model.js';
import { answerWith, enableProductionScope, fixtureProduction } from '../support/generated-scroll.js';
import { planOldScrolls } from '../support/old-writer.js';
import { orrinResearchFor } from '../support/scroll-v2.js';
import { orrinV3 } from '../support/scroll-v3.js';

/**
 * A recipe whose misconception source no person has reviewed is refused before any job or request (D-129). The library admits only
 * reviewed labels, so the plan decides it, not the writer. This is the document v3 form of the check the v2 production tests made.
 */
describe('A document v3 recipe whose misconception source is unreviewed (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  planOldScrolls(['greenhouse'], {
    ...spikePlanV3('seasons'),
    misconception: {
      kind: 'myth',
      claim: 'Orrin is warmest because it is closest to its star.',
      source: { label: 'A common idea; its source is still to be named', reviewed: false },
    },
  });

  beforeAll(async () => {
    database = await createTestDatabase<Database>('plan_refusal_v3');
    await enableProductionScope(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  it('is refused before any job is reserved or any request is sent, and nothing is stored', async () => {
    const run = fixtureProduction(database.db, () => answerWith(orrinV3()), orrinResearchFor);
    const result = await run.produce('greenhouse', false, signal());
    expect(result).toMatchObject({ outcome: 'plan_refused', codes: ['misconception_source_unreviewed'] });
    expect(run.calls).toHaveLength(0);
    expect(
      await database.db
        .selectFrom('content.scroll_production_runs')
        .select('id')
        .where('topic', '=', 'greenhouse')
        .execute(),
    ).toEqual([]);
    expect(
      await database.db
        .selectFrom('content.asset_revisions')
        .select('revision')
        .where('asset_id', '=', TOPICS.greenhouse.assetId)
        .execute(),
    ).toEqual([]);
  });
});

/** No recipe of the product has a plan for the older writers (D-526), so they are refused before any job is reserved or any request is sent. */
describe('A recipe with no plan is not for the older writers (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('plan_refusal_no_v3');
    await enableProductionScope(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  it('is refused as recipe_plan_not_v3 before any job or request, and nothing is stored', async () => {
    const run = fixtureProduction(database.db, () => answerWith(orrinV3()), orrinResearchFor);
    expect(await run.produce('greenhouse', false, signal())).toMatchObject({
      outcome: 'plan_refused',
      codes: ['recipe_plan_not_v3'],
    });
    expect(run.calls).toHaveLength(0);
    expect(
      await database.db
        .selectFrom('content.scroll_production_runs')
        .select('id')
        .where('topic', '=', 'greenhouse')
        .execute(),
    ).toEqual([]);
  });
});
