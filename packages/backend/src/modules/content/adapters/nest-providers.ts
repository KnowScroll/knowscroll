import { lockKeepPositionTarget } from './keep-position-target.js';
import { LOCK_KEEP_POSITION_TARGET } from '../public.js';
import { lockCurrentEncounters } from './current-encounters.js';
import { LOCK_CURRENT_ENCOUNTERS } from '../public.js';
import type { Kysely } from 'kysely';
import type { PgBoss } from 'pg-boss';
import type { WorkerConfig } from '../../../infrastructure/config/index.js';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withSessionLock } from '../../../infrastructure/postgres/session-lock.js';
import type { TopicGrowthLock } from '../production/grow-topics.js';
import { makeImportEditorialScroll } from '../application/import-editorial-scroll.js';
import { makeEnqueueScrollProduction } from './enqueue-production.js';
import {
  READ_DISCOVERY_CANDIDATES,
  READ_EXACT_ENCOUNTER,
  READ_OFFER_ENCOUNTER,
  READ_CONTINUATIONS,
  READ_NEXT_LINKS,
  READ_SERIES_TOTAL,
  RESOLVE_CONTINUITY_LINK,
  READ_ENCOUNTER_TOPICS,
  READ_REVISION_TOPICS,
  READ_SAVED_METADATA,
  READ_SAVED_PAGE_METADATA,
  READ_PUBLIC_CONTENT,
  SHARE_PICTURES,
  type SharePictures,
  READ_SHAREABLE_CONTENT,
  READ_CONTENT_SEQUENCE,
  READ_CONTENT_SEQUENCES,
  VALIDATE_SNIPPET_ANCHOR,
  RESOLVE_SNIPPET_ANCHOR,
  READ_ENCOUNTER_ATTRIBUTION,
  FIND_ASSET_FOR_ACTION,
  FIND_OPENABLE_ASSET,
  READ_SCROLL_READING_FACTS,
  READ_SCROLL_PLAY_FACTS,
  READ_SENT_SCROLL_PLAY_FACTS,
  READ_SCROLL_ASK_FACTS,
  READ_SCROLL_QUICK_ANSWER_FACTS,
  READ_ADMITTED_COVERAGE_MAPPING,
  LOCK_CURRENT_COVERAGE_AUTHORITIES,
  READ_REGION_ENCOUNTER_CANDIDATES,
  LOCK_REGION_ENCOUNTER_CANDIDATES,
  RENDER_SCROLL,
  CHOOSE_SCROLL_RECIPE,
  READ_SCROLL_PRODUCTION,
  READ_RELEASED_COVERAGE,
  READ_GAP_RECIPES,
  READ_RECIPE_STATES,
  CHOOSE_SHARED_SCROLL_RECIPE,
  RECORD_MADE_TO_ORDER_SCROLL,
  READ_MADE_TO_ORDER_PRODUCTION,
  READ_MADE_TO_ORDER_PRODUCTION_IN,
  READ_SCROLL_EVIDENCE,
  READ_SCROLL_SOURCE_PAGES,
  CHECK_ASSET_AUDIENCE,
  ENQUEUE_SCROLL_PRODUCTION,
  READ_PLAY_LEVEL,
  READ_LIBRARY_PASSAGES,
  READ_LIBRARY_REELS,
  READ_REEL_FOR_SCROLL,
  ORDER_REEL_FOR_RECIPE,
  READ_RELEASED_FACET_SCROLLS,
  READ_LIBRARY_FINDS,
  CATALOGUE,
  type Catalogue,
  type CheckAssetAudience,
  type EnqueueScrollProduction,
  type ReelOrders,
  type ReadMadeToOrderProduction,
  type ReadOrderAudience,
  type RenderScroll,
  type ReadRevisionTopics,
} from '../public.js';
import {
  readDiscoveryCandidates,
  readExactEncounter,
  readOfferEncounter,
  readContinuations,
  resolveContinuityLink,
  readEncounterTopics,
  makeReadRevisionTopics,
  readSavedMetadata,
  readSavedPageMetadata,
  readEncounterAttribution,
  readPlayLevel,
} from './discovery-store.js';
import { readNextLinks } from './continuity-sql.js';
import { makeRenderScroll } from './render-scroll.js';
import { readScrollPlayFacts, readSentScrollPlayFacts } from './scroll-play-facts.js';
import { readScrollAskFacts } from './scroll-ask-facts.js';
import { readScrollQuickAnswerFacts } from './scroll-quick-answer-facts.js';
import { makeReadPublicContent, readShareableContent } from './shareable-content.js';
import { admitEditorialCoverage } from './editorial-coverage.js';
import { compileEditorialSourceFile, parseEditorialSourceFile } from './editorial-sources.js';
import { recipeOfEditorialSourceV3 } from './scroll-compiler-v3.js';
import { findAssetForAction, findOpenableAsset, makeAdmissionStore, readScrollReadingFacts } from './postgres-store.js';
import {
  makeCheckAssetAudience,
  makeReadMadeToOrderProduction,
  readMadeToOrderProductionIn,
  readScrollEvidence,
  readScrollSourcePages,
  recordMadeToOrderScroll,
} from './made-to-order.js';
import { readAdmittedCoverageMapping, lockCurrentCoverageAuthorities } from './coverage-store.js';
import { readContentSequence, readContentSequences, readSeriesTotal } from './content-sequence.js';
import { makeSharePictures } from './share-picture-store.js';
import { resolveSnippetAnchor, validateSnippetAnchor } from './snippet-anchors.js';
import { chooseScrollRecipe, chooseScrollRecipeIn, readScrollProduction } from './production-state.js';
import { readGapRecipes, readRecipeStates, readReleasedCoverage } from './gap-reads.js';
import { readRegionEncounterCandidates, lockRegionEncounterCandidates } from './region-candidates.js';
import { makeCatalogue } from './catalogue-store.js';
import { makeReadLibraryPassages } from './library-passages.js';
import { readLibraryReels } from './library-reels.js';
import { readReelForScroll } from './reel-for-scroll.js';
import { composeReelOrders } from './cutroom-v2/compose.js';
import { readReleasedFacetScrolls } from './facet-scrolls.js';
import { makeReadLibraryFinds } from './library-finds.js';

