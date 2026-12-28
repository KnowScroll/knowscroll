import type { Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { admitRecipeCoverage } from '../application/admit-recipe-coverage.js';
import { codeRecipes } from '../application/recipe-book.js';
import type { BookRecipe } from '../domain/library/generated.js';
import { coverageHeadPorts } from './coverage-store.js';
import { continueLibraryScroll } from './library-continuity.js';
import { inAdmissionTransaction } from './postgres-store.js';

type CoveredRecipe = Pick<BookRecipe, 'explanationUnitId' | 'topicId' | 'facetId' | 'supportingFacetId'>;

/** What the recipe of an asset teaches: the plan's, or a stored one's (D-412). A Scroll no recipe names has none. */
async function recipeOfAsset(trx: Transaction<Database>, assetId: string): Promise<CoveredRecipe | undefined> {
  const planned = codeRecipes().find((recipe) => recipe.assetId === assetId.toLowerCase());
  if (planned !== undefined) return planned;
  const stored = await trx
    .selectFrom('content.recipes')
    .select(['explanation_unit_id', 'topic_id', 'facet_id', 'supporting_facet_id'])
    .where('asset_id', '=', assetId)
    .executeTakeFirst();
  if (stored === undefined) return undefined;
  return {
    explanationUnitId: stored.explanation_unit_id,
    topicId: stored.topic_id,
    facetId: stored.facet_id,
    ...(stored.supporting_facet_id === null ? {} : { supportingFacetId: stored.supporting_facet_id }),
  };
}

/**
 * What a revision needs once it is the one people are served, in the transaction that made it so (D-528): its coverage by the plan as it is
 * now, and the Next, Previous and Related that lead to and from it. Until this it took two operator commands, and a released Scroll led nowhere
 * in between; both commands stay, for a plan that changes later. A Scroll no recipe names keeps the coverage it was admitted with. A failure
 * here undoes the release.
 */
export async function finishRelease(
  trx: Transaction<Database>,
  released: { readonly assetId: string; readonly revision: number },
): Promise<void> {
  const recipe = await recipeOfAsset(trx, released.assetId);
  const ref = { assetId: released.assetId, assetRevision: released.revision };
  await inAdmissionTransaction(trx, async (tx) => {
    if (recipe !== undefined) await admitRecipeCoverage(coverageHeadPorts, tx, recipe, ref);
    await continueLibraryScroll(tx, released.assetId);
  });
}
