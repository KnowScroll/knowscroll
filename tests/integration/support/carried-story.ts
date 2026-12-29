/**
 * A finished story as an operator carries it in (D-538). The file is a real one: a run of the model tests, written by `carry.mjs` there. It is
 * test material and is never put into a library. Its recipe exists only here.
 */
import { readFile } from 'node:fs/promises';
import { sql, type Kysely } from 'kysely';
import { stableUuid } from '@knowscroll/backend/infrastructure/ids';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { CarriedStory } from '../../../packages/backend/src/modules/content/production/carrying/carried-story.js';

export const CARRIED_FILE = new URL('../fixtures/carried-old-faithful.json', import.meta.url);
export const carriedStory = async (): Promise<CarriedStory> =>
  CarriedStory.parse(JSON.parse(await readFile(CARRIED_FILE, 'utf8')));

/** What the story is a story of: a stored recipe under a planet of release 1 (which has none on geysers), with the pages that were read for it. */
export async function storeCarriedRecipe(db: Kysely<Database>, { recipe, pages }: CarriedStory) {
  const topicId = 'earth.tides';
  const facet = await db
    .selectFrom('content.concept_nodes')
    .select('node_id')
    .where('node_id', 'like', `${topicId}.%`)
    .orderBy('node_id')
    .executeTakeFirstOrThrow();
  const assetId = stableUuid(`content.recipe-asset:${recipe.key}`);
  await db
    .insertInto('content.recipes')
    .values({
      key: recipe.key,
      origin: 'proposal',
      status: 'checked',
      title: 'CI fixture recipe: a geyser that is counted on',
      topic_id: topicId,
      facet_id: facet.node_id,
      asset_id: assetId,
      explanation_unit_id: `${recipe.key}-v1`,
      brief: 'Explain why one geyser in Yellowstone goes up so regularly, and what changes its waits.',
      pages: pages.map(({ url }) => url),
      scroll_v2: null,
      proposing_run_id: stableUuid('ci.carried-story.proposal'),
    })
    .execute();
  return { key: recipe.key, assetId, topicId };
}

/** Every row a carried story could write, so that "nothing was written" can be said of all of them. */
export async function rowsOfStories(db: Kysely<Database>): Promise<unknown> {
  const { rows } = await sql`select
      (select count(*)::int from content.scroll_production_runs) as jobs,
      (select count(*)::int from content.assets) as assets,
      (select count(*)::int from content.asset_revisions) as revisions,
      (select count(*)::int from content.asset_provenance) as evidence,
      (select count(*)::int from content.revision_reviews) as reviews,
      (select count(*)::int from content.picture_checks) as picture_checks,
      (select count(*)::int from content.share_pictures) as share_pictures,
      (select count(*)::int from content.encounter_topics) as topics,
      (select count(*)::int from content.coverage_heads) as coverage,
      (select json_agg(status order by key) from content.recipes) as recipes`.execute(db);
  return rows[0];
}
