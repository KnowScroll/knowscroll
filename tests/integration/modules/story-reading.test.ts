import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope } from '@knowscroll/backend/infrastructure/postgres';
import { makeReviewGate } from '@knowscroll/backend/modules/content/nest-providers';
import { readingSecondsOf, wordsOf, type Scroll } from '@knowscroll/scroll-model';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { geographyWorld, type GeographyWorld } from '../support/geography-world.js';
import { activatedAgo, dwell, event, openActive } from '../support/observations.js';
import { seedPerson } from '../support/fixtures.js';
import { storeStory, type StoredStory } from '../support/story.js';

/** How a released `scroll-document.v4` is read (D-526), on real PostgreSQL with the labelled CI story. */
interface Screen {
  readonly ids: readonly string[];
  readonly from: number;
  readonly to: number;
}

/** The time each paragraph's words take: its share, by words, of the reading time of the whole. */
function paceOf(scroll: Scroll): ReadonlyMap<string, number> {
  const all = scroll.paragraphs.reduce((sum, paragraph) => sum + wordsOf(paragraph), 0);
  return new Map(scroll.paragraphs.map((each) => [each.id, (readingSecondsOf(scroll) * 1_000 * wordsOf(each)) / all]));
}

describe('reading a scroll-document.v4', () => {
  let world: GeographyWorld;
  let story: StoredStory;
  const recipe = RECIPES.tides;
  const facetIds = [recipe.facetId, recipe.supportingFacetId].filter((facet) => facet !== undefined).sort();
  beforeAll(async () => {
    world = await geographyWorld('story_reading');
    const { db } = world.database;
    story = await storeStory(db, {
      assetId: recipe.assetId,
      unit: recipe.explanationUnitId,
      topicId: recipe.topicId,
      held: true,
    });
    expect(
      await makeReviewGate(db).release({ assetId: story.assetId, revision: 1, decidedBy: 'cli:ci' }),
    ).toMatchObject({ kind: 'released' });
  });
  afterAll(() => world.close());

  async function read(screens: readonly Screen[]) {
    const person = await seedPerson(world.database.db);
    const opened = await openActive(world.c, person, story);
    await activatedAgo(world.database.db, opened.exposureId, 30);
    const seen = screens.map(({ ids, from, to }) => ({
      kind: 'scroll.block_coverage' as const,
      payload: {
        blocks: ids.map((blockId) => ({ blockId, intervalsMs: [[from, to]] as [number, number][], peakFraction: 1 })),
      },
    }));
    const active = dwell(...screens.map(({ from, to }): [number, number] => [from, to]));
    await world.c.ingestObservations(person.authority, {
      instrumentationVersion: 1,
      events: [...seen, active].map((body) => event(opened, body)),
    });
    const job = { v: 1, universeId: person.universeId, privacyEpoch: 1, exposureId: opened.exposureId } as const;
    const reading = await world.c.projectScrollReading(job);
    await world.c.projectActivity(job);
    const trusted = await makeWithPersonalScope(world.database.db, { lockTimeoutMs: 5_000 })(
      person.authority,
      (scope) =>
        world.c.readTrustedCoverage(scope, {
          probes: facetIds.map((facetId) => ({
            topicId: recipe.topicId,
            facetId,
            explanationUnitId: recipe.explanationUnitId,
          })),
        }),
    );
    if (trusted.kind !== 'entered') throw new Error('CI scope refused');
    return { reading, facets: trusted.value.supports.map((support) => support.facetId).sort() };
  }

  it('counts for its facets when each paragraph was in front of the person long enough to read it', async () => {
    let at = 0;
    const screens = [...paceOf(story.document)].map(([id, ms]) => {
      const screen = { ids: [id], from: at, to: at + Math.round(ms) };
      at = screen.to + 100;
      return screen;
    });
    const { reading, facets } = await read(screens);
    expect(reading).toMatchObject({ kind: 'applied', qualification: 'qualified' });
    expect(facets).toEqual(facetIds);
  });

  it('counts for nothing when it was only skimmed, four paragraphs on each screen', async () => {
    const ids = story.document.paragraphs.map(({ id }) => id);
    const screens = Array.from({ length: Math.ceil(ids.length / 4) }, (_, index) => ({
      ids: ids.slice(index * 4, index * 4 + 4),
      from: index * 3_100,
      to: index * 3_100 + 3_000,
    }));
    const { reading, facets } = await read(screens);
    expect(reading).toMatchObject({ kind: 'applied', qualification: 'not_qualified' });
    expect(facets).toEqual([]);
  });
});