/**
 * The Reel queue's order and follow (#966), bound by the worker alone. Where the worker holds no cutroom-v2 settings
 * (`KS_CUTROOM_V2_URL` and `KS_CUTROOM_V2_TOKEN` unset) the port is `null`, so a world without the engine orders nothing and the token
 * is never read by any other process.
 */
export function reelOrderProviders(tokens: {
  readonly database: symbol;
  readonly workerConfig: symbol;
  readonly logEvent: symbol;
}) {
  return [
    {
      provide: ORDER_REEL_FOR_RECIPE,
      inject: [tokens.database, tokens.workerConfig, tokens.logEvent],
      useFactory: (db: Kysely<Database>, config: WorkerConfig, logEvent: LogEvent): ReelOrders | null =>
        config.cutroomV2 === undefined
          ? null
          : composeReelOrders(db, { world: config.world, ...config.cutroomV2, logEvent }),
    },
  ];
}

/**
 * Reusable outer wiring (blueprint §22): content's scope-bound read ports, used inside a personal
 * transaction by experience and evidence. Composition roots only.
 */
export function contentProviders() {
  return [
    { provide: READ_REGION_ENCOUNTER_CANDIDATES, useValue: readRegionEncounterCandidates },
    { provide: LOCK_REGION_ENCOUNTER_CANDIDATES, useValue: lockRegionEncounterCandidates },
    { provide: LOCK_KEEP_POSITION_TARGET, useValue: lockKeepPositionTarget },
    { provide: LOCK_CURRENT_ENCOUNTERS, useValue: lockCurrentEncounters },
    { provide: READ_DISCOVERY_CANDIDATES, useValue: readDiscoveryCandidates },
    { provide: READ_EXACT_ENCOUNTER, useValue: readExactEncounter },
    { provide: READ_OFFER_ENCOUNTER, useValue: readOfferEncounter },
    { provide: READ_CONTINUATIONS, useValue: readContinuations },
    { provide: READ_NEXT_LINKS, useValue: readNextLinks },
    { provide: READ_SERIES_TOTAL, useValue: readSeriesTotal },
    { provide: RESOLVE_CONTINUITY_LINK, useValue: resolveContinuityLink },
    { provide: READ_ENCOUNTER_TOPICS, useValue: readEncounterTopics },
    { provide: READ_SAVED_METADATA, useValue: readSavedMetadata },
    { provide: READ_SAVED_PAGE_METADATA, useValue: readSavedPageMetadata },
    { provide: READ_SHAREABLE_CONTENT, useValue: readShareableContent },
    { provide: READ_LIBRARY_REELS, useValue: readLibraryReels },
    { provide: READ_REEL_FOR_SCROLL, useValue: readReelForScroll },
    { provide: READ_RELEASED_FACET_SCROLLS, useValue: readReleasedFacetScrolls },
    { provide: READ_CONTENT_SEQUENCE, useValue: readContentSequence },
    { provide: READ_CONTENT_SEQUENCES, useValue: readContentSequences },
    { provide: VALIDATE_SNIPPET_ANCHOR, useValue: validateSnippetAnchor },
    { provide: RESOLVE_SNIPPET_ANCHOR, useValue: resolveSnippetAnchor },
    { provide: READ_ENCOUNTER_ATTRIBUTION, useValue: readEncounterAttribution },
    { provide: READ_PLAY_LEVEL, useValue: readPlayLevel },
    { provide: FIND_ASSET_FOR_ACTION, useValue: findAssetForAction },
    { provide: FIND_OPENABLE_ASSET, useValue: findOpenableAsset },
    { provide: RECORD_MADE_TO_ORDER_SCROLL, useValue: recordMadeToOrderScroll },
    { provide: READ_SCROLL_SOURCE_PAGES, useValue: readScrollSourcePages },
    { provide: READ_MADE_TO_ORDER_PRODUCTION_IN, useValue: readMadeToOrderProductionIn },
    { provide: READ_SCROLL_EVIDENCE, useValue: readScrollEvidence },
    { provide: READ_SCROLL_READING_FACTS, useValue: readScrollReadingFacts },
    { provide: READ_SCROLL_PLAY_FACTS, useValue: readScrollPlayFacts },
    { provide: READ_SENT_SCROLL_PLAY_FACTS, useValue: readSentScrollPlayFacts },
    { provide: READ_SCROLL_ASK_FACTS, useValue: readScrollAskFacts },
    { provide: READ_SCROLL_QUICK_ANSWER_FACTS, useValue: readScrollQuickAnswerFacts },
    { provide: READ_ADMITTED_COVERAGE_MAPPING, useValue: readAdmittedCoverageMapping },
    { provide: LOCK_CURRENT_COVERAGE_AUTHORITIES, useValue: lockCurrentCoverageAuthorities },
    { provide: CHOOSE_SCROLL_RECIPE, useValue: chooseScrollRecipe },
    { provide: READ_SCROLL_PRODUCTION, useValue: readScrollProduction },
  ];
}

