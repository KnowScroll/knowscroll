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
 * What a revision needs to be served whole, in the transaction that releases it (D-528). Both took an operator command until this, and a released
 * Scroll led nowhere in between; the commands stay, for a plan that changes later. A failure in either undoes the release.
 *
 * Its coverage, by the plan as it is now, before the gate asks for it. A Scroll no recipe names keeps the coverage it was admitted with.
 */
export async function coverForRelease(
  trx: Transaction<Database>,
  released: { readonly assetId: string; readonly revision: number },
): Promise<void> {
  const recipe = await recipeOfAsset(trx, released.assetId);
  if (recipe === undefined) return;
  const ref = { assetId: released.assetId, assetRevision: released.revision };
  await inAdmissionTransaction(trx, (tx) => admitRecipeCoverage(coverageHeadPorts, tx, recipe, ref));
}

/** The Next, Previous and Related that lead to and from the revision just made the served one. */
export async function linkForRelease(trx: Transaction<Database>, assetId: string): Promise<void> {
  await inAdmissionTransaction(trx, (tx) => continueLibraryScroll(tx, assetId));
}
