import type { PersonalScopeTx } from '../../identity/public.js';
import type {
  CatalogueBrief,
  ChooseRecipeOptions,
  ScrollProductionReading,
  ScrollProductionState,
  ScrollRecipeChoice,
} from '../domain/library/serving.js';
import type { GapRecipe, ReleasedCoverage } from '../domain/library/gap-facts.js';

/** The most seconds one find-pages run takes (#895): what the gap loop's brief queue adds to its claim for each gap it may look for pages for. */
export { FIND_PAGES_WORST_SECONDS } from '../domain/library/page-search.js';
/**
 * Scroll production as shared worker jobs (D-037): the queue and its job, and the two reads
 * Quartermaster makes. A request is commissioned by choosing a library recipe by code and sending its
 * job in the request's own transaction; the shared run's standing is read without any lock.
 */
export {
  produceScrollQueue,
  produceAnswerQueue,
  produceScrollJob,
  produceScrollSingletonKey,
  ProduceScrollJobSchema,
  type ProduceScrollJob,
} from '../production/events.js';
/**
 * The scheduled topic growth step (#674, D-422): the queue only. What it does (seeding candidates, proposing a place, admitting a topic)
 * is composed in the worker from `nest-providers`.
 */
export { growTopicsQueue, GrowTopicsPayloadSchema, type GrowTopicsPayload } from '../production/topic-growth-events.js';
export type {
  RunScrollProduction,
  ScrollProductionJobOutcome,
  ScrollProductionSettings,
  ProduceScroll,
} from '../production/job.js';
/**
 * The support check of a library Scroll (D-415): one check job for a held revision, and the sweep that hands over every held revision
 * that has no result. IDs only; the worker consumes both and sends the check after the delivery that held a revision.
 */
export {
  checkLibrarySupportQueue,
  checkLibrarySupportJob,
  sweepLibrarySupportQueue,
  type CheckLibrarySupportJob,
} from '../production/library-support-events.js';
export { checkerVersionOfRecipe } from '../production/library-support-kinds.js';
/**
 * The release step of the release policy (#674, D-418): a sweep every ten minutes that releases a held library Scroll the policy allows. IDs
 * only; the worker consumes it, and it is off until the owner switches the policy on.
 */
export { sweepReleasePolicyQueue } from '../production/release-policy-events.js';
export { libraryRecipes, planLibraryProduction, planRegeneration } from '../domain/library/serving.js';
/** What a Sonnet rewrite of served Scrolls would cost, worked out before anything is sent (#895, D-477). */
export {
  estimateRegeneration,
  SONNET_PRICES,
  type EstimateLimits,
  type PriceTable,
  type RecipeFacts,
  type RegenerationEstimate,
} from '../domain/regeneration-estimate.js';
export type {
  CatalogueBrief,
  ChooseRecipeOptions,
  LibraryProductionPlan,
  LibraryRecipeStatus,
  ProductionSend,
  RegenerationPlan,
  RegenerationState,
  ScrollProductionReading,
  ScrollProductionState,
  ScrollRecipeChoice,
} from '../domain/library/serving.js';
/**
 * Chooses the library recipe a missing-supply request commissions; read inside the caller's personal transaction. The recipes
 * come from the recipe book: the library plan's, and the ones stored in the database (D-412). `options.allow` says which of
 * the two kinds the day's caps leave open, and `options.plannedUnit` the explanation unit a Planner opportunity aimed at.
 */
export type ChooseScrollRecipe = (
  scope: PersonalScopeTx,
  brief: CatalogueBrief,
  options?: ChooseRecipeOptions,
) => Promise<ScrollRecipeChoice>;
export const CHOOSE_SCROLL_RECIPE = Symbol('content.chooseScrollRecipe');
/**
 * Where one recipe's production stands (`stopped` for a key the plan does not hold) and the take a
 * send for it should name.
 */
export type ReadScrollProduction = (scope: PersonalScopeTx, recipe: string) => Promise<ScrollProductionReading>;
export const READ_SCROLL_PRODUCTION = Symbol('content.readScrollProduction');
/**
 * The reads and the chooser the gap loop uses with no person (#674, D-414): they read shared tables only, over the process's
 * database handle, and are bound by `sharedLibraryProviders`. `ReadReleasedCoverage`: what the library can serve readers now, by
 * planet and facet. `ReadGapRecipes`: the recipes that would serve a planet (and facet) and where each one's production stands.
 * `ReadRecipeStates`: the standing of named stored recipes. `ChooseSharedScrollRecipe`: Create's chooser, the same rule whoever asks.
 */
export type { GapRecipe, ReleasedCoverage, ReleasedPlanet } from '../domain/library/gap-facts.js';
export type ReadReleasedCoverage = () => Promise<ReleasedCoverage>;
export const READ_RELEASED_COVERAGE = Symbol('content.readReleasedCoverage');
export type ReadGapRecipes = (target: CatalogueBrief) => Promise<readonly GapRecipe[]>;
export const READ_GAP_RECIPES = Symbol('content.readGapRecipes');
export type ReadRecipeStates = (keys: readonly string[]) => Promise<ReadonlyMap<string, ScrollProductionState>>;
export const READ_RECIPE_STATES = Symbol('content.readRecipeStates');
export type ChooseSharedScrollRecipe = (
  brief: CatalogueBrief,
  options?: ChooseRecipeOptions,
) => Promise<ScrollRecipeChoice>;
export const CHOOSE_SHARED_SCROLL_RECIPE = Symbol('content.chooseSharedScrollRecipe');
/** What one proposal of recipes for a planet came to: stored recipes, a refusal, a closed run, a spent budget or an unknown attempt (#674, D-412). */
export type { ProposeRecipesResult } from '../production/propose-recipes.js';
/** Code-selected production topics and predictable model-request ceiling; no research is exported. */
export {
  parseProductionRecipe,
  parseScrollTopic,
  MAX_TAKE_NUMBER,
  REQUEST_BOUND_PER_TOPIC,
  REQUEST_BOUND_V2_PER_TOPIC,
  REQUEST_BOUND_V3_PER_TOPIC,
  requestBoundOf,
  SCROLL_PRODUCTION_VERSION,
  QUEUED_ARMS,
  STORY_REQUEST_BOUND,
  WRITER_ARMS,
  WRITER_ROLE_IDS,
} from '../production/topics.js';
export type { ScrollTopic, WriterArm } from '../production/topics.js';
/** Every recipe production can run: a code recipe or a stored one (`gen-…`, D-412). */
export type { ProductionRecipeKey } from '../domain/library/serving.js';
/** The statuses a stored recipe moves through, for the operator's list. */
export { RECIPE_STATUSES, type RecipeStatus } from '../domain/library/generated.js';
export type { ProduceScrollResult } from '../production/types.js';
export type { LookRequest } from '../production/story/index.js';