/**
 * The `Catalogue` port (#674, D-419) over the process's pool, for every process that reads the topic catalogue: it keeps the
 * current release for a few seconds and reads a newer one without a restart. Shared tables only; composition roots only.
 */
export function catalogueProviders(tokens: { readonly database: symbol }) {
  return [
    {
      provide: CATALOGUE,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): Catalogue => makeCatalogue(db),
    },
  ];
}

/**
 * Reads of Scrolls ordered from code that need the database handle: where an order's production
 * stands (the resolver, in the worker) and whether a caller may read an asset (the API's document
 * read). `orderAudiences` names the token of each module that orders Scrolls; an order none of them claims is
 * open to nobody.
 */
export function madeToOrderProviders(tokens: {
  readonly database: symbol;
  readonly orderAudiences?: readonly symbol[];
}) {
  return [
    {
      provide: READ_MADE_TO_ORDER_PRODUCTION,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): ReadMadeToOrderProduction => makeReadMadeToOrderProduction(db),
    },
    {
      provide: CHECK_ASSET_AUDIENCE,
      inject: [tokens.database, ...(tokens.orderAudiences ?? [])],
      useFactory: (db: Kysely<Database>, ...audiences: ReadOrderAudience[]): CheckAssetAudience =>
        makeCheckAssetAudience(db, audiences),
    },
  ];
}

