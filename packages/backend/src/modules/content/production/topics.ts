import { RECIPES, type RecipeKey } from '../domain/library/index.js';
import { isGeneratedRecipeKey, type GeneratedRecipeKey } from '../domain/library/generated.js';

/**
 * The version of the jobs that make a Scroll: a story, told and staged in steps (D-526). A recipe has one job per version and take, so a new
 * version gives every recipe fresh takes: it must change when a step's version does in a way that is worth them.
 */
export const STORY_PRODUCTION_VERSION = 'scroll-production-v4.v1';
/**
 * The most questions one story may ask, so that none goes on for ever. A good one asks about 40, one with many repairs and drawings of its own
 * about 115. The making knows how many are left and begins no step it may not finish (`ROOM`).
 */
export const STORY_REQUEST_BOUND = 150;
export { MAX_TAKES_PER_RECIPE, MAX_TAKE_NUMBER } from '../domain/library/serving.js';
export type ScrollTopic = RecipeKey;
/** Parse a bounded, code-defined topic identifier. */
export function parseScrollTopic(raw: string | undefined): ScrollTopic | undefined {
  return raw !== undefined && Object.hasOwn(RECIPES, raw) ? (raw as ScrollTopic) : undefined;
}

/**
 * The key of a recipe a job may run: a code recipe, or a stored one by its `gen-` shape (D-412). The shape says only that
 * the key may be a stored recipe: whether the row exists is `subjectOf`'s question, asked of the database.
 */
export function parseProductionRecipe(raw: string | undefined): ScrollTopic | GeneratedRecipeKey | undefined {
  if (raw === undefined) return undefined;
  return parseScrollTopic(raw) ?? (isGeneratedRecipeKey(raw) ? raw : undefined);
}
