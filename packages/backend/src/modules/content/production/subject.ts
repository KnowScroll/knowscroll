import { sql, type Kysely } from 'kysely';
import { Framing } from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import { makeStoredRecipes } from '../adapters/stored-recipes.js';
import { isGeneratedRecipeKey, type BookRecipe } from '../domain/library/generated.js';
import type { ProductionRecipeKey } from '../domain/library/serving.js';
import { isMadeToOrderKey, type MadeToOrderKey } from '../domain/order-key.js';
import { OLD_PLANS, type ScrollV3Plan } from './old-plans.js';
import { libraryIdentity, type PublicationIdentity, type WriterMode } from './publication-identity.js';

/** A key the production job may run: a library recipe (code or stored, D-412) or an order. */
export type ProductionKey = ProductionRecipeKey | MadeToOrderKey;

/** What one production job writes: where its Scroll goes, what the writer is told and how it is framed. */
export interface ProductionSubject {
  readonly key: ProductionKey;
  readonly mode: WriterMode;
  readonly identity: PublicationIdentity;
  readonly brief: string;
  readonly pages: readonly string[];
  /**
   * `library`: published Scrolls are attributed to their planet and given coverage. `none`: an order
   * is a hypothetical or a lens on someone's content and never grows the real-world map (D-049).
   */
  readonly attribution: 'library' | 'none';
  /** The planet a library recipe teaches; absent for an order, which belongs to no planet. */
  readonly topicId?: string;
  /** What a writer of the document v3 is told of the form; only a test gives a recipe one (`old-plans.ts`). */
  readonly scrollV3?: ScrollV3Plan;
}

/** The subject of a library recipe, from the recipe book. */
export function librarySubject(recipe: BookRecipe): ProductionSubject {
  const scrollV3 = OLD_PLANS.get(recipe.key);
  return {
    key: recipe.key as ProductionRecipeKey,
    mode: 'library',
    identity: libraryIdentity(recipe),
    brief: recipe.brief,
    pages: recipe.pages,
    attribution: 'library',
    topicId: recipe.topicId,
    ...(scrollV3 === undefined ? {} : { scrollV3 }),
  };
}

interface OrderRow {
  readonly recipe: string;
  readonly asset_id: string;
  readonly explanation_unit_id: string;
  readonly mode: 'what_if' | 'perspective' | 'question';
  readonly brief: string;
  readonly pages: readonly string[];
  readonly kicker: string;
  readonly framing: unknown;
}

/**
 * The subject of a Scroll ordered from code, read from the stored order, or `undefined` when no such
 * order exists or its brief was wiped by an erasure (nothing is written for words that were erased). Nothing writes it any more: the job
 * ends at once with `made_to_order_unavailable` (#818, D-443), and the subject only says which asset and order the job belongs to.
 */
export async function madeToOrderSubject(
  db: Kysely<Database>,
  key: MadeToOrderKey,
): Promise<ProductionSubject | undefined> {
  const row = (
    await sql<OrderRow>`select recipe, asset_id, explanation_unit_id, mode, brief, pages, kicker, framing
      from content.made_to_order_scrolls where recipe = ${key}`.execute(db)
  ).rows[0];
  const framing = row === undefined ? undefined : Framing.safeParse(row.framing);
  if (row === undefined || !framing?.success || row.brief === '') return undefined;
  return {
    key,
    mode: row.mode,
    identity: {
      assetId: row.asset_id,
      explanationUnitId: row.explanation_unit_id,
      kicker: row.kicker,
      framing: framing.data,
    },
    brief: row.brief,
    pages: row.pages,
    attribution: 'none',
  };
}

/**
 * The subject a job's key names, or `undefined` for a key that is neither a library recipe nor a stored order. A stored
 * recipe that was retired is not a subject: nothing is produced for it any more.
 */
export async function subjectOf(db: Kysely<Database>, key: string): Promise<ProductionSubject | undefined> {
  const code = codeRecipeOf(key);
  if (code !== undefined) return librarySubject(code);
  if (isGeneratedRecipeKey(key)) {
    const stored = await makeStoredRecipes(db).get(key);
    return stored === undefined || stored.status === 'retired' ? undefined : librarySubject(stored);
  }
  return isMadeToOrderKey(key) ? madeToOrderSubject(db, key) : undefined;
}