/**
 * The library's prose and calls for a room's daily items and Launch (v3 R-5, R-6): the Scrolls under a topic, one block's text on
 * the exact current revision, and the calls of the Scrolls under a topic. Shared public content read on the pool with no personal scope, for the worker and the operator.
 */
export function libraryPassageProviders(tokens: { readonly database: symbol }) {
  return [
    {
      provide: READ_LIBRARY_PASSAGES,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => makeReadLibraryPassages(db),
    },
    {
      provide: READ_LIBRARY_FINDS,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => makeReadLibraryFinds(db),
    },
  ];
}

/**
 * The shared-library reads and Create's chooser for the gap loop (#674, D-414): what the library can serve now, the recipes that
 * would serve a planet, the standing of named stored recipes, and the recipe a catalogue brief commissions. They read shared
 * tables only on the process's pool and take no personal scope; composition roots only.
 */
export function sharedLibraryProviders(tokens: { readonly database: symbol }) {
  return [
    {
      provide: READ_RELEASED_COVERAGE,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => () => readReleasedCoverage(db),
    },
    {
      provide: READ_GAP_RECIPES,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => (target: Parameters<typeof readGapRecipes>[1]) =>
        readGapRecipes(db, target),
    },
    {
      provide: READ_RECIPE_STATES,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => (keys: readonly string[]) => readRecipeStates(db, keys),
    },
    {
      provide: CHOOSE_SHARED_SCROLL_RECIPE,
      inject: [tokens.database],
      useFactory:
        (db: Kysely<Database>) =>
        (brief: Parameters<typeof chooseScrollRecipeIn>[1], options?: Parameters<typeof chooseScrollRecipeIn>[2]) =>
          chooseScrollRecipeIn(db, brief, options),
    },
  ];
}

/** The sender of production jobs outside a transaction, over the process's pg-boss (the branch resolver, the operator). */
export function scrollProductionSenderProviders(tokens: { readonly boss: symbol }) {
  return [
    {
      provide: ENQUEUE_SCROLL_PRODUCTION,
      inject: [tokens.boss],
      useFactory: (boss: PgBoss): EnqueueScrollProduction => makeEnqueueScrollProduction(boss),
    },
  ];
}

/** `renderScroll` for the API's composition root: reads the shared document outside any transaction. */
export function contentRenderProviders(tokens: { readonly database: symbol }) {
  return [
    {
      provide: RENDER_SCROLL,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): RenderScroll => makeRenderScroll(db),
    },
    {
      provide: READ_REVISION_TOPICS,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): ReadRevisionTopics => makeReadRevisionTopics(db),
    },
    {
      provide: READ_PUBLIC_CONTENT,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => makeReadPublicContent(db),
    },
    {
      provide: SHARE_PICTURES,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): SharePictures => makeSharePictures(db),
    },
  ];
}

/**
 * The operator command's use case (`dist/operator.js content import-editorial`): admits an authored
 * editorial Scroll over its own database handle. Re-exported by the API's `modules/content.ts`,
 * because only composition roots choose concrete implementations.
 */
export function importEditorialScrollUseCase(db: Kysely<Database>) {
  return makeImportEditorialScroll({
    parseSource: parseEditorialSourceFile,
    compile: compileEditorialSourceFile,
    recipeOf: recipeOfEditorialSourceV3,
    admitCoverage: admitEditorialCoverage,
    ...makeAdmissionStore(db),
  });
}

export { makeReadLibraryPassages } from './library-passages.js';
/** The operator's `content catalogue sync` and `status` (D-419), and the catalogue over a handle for composition roots and fixtures. */
export { isCatalogueQuestion } from '../domain/catalogue/question.js';
export {
  catalogueStatus,
  setCatalogueQuestion,
  showServableTopics,
  syncCatalogue,
  type CatalogueSyncSummary,
  type SetQuestionSummary,
} from './catalogue-sync.js';
export { appendRelease, makeCatalogue, readCatalogueIn } from './catalogue-store.js';
/**
 * Topic growth (#674, D-422): the scheduled step's pieces and the operator's `content propose-topic` and `content topic-candidates`. A new topic
 * grows from a candidate page code found, a model places it under an existing system, and code admits it as a catalogue release that is not
 * servable until the library has released supply for it.
 */
