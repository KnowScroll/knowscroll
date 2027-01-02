import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import { makeStoredRecipes } from '../adapters/stored-recipes.js';
import { isGeneratedRecipeKey, type BookRecipe } from '../domain/library/generated.js';
import type { ProductionRecipeKey } from '../domain/library/serving.js';

/** What one production job makes: which Scroll it is, and what the writer is told and may read. */
export interface ProductionSubject {
  readonly key: ProductionRecipeKey;
  readonly identity: { readonly assetId: string; readonly explanationUnitId: string };
  readonly brief: string;
  readonly pages: readonly string[];
  /** The planet the recipe teaches. */
  readonly topicId: string;
}

const subjectOfRecipe = (recipe: BookRecipe): ProductionSubject => ({
  key: recipe.key as ProductionRecipeKey,
  identity: { assetId: recipe.assetId, explanationUnitId: recipe.explanationUnitId },
  brief: recipe.brief,
  pages: recipe.pages,
  topicId: recipe.topicId,
});

/** The subject a job's key names, or `undefined` for a key that is no recipe. Nothing is produced any more for a stored recipe that was retired. */
export async function subjectOf(db: Kysely<Database>, key: string): Promise<ProductionSubject | undefined> {
  const code = codeRecipeOf(key);
  if (code !== undefined) return subjectOfRecipe(code);
  if (!isGeneratedRecipeKey(key)) return undefined;
  const stored = await makeStoredRecipes(db).get(key);
  return stored === undefined || stored.status === 'retired' ? undefined : subjectOfRecipe(stored);
}