export { makeProposeTopic, previewTopicProposal, type ProposeTopicResult } from '../production/propose-topic.js';
export { makeSeedTopicCandidates, type ReadResearchPage, type SeedResult } from '../production/topic-seeds.js';
export {
  makeGrowTopics,
  proposeUnderLock,
  type GrowTopicsIdle,
  type GrowTopicsResult,
  type TopicGrowthLock,
} from '../production/grow-topics.js';
export {
  CANDIDATE_STATUSES,
  countCandidates,
  listCandidates,
  readCandidate,
  type CandidateListing,
  type CandidateStatus,
} from './topic-candidates.js';
export { TOPIC_GROWTH_POLICY } from '../domain/catalogue/topic-growth.js';
/** The owner's approval of each topic that grew (D-422): the text an operator reads, and the decision. */
export {
  decideTopic,
  reviewCandidates,
  type GrownTopicText,
  type ReviewedCandidate,
  type TopicDecisionResult,
} from '../production/topic-review.js';
export { fetchResearchWithLinks } from '../../../infrastructure/research/public-pages.js';
/**
 * Page finding by web search (#895): the gap loop's step and the operator's `content find-pages`, the search ledger's list and write-off, and the
 * two infrastructure functions the composition roots hand it. Search runs only where `KS_RESEARCH_SEARCH_ENABLED=1` and the daily cap is above 0.
 */
export { makeFindPages, countFreshPages, type FindPages, type FindPagesResult } from '../production/find-pages.js';
export { listSearches, writeOffSearch, SEARCH_STATES, type SearchState } from './research-searches.js';
export { fetchResearchPage } from '../../../infrastructure/research/public-pages.js';
export {
  listLivePictures,
  makeReadLivePictures,
  putLivePicture,
  retireLivePicture,
  type LivePictureListing,
  type PutLivePicture,
  type PutLivePictureResult,
} from './live-picture-store.js';
export { serperSearch } from '../../../infrastructure/research/serper.js';
/**
 * The live code generator's adapters (#895, D-480): the candidates and the stored document of one (reads only) and the checker, which drives the
 * installed Chrome. Playwright is loaded when the checker first runs, never at start-up.
 */
export {
  listLivePictureCandidates,
  readLivePictureSource,
  type LivePictureCandidate,
  type LivePictureSource,
} from './live-picture-candidates.js';
export { LiveCheckerUnavailable, makeLiveProgramChecker, type LiveProgramChecker } from './live-picture-checker.js';
/** The topic growth pass's session advisory lock: one pass at a time, on one dedicated connection, with no transaction across a model call. */
export const topicGrowthLock = (db: Kysely<Database>): TopicGrowthLock => ({
  exclusively: (work) => withSessionLock(db, 'content.grow-topics', work),
});
export { readLibraryReels } from './library-reels.js';
export { readReleasedFacetScrolls } from './facet-scrolls.js';
export { makeReadLibraryFinds } from './library-finds.js';
export { makeCutroomReelImporter, type CutroomImportSettings } from './import-cutroom-reel.js';
export { makeMediaAccess } from './media-access.js';

/** Composition-only factory for the worker's bounded, nonpersonal Scroll operator. */
export { makeProduceScroll as produceScrollUseCase } from '../production/produce.js';
export { makeProgramRecorder } from './story-program.js';
export { makeStoryStills } from './story-stills.js';
export { makeSharePictures } from './share-picture-store.js';
export { makePhotographForLinks } from './share-picture.js';
/** The operator's `content propose-recipes` and `content recipes`: stored recipes for the planets that exist (#674, D-412). */
export { makeProposeRecipes, previewRecipeProposal, type ProposeRecipesResult } from '../production/propose-recipes.js';
export { readGapRecipes, readRecipeStates, readReleasedCoverage } from './gap-reads.js';
export { chooseScrollRecipeIn, readScrollProductionIn } from './production-state.js';
export { MAX_PROPOSAL_RETRY } from '../production/recipe-brief.js';
export { listStoredRecipes, retireStoredRecipe, RETIRE_REASON_MAX } from './recipe-proposals.js';
/** What the operator's writer spike shares: the one model it accepts, the most jobs that run at once and the batch that runs them (#771). */
export { runSpikeJobs, SPIKE_MAX_CONCURRENCY, SPIKE_MODEL } from '../production/spike-run.js';
/** The most paid requests the document v3 writer sends for one run: the writer and its two repairs (D-445). */
export { REQUEST_BOUND_V3_WRITER } from '../production/topics.js';
/**
 * The support repair of the writer stage (D-484): the checker a world chose (its harness, role id and cap), the role ids of the two checkers, and the
 * operator's replay of the check on stored revisions.
 */
export { SUPPORT_CHECKER_ROLE_IDS, SUPPORT_CHECKERS, type SupportChecker } from '../production/support-repair.js';
export type { SupportCheckerParts } from '../production/support-repair-step.js';
export {
  makeSupportRepairReplay,
  readerOver as supportReplayReaderOver,
  SUPPORT_REPLAY_MAX_REQUESTS,
  SUPPORT_REPLAY_MAX_REVISIONS,
  type ReplayLine as SupportRepairReplayLine,
  type ReplaySummary as SupportRepairReplaySummary,
  type SupportReplayTarget,
} from '../production/support-repair-replay.js';
/**
 * The operator's writer spike for the document v3 writer (#771): the ten recipes' plans, the two arms, the spike that
 * writes one recipe in one arm, and what the blind-read page needs of a stored document. Nothing is admitted or published.
 */
export {
  makeWriterSpikeV3,
  SPIKE_ID_PATTERN,
  spikeJobLabel,
  type SpikeJobV3,
  type SpikeLineV3,
  type SpikeResultV3,
} from '../production/spike-v3/run.js';
export {
  parseSpikeArms,
  parseSpikeTopicsV3,
  SPIKE_ARMS,
  SPIKE_TOPICS_V3,
  type SpikeArm,
  type SpikeTopicV3,
} from '../production/spike-v3/plans.js';
export { describePicture, ScrollDocumentV3 } from '@knowscroll/scroll-model';
/**
 * The support check of a library Scroll (D-415): the use case, the job that runs it for a queue delivery, the sweep that finds held
 * revisions with no result, the send that hands one over, and the operator's replay that measures the check against the
 * operator's own release and reject decisions.
 */
export { makeCheckLibrarySupport } from '../production/library-support-check.js';
export { makeRunLibrarySupportCheck, makeSweepLibrarySupport } from '../production/library-support-job.js';
export { makeEnqueueLibrarySupport } from './enqueue-library-support.js';
export {
  LIBRARY_SUPPORT_REPLAY_MAX_REQUESTS,
  LIBRARY_SUPPORT_REPLAY_MAX_REVISIONS,
  makeLibrarySupportReplay,
  type ReplayLine as LibrarySupportReplayLine,
  type ReplaySummary as LibrarySupportReplaySummary,
} from '../production/library-support-replay.js';
/** The job one `content.produce-scroll` delivery runs, and the operator's enqueue and status reads. */
export { makeRunScrollProduction } from '../production/job.js';
export { makeEnqueueScrollProduction } from './enqueue-production.js';
export { readLibraryStatus } from './production-state.js';
/** The facts the Sonnet rewrite's cost estimate rests on, and the stored recipes it may name (#895, D-477). */
export { readProducedStoredRecipeKeys } from './produced-recipes.js';
/** The operator's review gate for library v2 Scrolls: list, show, release, reject (D-138). */
export { makeReviewGate, type ReviewGate } from './review-gate.js';
/** The review gate on the app's operator screen (#780): the API composition root binds it with its operator check. */
export { deciderOfAccount, makeOperatorReview } from './operator-review.js';
/** The operator's list of cutroom-v2 Reel orders (#913): the API composition root binds it with its operator check. */
export { makeOperatorReelOrders } from './cutroom-v2/operator-orders.js';
/**
 * The release policy of held library Scrolls (#674, D-418): the worker's release step (off until switched on), the operator's topic approvals,
 * the withdrawal that also revokes a topic and the status of counts. Every release goes through the review gate's own.
 */
export { makeReleasePolicy, type ReleasePolicy, type ReleasePolicySettings } from './release-policy.js';
/** Bounded shared retrieval capabilities; no feature consumers are installed by this slice. */
export {
  readEncounterAttribution,
  readPlayLevel,
  readDiscoveryCandidates,
  readExactEncounter,
  readContinuations,
  resolveContinuityLink,
  readEncounterTopics,
  readSavedMetadata,
} from './discovery-store.js';
export { admitContinuity } from './continuity-admission.js';
/** The operator's `content admit-continuity`: the library plan's series and related moves. */
export { admitLibraryContinuityUseCase } from './library-continuity.js';
export { makeAdmissionStore } from './postgres-store.js';
/** Trusted composition/CI fixture seam only. Never bind its approval callback to request input. */
export {
  coverageAdmissionUseCase,
  makeCoverageAdmissionPorts,
  coverageCatalogueOf,
  planCoverageCatalogue,
  readAdmittedCoverageMapping,
  makeReadAdmittedCoverageMapping,
  coverageHeadPorts,
  lockCurrentCoverageAuthorities,
  readCurrentCoverageAuthorities,
} from './coverage-store.js';
/** The operator's `content readmit-coverage`; decides generated Scrolls' coverage again from the plan. */
export { readmitCoverageUseCase } from './readmit-coverage.js';
export { readmitRecipeCoverage } from '../application/readmit-recipe-coverage.js';
export { makeAdmitCoverage } from '../application/admit-coverage.js';
/** Decides a Reel's coverage from its script and recipe (#674, slice 5.1): publication and `readmit-coverage` use it. */
export { admitReelCoverage } from '../application/admit-reel-coverage.js';

export { lockCurrentEncounters } from './current-encounters.js';
export {
  readRegionEncounterCandidates,
  lockRegionEncounterCandidates,
  contentRegionStores,
} from './region-candidates.js';

export { lockKeepPositionTarget } from './keep-position-target.js';

export { readSavedPageMetadata } from './discovery-store.js';
export { makeReadPublicContent, readShareableContent } from './shareable-content.js';
export { readContentSequence, readContentSequences } from './content-sequence.js';
export { readScrollPlayFacts, readSentScrollPlayFacts } from './scroll-play-facts.js';
export { readScrollAskFacts } from './scroll-ask-facts.js';
export { readScrollQuickAnswerFacts } from './scroll-quick-answer-facts.js';
export { resolveSnippetAnchor, validateSnippetAnchor } from './snippet-anchors.js';

/** The operator's Reel commands over real adapters (#240, D-041). */
export { checkShippedReelScript, composeReelOperator, type ReelSettings } from './reel/compose.js';
export { contentReelStores } from './reel/stores.js';
export { composeCutroomV2Operator, composeReelOrders, type CutroomV2Settings } from './cutroom-v2/compose.js';
export { readReelForScroll } from './reel-for-scroll.js';
export { postgresCutroomV2Ledger } from './cutroom-v2/ledger.js';
export { cutroomV2Client } from './cutroom-v2/http-client.js';
export { contentCutroomV2Stores } from './cutroom-v2/stores.js';
/** Publishes a made Reel in one transaction, with its coverage decided by code (#674, slice 5.1). CI fixtures publish with it too. */
export { postgresReelPublisher } from './reel/postgres-publisher.js';
export type { ReelOperator } from '../application/reel/operator.js';
export type { PublishReel } from '../application/reel/ports.js';

export {
  contentOldScrollRemoval,
  findWronglyWithdrawnAssets,
  prepareOldScrolls,
  repairWronglyWithdrawnAssets,
  withdrawOldAssets,
  withOldScrollCleanupLock,
} from './old-scroll-removal.js';
