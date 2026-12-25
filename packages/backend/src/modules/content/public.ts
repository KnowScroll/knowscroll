/**
 * Content's public surface for other modules and the apps: the read ports experience and evidence
 * use, and the admission use case's types. Everything here is framework-free; the ports are
 * implemented by `adapters/` and bound by the composition roots through
 * `adapters/nest-providers.ts`.
 *
 * Content is shared, not personal. Reads use the caller transaction; admission writes require
 * an operator-owned admission capability and never record who consumed content.
 */
import type { z } from 'zod';
import type { ConversationContentProjectionSchema, OfferCover } from '@knowscroll/contracts';
import {
  canonicalSha256,
  INTERACTION_KINDS,
  INTERACTION_KINDS_V2,
  pictureStyleOfTopic,
  type BlockStateSnapshot,
  type Framing,
  type LivePicture,
  type PictureStyleId,
  type ScrollDocument,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import type { AccountAccess, PersonalAuthority, PersonalScopeTx, ReadOn } from '../identity/public.js';
import type { AssetKind } from './domain/provenance.js';
import type { CoverageAuthority } from './domain/coverage.js';
import type { ReadingFacts } from './domain/reading-facts.js';
import type { FacetScrollsRead } from './domain/library/facet-scrolls.js';
import type { PlayLevel } from './domain/traits.js';
import { seedSnapshot } from './domain/catalogue/seed.js';
import { labelOfId, makeSnapshot, type CatalogueSnapshot } from './domain/catalogue/snapshot.js';
import type { NodeRow, RevisionRow } from './domain/catalogue/types.js';
import type { Catalogue } from './application/catalogue.js';
import { LIBRARY_SYSTEMS } from './domain/library/index.js';

/** The most seconds one find-pages run takes (#895): what the gap loop's brief queue adds to its claim for each gap it may look for pages for. */
export { FIND_PAGES_WORST_SECONDS } from './domain/library/page-search.js';
export { checkLiveProgram, FORBIDDEN_PROGRAM_WORDS, type ProgramCheck } from './domain/live-picture/program-check.js';
/** What a client declares to be sent live code pictures (`ClientCapabilities.livePictures`): experience reads it without importing the model. */
export { LIVE_PICTURES_CAPABILITY } from '@knowscroll/scroll-model';

export { PROVENANCE_KINDS, type AssetKind, type ProvenanceKind } from './domain/provenance.js';
export { type ReadingFacts } from './domain/reading-facts.js';
export { PLAY_LEVELS, type EncounterTraits, type PlayLevel } from './domain/traits.js';
export {
  makeImportEditorialScroll,
  type ImportEditorialScroll,
  type ImportEditorialScrollResult,
  type ImportOutcome,
  type ImportRefusal,
} from './application/import-editorial-scroll.js';

/** The facts an action command needs about its target asset. */
export interface AssetForAction {
  readonly revision: number;
  readonly admitted: boolean;
  /**
   * Present when the caller named a revision: whether that revision exists and the review gate has not
   * held or rejected it (D-138). A revision the gate withheld was never served, so nobody has met it.
   */
  readonly revisionReleased?: boolean;
}

/**
 * Port: read one asset inside the caller's personal transaction (no lock). With `revision`, also whether
 * that exact revision may be named by a caller (`revisionReleased`).
 */
export type FindAssetForAction = (
  scope: PersonalScopeTx,
  assetId: string,
  revision?: number,
) => Promise<AssetForAction | undefined>;

export const FIND_ASSET_FOR_ACTION = Symbol('content.findAssetForAction');

/** An asset as opening it needs to know it: what it is, its current revision, whether it is admitted. */
export interface OpenableAsset {
  readonly assetId: string;
  readonly kind: AssetKind;
  /** The asset's current revision. */
  readonly revision: number;
  readonly admitted: boolean;
  /** `integrity.sha256` of the current revision's document; undefined when no stored revision exists. */
  readonly documentSha256: string | undefined;
}

/**
 * Port: the asset's current revision for opening it, read inside the caller's personal
 * transaction (no lock: assets are shared and withdrawal need not wait for personal commands).
 * `undefined` when the asset does not exist.
 */
export type FindOpenableAsset = (scope: PersonalScopeTx, assetId: string) => Promise<OpenableAsset | undefined>;

export const FIND_OPENABLE_ASSET = Symbol('content.findOpenableAsset');

/**
 * Port: the reading facts of one stored Scroll revision (block weights, owner of each nested block,
 * the reading estimate), read inside the caller's personal transaction. `undefined` when the
 * revision does not exist or is not a Scroll. Old derived versions are recovered from the immutable document; an unsupported stored document raises a typed operational failure.
 */
export type ReadScrollReadingFacts = (
  scope: PersonalScopeTx,
  assetId: string,
  revision: number,
) => Promise<ReadingFacts | undefined>;

export const READ_SCROLL_READING_FACTS = Symbol('content.readScrollReadingFacts');

/**
 * One call of a `scroll-document.v2`: the stop, what it asks and offers, which option is right and what the reveal
 * says. The server judges a locked pick from it, and a thread shows the question to everyone and the rest at the reveal.
 */
export interface ScrollCallFacts {
  readonly stopId: string;
  readonly kind: 'call_it' | 'final_call';
  readonly optionCount: number;
  /** The question, as the reader sees it. */
  readonly prompt: string;
  /** The options, as the reader sees them, in order; `optionCount` of them. */
  readonly options: readonly string[];
  /** Zero-based index of the right option. Never sent to another module's ranking or planning (D-063). */
  readonly answer: number;
  /** Why the answer is what it is: shown after the lock, to everyone. */
  readonly explain: string;
  /** The warm second look shown after a wrong pick. */
  readonly twist: string;
  /**
   * The option that is the common wrong guess and the label of the source that says so, only when the source was
   * reviewed by a person: an unreviewed label is never given (admission requires it, so this is the same rule the
   * reader applies). Authored with the recipe, never counted from what people picked (D-157).
   */
  readonly commonGuess: { readonly option: number; readonly source: string } | undefined;
}

/** What a Scroll revision awards when its Final call is locked: the stable key and the name the reader sees (D-188). */
export interface ScrollLandmarkFacts {
  readonly key: string;
  readonly name: string;
}

/** What play needs of one Scroll revision: its calls, and the landmark its Final call awards (none for most). */
export interface ScrollPlayFacts {
  readonly calls: readonly ScrollCallFacts[];
  readonly landmark: ScrollLandmarkFacts | undefined;
}

/**
 * Port: the calls and the landmark of one stored Scroll revision, read from its immutable document
 * inside the caller's personal transaction. `undefined` when the revision does not exist, is not a
 * `scroll-document.v2`, is held or rejected by the review gate (D-138), or belongs to an asset that is not admitted (withdrawn, D-418);
 * no calls when it has none.
 */
export type ReadScrollPlayFacts = (
  scope: PersonalScopeTx,
  assetId: string,
  revision: number,
) => Promise<ScrollPlayFacts | undefined>;

export const READ_SCROLL_PLAY_FACTS = Symbol('content.readScrollPlayFacts');

/** What "Ask from here" needs of one stop of a Scroll revision: where it is and what the Scroll itself suggests asking. */
export interface ScrollAskFacts {
  /** The Scroll's own title: public, shown to the writer as the subject. */
  readonly title: string;
  /** The words of the stop the question was asked from. */
  readonly stopText: string;
  /** The questions the Scroll invites, authored with it and checked with it (one to three). */
  readonly suggestions: readonly string[];
}

/**
 * Port: the ask facts of one stop of an exact Scroll revision, read from its immutable document inside the caller's
 * personal transaction. `undefined` when the revision does not exist, is not a `scroll-document.v2`, is held or
 * rejected by the review gate (D-138), belongs to an asset that is not admitted (withdrawn, D-418), or has no stop with that ID: an anchor that is not in the revision is no anchor.
 */
export type ReadScrollAskFacts = (
  scope: PersonalScopeTx,
  ref: ContentRef,
  stopId: string,
) => Promise<ScrollAskFacts | undefined>;

export const READ_SCROLL_ASK_FACTS = Symbol('content.readScrollAskFacts');

/** One passage a Quick answer may rest on: a read stop of the Scroll, under its own ID. */
export interface QuickAnswerPassage {
  readonly stopId: string;
  readonly text: string;
}

/** What a Quick answer (D-253) may rest on: the Scroll's title and the words the reader has reached, no more. */
export interface ScrollQuickAnswerFacts {
  readonly title: string;
  /** The words of the read stops up to and including the anchored one, in reading order; the last is the anchor. */
  readonly passages: readonly QuickAnswerPassage[];
  /** The anchored stop's plainer words (D-085): a reader may select inside them, so they count as the stop's own. */
  readonly anchorSimple: string;
}

/**
 * Port: the passages a Quick answer asked from one stop of an exact Scroll revision may rest on, read from its
 * immutable document inside the caller's personal transaction. Never a stop after the anchor and never a call, so the
 * answer cannot spoil what the person has not reached. `undefined` when the revision does not exist, is not a
 * `scroll-document.v2`, is held or rejected by the review gate (D-138), belongs to an asset that is not admitted (withdrawn, D-418), or the
 * anchor is not a read stop of it.
 */
export type ReadScrollQuickAnswerFacts = (
  scope: PersonalScopeTx,
  ref: ContentRef,
  stopId: string,
) => Promise<ScrollQuickAnswerFacts | undefined>;

export const READ_SCROLL_QUICK_ANSWER_FACTS = Symbol('content.readScrollQuickAnswerFacts');

/**
 * The topic catalogue (#674, D-419): systems, topics and facets as data in Postgres, released in numbered steps, so a topic is added
 * with no deploy. A use case asks the `Catalogue` port for one snapshot and reads everything of it from there, so a rule that looks
 * twice never sees two releases. A Geography run pins the release it was frozen against and reads that one for ever.
 */
export { CONCEPT_CATALOGUE_VERSION, FORMATION_DEFAULTS } from './domain/catalogue/types.js';
export type { FormationPolicy } from './domain/catalogue/types.js';
export type { CatalogueConcept, CatalogueFacet, CatalogueSnapshot, FacetMeaning } from './domain/catalogue/snapshot.js';
export { SHORTLIST_TOPICS, shortlistTopics } from './domain/catalogue/shortlist.js';
export type { Catalogue } from './application/catalogue.js';
export const CATALOGUE = Symbol('content.catalogue');
/** The catalogue the library plan seeds (release 1): the fixture tests read, and the source `content catalogue sync` imports. Never what a use case reads. */
export function planSnapshot(): CatalogueSnapshot {
  seeded ??= seedSnapshot(LIBRARY_SYSTEMS, canonicalSha256);
  return seeded;
}
let seeded: CatalogueSnapshot | undefined;
/**
 * A catalogue of invented concepts, for tests that need more (or other) topics than the library plan has: each concept is a
 * system (`parent: null`) or a topic under one, with the facet ids it lists, all servable unless `status` says a topic waits for supply
 * (`waiting`) or is retired (`retired`, with its facets). Labelled fixture: never product data.
 */
export function fixtureSnapshot(
  concepts: readonly { readonly id: string; readonly parent: string | null; readonly facets?: readonly string[] }[],
  releaseId = 1,
  status: { readonly waiting?: readonly string[]; readonly retired?: readonly string[] } = {},
  /** The formation thresholds a node sets, by node id (D-419): the others keep the defaults. */
  policies: Readonly<
    Record<
      string,
      {
        readonly systemUnits?: number;
        readonly planetUnits?: number;
        readonly planetFacets?: number;
        /** A system's galaxy override (D-492): 0 is never, 1 to 12 that number; absent leaves it to the rule. */
        readonly galaxyPlanets?: number;
      }
    >
  > = {},
  /** The question of a system or a topic, by node id (#976): a node not named has none. */
  questions: Readonly<Record<string, string>> = {},
): CatalogueSnapshot {
  const nodes: NodeRow[] = [];
  const revisions: RevisionRow[] = [];
  const add = (id: string, kind: NodeRow['kind'], parentId: string | null, visible: boolean, retired = false) => {
    nodes.push({
      nodeId: id,
      kind,
      parentId,
      seq: nodes.length + 1,
      introducedIn: releaseId,
      visibleIn: visible ? releaseId : null,
      retiredIn: retired ? releaseId : null,
      mergedInto: null,
    });
    const meaning = `Fixture meaning of ${id}, invented for a test.`;
    revisions.push({
      nodeId: id,
      revision: 1,
      introducedIn: releaseId,
      label: labelOfId(id),
      meaning,
      meaningSha256: canonicalSha256(meaning),
      question: kind === 'facet' ? null : (questions[id] ?? null),
      compatibleWith: [],
      systemUnits: policies[id]?.systemUnits ?? null,
      planetUnits: policies[id]?.planetUnits ?? null,
      planetFacets: policies[id]?.planetFacets ?? null,
      galaxyPlanets: kind === 'system' ? (policies[id]?.galaxyPlanets ?? null) : null,
      sceneFamily: kind === 'system' ? 'terraced.v1' : null,
      haze: kind === 'system' ? 'teal' : null,
    });
  };
  for (const concept of concepts) {
    const retired = status.retired?.includes(concept.id) ?? false;
    const visible = concept.parent !== null && !(status.waiting?.includes(concept.id) ?? false);
    add(concept.id, concept.parent === null ? 'system' : 'topic', concept.parent, visible, retired);
    for (const facet of concept.facets ?? []) add(facet, 'facet', concept.id, false, retired);
  }
  return makeSnapshot(
    { releaseId, digest: canonicalSha256(concepts), nodes, revisions, closeness: [] },
    canonicalSha256,
  );
}
/** A `Catalogue` that always answers one snapshot: for a test that needs no database. */
export const staticCatalogue = (snapshot: CatalogueSnapshot): Catalogue => ({
  current: () => Promise.resolve(snapshot),
  release: (releaseId) => Promise.resolve(releaseId === snapshot.releaseId ? snapshot : undefined),
});
export type { HazeFamilyName } from './domain/library/plan.js';
export {
  COVERAGE_POLICY,
  REEL_COVERAGE_POLICY,
  CoverageCommandSchema,
  CoverageMappingSchema,
  CoverageAuthoritySchema,
} from './domain/coverage.js';
export type { CoverageAuthority, CoverageCommand, CoverageMapping, CoverageRef } from './domain/coverage.js';
export type {
  AdmitCoverage,
  CoverageHead,
  CoverageRead,
  ReadAdmittedCoverageMapping,
  LockCurrentCoverageAuthorities,
} from './application/coverage-ports.js';
export const READ_ADMITTED_COVERAGE_MAPPING = Symbol('content.readAdmittedCoverageMapping');
export const LOCK_CURRENT_COVERAGE_AUTHORITIES = Symbol('content.lockCurrentCoverageAuthorities');

/**
 * Why a stored revision cannot be rendered for a client. `unsupported_picture_kind`: a document v3 has a picture of a kind
 * the client did not declare in `capabilities.pictureKinds` (without it, the first six), so an app that has not learned the
 * newer kinds is never sent one (#895).
 */
export type CannotRenderReason =
  'capabilities_invalid' | 'unsupported_document' | 'unsupported_picture_kind' | 'missing_baseline';

export type RenderScrollResult =
  | {
      readonly kind: 'rendition';
      /**
       * The document negotiated for the client: unsupported blocks replaced by fallbacks, never provenance.
       * A `scroll-document.v2` or `scroll-document.v3` is served whole, to a client that declared the schema.
       */
      readonly document: ScrollDocument | ScrollDocumentV2 | ScrollDocumentV3;
      /** Essential blocks the client will see only as fallback text. */
      readonly degradedEssential: readonly { readonly blockId: string; readonly originalType: string }[];
    }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'cannot_render'; readonly reason: CannotRenderReason };

/**
 * Port: the consumer document of one stored Scroll revision, negotiated for the client's declared
 * capabilities (D-012). Reads shared, immutable content outside any personal transaction. The
 * internal provenance is never read here.
 */
export type RenderScroll = (request: {
  readonly assetId: string;
  readonly revision: number;
  readonly capabilities: unknown;
}) => Promise<RenderScrollResult>;

export const RENDER_SCROLL = Symbol('content.renderScroll');

/** The picture styles a Scroll can be drawn in, as scroll-model names them (re-exported for modules that may not import it). */
export type { PictureStyleId };

/** A live code program as it is served (re-exported for modules that may not import the model). */
export type { LivePicture };

/**
 * The style a Scroll's pictures are drawn in: the style of its primary topic ({@link primaryTopicOf}), the same for every
 * Scroll of one topic. `undefined` for a Scroll with no topic. Pure.
 */
export function pictureStyleOfTopics(topics: readonly TopicAttribution[]): PictureStyleId | undefined {
  return pictureStyleOfTopic(primaryTopicOf(topics));
}

/**
 * Whether the admitted block kind (a v1 block type, or a v2 call) declares this value-free
 * interaction in the canonical Scroll registry.
 */
export function isReadingInteractionAllowed(blockType: string, interactionKind: string): boolean {
  const declared: Readonly<Record<string, readonly string[] | undefined>> = {
    ...INTERACTION_KINDS,
    ...INTERACTION_KINDS_V2,
  };
  return Object.hasOwn(declared, blockType) && declared[blockType]?.includes(interactionKind) === true;
}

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
} from './production/events.js';
/**
 * The scheduled topic growth step (#674, D-422): the queue only. What it does (seeding candidates, proposing a place, admitting a topic)
 * is composed in the worker from `nest-providers`.
 */
export { growTopicsQueue, GrowTopicsPayloadSchema, type GrowTopicsPayload } from './production/topic-growth-events.js';
export type {
  RunScrollProduction,
  ScrollProductionJobOutcome,
  ScrollProductionSettings,
  ProduceScroll,
} from './production/job.js';
/**
 * The support check of a library Scroll (D-415): one check job for a held revision, and the sweep that hands over every held revision
 * that has no result. IDs only; the worker consumes both and sends the check after the delivery that held a revision.
 */
export {
  checkLibrarySupportQueue,
  checkLibrarySupportJob,
  sweepLibrarySupportQueue,
  type CheckLibrarySupportJob,
} from './production/library-support-events.js';
export { checkerVersionOfRecipe } from './production/library-support-kinds.js';
/**
 * The release step of the release policy (#674, D-418): a sweep every ten minutes that releases a held library Scroll the policy allows. IDs
 * only; the worker consumes it, and it is off until the owner switches the policy on.
 */
export { sweepReleasePolicyQueue } from './production/release-policy-events.js';
/**
 * The operator's review of held library Scrolls on the app's screen (#780, D-138): the held revisions, one to read as a reader would
 * with the passages each part cites and what the checks said, and the same release and reject the CLI has. Bound by the API
 * composition root with its operator check; every call answers `not_found` to an account that is not an operator and for a
 * revision that is not held.
 */
export type {
  IsOperatorAccount,
  OperatorDecisionLog,
  OperatorRelease,
  OperatorReject,
  OperatorReview,
  OperatorReviewList,
  OperatorReviewShow,
  ReviewNotFound,
  ReviewTarget,
} from './application/operator-review.js';
export const OPERATOR_REVIEW = Symbol('content.operatorReview');
/**
 * The operator's read-only list of cutroom-v2 Reel orders and their attempts (#913, #906). Bound by the API composition root with its
 * operator check; every call answers `not_operator` to an account that is not an operator.
 */
export type { OperatorReelOrders } from './application/cutroom-v2/operator-orders.js';
export const OPERATOR_REEL_ORDERS = Symbol('content.operatorReelOrders');

/**
 * Whether a Reel can be made of one library Scroll, and the Reel the library already holds of it (Rooms' "Make it a Reel", #966).
 * `recipeKey` is the library recipe that wrote the Scroll, present only when a Reel can be ordered from it: the Scroll is admitted
 * and served, and its twin has the facts an order needs. `releasedReel` is the admitted, served Reel of the same explanation unit, if
 * the library has one: asking for it then costs nothing. A Scroll that no Reel can be made of has `recipeKey: null` and says why in
 * `reason`, a closed word that is for logs and tests and never shown to a person. Shared, immutable content read in the caller's
 * transaction: no person, no evidence, nothing recorded.
 */
export interface ReelForScroll {
  readonly recipeKey: string | null;
  readonly releasedReel: { readonly assetId: string; readonly revision: number } | null;
  readonly reason?: 'not_a_scroll' | 'not_served' | 'no_recipe' | 'twin_missing' | 'too_few_facts';
}
export type ReadReelForScroll = (scope: PersonalScopeTx, assetId: string, revision: number) => Promise<ReelForScroll>;
export const READ_REEL_FOR_SCROLL = Symbol('content.readReelForScroll');

/**
 * The order and the follow of a Reel from cutroom-v2 as one closed port (Rooms' Reel queue, #966): exactly the operator's `cutroom2 order`
 * and `follow` (one job at a time in the world, `engine_busy`, `already_published`, `too_few_facts`, `twin_missing`, `recipe_unknown`,
 * `engine_down`; the copy, the checks and the publication), sharing the operator's ledger, plus `followOpen` (looks at whatever attempt the
 * ledger holds in flight, whoever ordered it) and one rule of its own: a recipe whose last attempt ended today after the engine finished
 * is not ordered again until the next UTC day (`failed_today`), and `orderNextLibraryReel` (#1063, D-517), which orders the Reel of the oldest
 * library Scroll that has none under a daily cap, a spend cap and a number of takes. Bound only by the worker, and only where
 * cutroom-v2 is configured: its token never reaches the API. A worker without cutroom-v2 binds `null`.
 */
export type {
  LibraryReelLimits,
  LibraryReelOutcome,
  ReelFollowOutcome,
  ReelOpenFollow,
  ReelOrderOutcome,
  ReelOrders,
} from './application/cutroom-v2/reel-orders.js';
export const ORDER_REEL_FOR_RECIPE = Symbol('content.orderReelForRecipe');
export { libraryRecipes, planLibraryProduction, planRegeneration } from './domain/library/serving.js';
/**
 * The picture judge (#895, D-477): one strict reading of pictures and text by Claude Sonnet through the shared engine and ledger, under its own
 * role id and cap. A caller builds the harness over `withPictures` (reasoning) and asks `judgePictures`.
 */
export {
  judgePictures,
  PICTURE_JUDGE_ROLE_ID,
  type PictureJudgement,
  type PictureJudgeDependencies,
  type PictureJudgeRequest,
} from './production/picture-judge.js';
/**
 * The live code generator (#895, D-480): MiniMax writes a program for one picture of a served mechanism Scroll (best of three, repaired from the
 * checker's exact fault lines), the checker (an adapter, `nest-providers`) runs it in a network-blocked Chrome inside the shipped frame under hard
 * time limits, the strict Sonnet judge scores each clean attempt, and the operator stores the winner at or above the gate. The loop and its
 * ports are here; the operator command wires the real ones. See `docs/v2/operations/scroll-production.md` ("Live code pictures").
 */
export {
  boundedOptions,
  DEFAULT_BEST,
  DEFAULT_ROUNDS,
  makeLivePicture,
  MAX_BEST,
  MAX_ROUNDS,
  requestBounds,
  type JudgementSeen,
  type MakeObserver,
  type MakeResult,
  type RoundSeen,
} from './production/live-picture/make.js';
export { makeHarnessWriter, LIVE_PICTURE_WRITER_ROLE_ID } from './production/live-picture/writer.js';
export { makeHarnessJudge } from './production/live-picture/judge.js';
export { LIVE_PICTURE_LIBRARY } from './production/live-picture/library.js';
export { candidatePictureOf, LIVE_PICTURE_KINDS, sampleOfPicture } from './production/live-picture/sample.js';
export { LIVE_PICTURE_GATE } from './domain/live-picture/judge.js';
export { clip as clipFaultText, faultLine } from './domain/live-picture/faults.js';
export { NO_SPEND } from './production/live-picture/types.js';
export type { CheckProgram, JudgeProgram, Usage, WriteProgram } from './production/live-picture/types.js';
/** What a Sonnet rewrite of served Scrolls would cost, worked out before anything is sent (#895, D-477). */
export {
  estimateRegeneration,
  SONNET_PRICES,
  type EstimateLimits,
  type PriceTable,
  type RecipeFacts,
  type RegenerationEstimate,
} from './domain/regeneration-estimate.js';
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
} from './domain/library/serving.js';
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
export type { GapRecipe, ReleasedCoverage, ReleasedPlanet } from './domain/library/gap-facts.js';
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
export type { ProposeRecipesResult } from './production/propose-recipes.js';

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
  WRITER_ARMS,
  WRITER_ROLE_IDS,
} from './production/topics.js';
export type { ScrollTopic, WriterArm } from './production/topics.js';
/** Every recipe production can run: a code recipe or a stored one (`gen-…`, D-412). */
export type { ProductionRecipeKey } from './domain/library/serving.js';
/** The statuses a stored recipe moves through, for the operator's list. */
export { RECIPE_STATUSES, type RecipeStatus } from './domain/library/generated.js';
/**
 * The words of a quote compared with a text, for a model's claim that a text says something (D-250, D-251): a claim
 * is accepted only when the quote is in the text. Pure. `sharedStems` counts the key words two texts share and `contentStems`
 * lists a text's key words; a room's resident chooses the library passages an answer may rest on by them (D-301, #1009).
 */
export {
  MIN_SHARED_WORDS,
  contentStems,
  hasEnoughWords,
  isAbout,
  quoteIsIn,
  sharedStems,
} from './domain/ask-support.js';
/**
 * The figures of a text that no passage states the way the text writes them (D-208's reading of a figure, for prose): a figure
 * the passages do not hold, or hold with another word after it. A room's resident may state no figure the passages it cites
 * do not (D-302). Pure.
 */
export { unstatedFigures } from '@knowscroll/scroll-model/producer';
/**
 * The support check of an answer to a question (D-250), for the Quick answer's own use of it (D-253): the sentences of an answer, the
 * checker's role, its context and how its reply reads. Pure; the caller makes the model call, under its own role ID, run and caps.
 */
export {
  ASK_SUPPORT_BATCH_SENTENCES,
  UNSUPPORTED_HINTS,
  splitSentences,
  unsupportedOf,
  type SentenceUnderCheck,
  type SentenceVerdict,
  type UnsupportedVerdict,
} from './domain/ask-support.js';
export { askSupportContext, askSupportRole, verdictsOf, type SupportPassage } from './production/ask-support.js';
export type { ProduceScrollResult } from './production/types.js';
export { UNSEEN_FIRST_MAX_UNITS, validateUnseenFirst, type UnseenFirst } from './domain/unseen-first.js';
export {
  DISCOVERY_LANE_LIMITS,
  DISCOVERY_LANES,
  validateDiscoveryLanes,
  type DiscoveryLane,
  type DiscoveryLanes,
} from './domain/discovery-lanes.js';
export {
  validateTopics,
  primaryTopicOf,
  type EncounterRef,
  type EncounterSnapshot,
  type EncounterQuery,
  type TopicAttribution,
  type ContinuityLink,
  type ContinuityAdmission,
} from './domain/discovery.js';
import { primaryTopicOf } from './domain/discovery.js';
import type {
  EncounterRef,
  EncounterSnapshot,
  EncounterQuery,
  TopicAttribution,
  ContinuityLink,
  ContinuityAdmission,
} from './domain/discovery.js';
import type { UnseenFirst } from './domain/unseen-first.js';
import type { DiscoveryLanes } from './domain/discovery-lanes.js';
import type { AdmissionTx } from './application/ports.js';
import type { WriterArm } from './production/topics.js';
import type {
  CatalogueBrief,
  ChooseRecipeOptions,
  ScrollProductionReading,
  ScrollProductionState,
  ScrollRecipeChoice,
} from './domain/library/serving.js';
import type { GapRecipe, ReleasedCoverage } from './domain/library/gap-facts.js';
/**
 * The most topics one discovery read may filter by. A read with more is refused
 * (`DISCOVERY_QUERY_INVALID`), so a caller that gathers topics from open-ended history must keep
 * its most important topics first and slice to this bound.
 */
export const DISCOVERY_MAX_TOPICS = 16;
/** What a read can ask beyond the encounter query: the person's unseen explanations first (policy v2, D-408). */
export interface DiscoveryOptions {
  /**
   * The explanation units the person has met (bounded, see `UNSEEN_FIRST_MAX_UNITS`). Retrieval then orders every lane with
   * the explanations not in the list first and fills what is left with the rest, so a person near the end of the library is
   * not shown a slice that holds only what they have met while unseen explanations exist outside it. Nothing is left out:
   * the rest is the last resort's material.
   */
  readonly unseenFirst?: UnseenFirst;
  /** Explanation units always read first, whatever the condition says: the source's own, so its format twin is found. */
  readonly alwaysUnits?: readonly string[];
  /**
   * Policy v3 (D-420): read named lanes (source, planned, continue, adjacent, explore) with their own quotas instead of the
   * topic, text and general lanes, and label every candidate with the lane that read it. The unseen-first bands and the
   * rotation cursor apply to every lane.
   */
  readonly lanes?: DiscoveryLanes;
}
export type ReadDiscoveryCandidates = (
  scope: PersonalScopeTx,
  query: EncounterQuery & DiscoveryOptions,
) => Promise<readonly EncounterSnapshot[]>;
export type ReadExactEncounter = (
  scope: PersonalScopeTx,
  request: EncounterRef & { readonly capabilities: unknown },
) => Promise<EncounterSnapshot | undefined>;
/**
 * The exact read of an offer about to be made: the same single row as {@link ReadExactEncounter}, with the
 * cover a client draws before it opens a Scroll (`offer-cover.v1`). The cover is returned beside the snapshot
 * and never inside it, because snapshots are frozen into Composer decisions under a strict schema. A Reel, or
 * a Scroll whose stored document gives no valid cover, comes back with none.
 */
export type ReadOfferEncounter = (
  scope: PersonalScopeTx,
  request: EncounterRef & { readonly capabilities: unknown },
) => Promise<{ readonly encounter: EncounterSnapshot; readonly cover?: OfferCover } | undefined>;
export type ReadContinuations = (scope: PersonalScopeTx, source: EncounterRef) => Promise<readonly ContinuityLink[]>;
/**
 * The `next` link of each of these exact revisions that {@link ReadContinuations} would give, all of them in one read and in no order;
 * a revision without one is left out.
 */
export type ReadNextLinks = (
  scope: PersonalScopeTx,
  sources: readonly EncounterRef[],
) => Promise<readonly Pick<ContinuityLink, 'source' | 'target'>[]>;
export const READ_NEXT_LINKS = Symbol('content.readNextLinks');
export type ResolveContinuityLink = (
  scope: PersonalScopeTx,
  expected: {
    readonly linkId: string;
    readonly source: EncounterRef;
    readonly target: EncounterRef;
    readonly revision?: number;
  },
) => Promise<ContinuityLink | undefined>;
export type ReadEncounterTopics = (scope: PersonalScopeTx, ref: EncounterRef) => Promise<readonly TopicAttribution[]>;
/**
 * The topics of one admitted Scroll revision, read on the pool: the same rows as {@link ReadEncounterTopics} for a
 * lock-free read that holds no personal transaction (experience's `readExposureDocument`). Public catalogue data; an
 * empty list for a revision that is not admitted, under review or has none.
 */
export type ReadRevisionTopics = (ref: EncounterRef) => Promise<readonly TopicAttribution[]>;
/**
 * The live code programs stored for the pictures of one revision (`content.live_pictures`, #895, D-480), the `ready` ones, read on the
 * pool for a lock-free read (experience's `readExposureDocument`, which asks only for a client that declared the capability and only
 * in a world whose switch is on). Shared content: it says nothing of the reader. An empty list for a revision with none.
 */
export type ReadLivePictures = (ref: EncounterRef) => Promise<readonly LivePicture[]>;
export const READ_LIVE_PICTURES = Symbol('content.readLivePictures');
export type ReadSavedMetadata = (
  scope: PersonalScopeTx,
  refs: readonly EncounterRef[],
) => Promise<
  readonly {
    readonly ref: EncounterRef;
    readonly metadata?: EncounterSnapshot['metadata'];
    readonly availability: 'available' | 'corrected' | 'withdrawn';
    readonly currentAssetRevision?: number;
  }[]
>;
/** Saved membership owner supplies at most100 exact refs. Actual kind survives withdrawal;
 * this read conveys no content access, position or encounter authority. */
export type ReadSavedPageMetadata = (
  scope: PersonalScopeTx,
  refs: readonly EncounterRef[],
) => Promise<readonly (Awaited<ReturnType<ReadSavedMetadata>>[number] & { readonly kind: 'reel' | 'scroll' })[]>;
export const READ_SAVED_PAGE_METADATA = Symbol('content.readSavedPageMetadata');
/** Admission composition only. Caller supplies real authorized facts; no title inference. */
export type AdmitContinuity = (tx: AdmissionTx, admission: ContinuityAdmission) => Promise<void>;
export const READ_DISCOVERY_CANDIDATES = Symbol('content.readDiscoveryCandidates');
export const READ_EXACT_ENCOUNTER = Symbol('content.readExactEncounter');
export const READ_OFFER_ENCOUNTER = Symbol('content.readOfferEncounter');
export const READ_CONTINUATIONS = Symbol('content.readContinuations');
/**
 * How many units the admitted series revision holds (`content.series_units`), or `undefined` when it
 * holds none. The only source of a series total: it is counted, never declared or invented (D-059).
 */
export type ReadSeriesTotal = (
  scope: PersonalScopeTx,
  series: { readonly seriesId: string; readonly seriesRevision: number },
) => Promise<number | undefined>;
export const READ_SERIES_TOTAL = Symbol('content.readSeriesTotal');
export const RESOLVE_CONTINUITY_LINK = Symbol('content.resolveContinuityLink');
export const READ_ENCOUNTER_TOPICS = Symbol('content.readEncounterTopics');
export const READ_REVISION_TOPICS = Symbol('content.readRevisionTopics');
export const READ_SAVED_METADATA = Symbol('content.readSavedMetadata');

/** Historical attribution only: no document/provenance or permission to open withdrawn content. */
export type EncounterAttribution = Pick<
  EncounterSnapshot,
  'explanationUnitId' | 'topics' | 'facets' | 'catalogWatermark' | 'attributionVersion'
>;
export type ReadEncounterAttribution = (
  scope: PersonalScopeTx,
  ref: EncounterRef,
) => Promise<EncounterAttribution | undefined>;
export const READ_ENCOUNTER_ATTRIBUTION = Symbol('content.readEncounterAttribution');

/**
 * The play level of one exact revision, derived from its stored document (D-192). A Reel, a revision the
 * review gate holds and one that does not exist read as `plain`. Shared content only: it says nothing
 * of the reader, and it is read at a projection, not served to a client.
 */
export type ReadPlayLevel = (scope: PersonalScopeTx, ref: EncounterRef) => Promise<PlayLevel>;
export const READ_PLAY_LEVEL = Symbol('content.readPlayLevel');

/** Current-head authority for one-time Supply binding, separate from legacy historical reads.
 * Personal root first; locks all existing asset rows SHARE in UUID order and holds them to commit.
 * Missing/withdrawn/corrected/unsupported references have no encounter. Counters are Content-owned
 * and increase on actual status/current revision changes, including withdrawal/re-admission.
 */
export type LockCurrentEncounters = (
  scope: PersonalScopeTx,
  query: { readonly refs: readonly EncounterRef[]; readonly capabilities: unknown },
) => Promise<
  readonly {
    readonly ref: EncounterRef;
    readonly availabilityRevision: number;
    readonly changedAt: string;
    readonly encounter?: EncounterSnapshot;
  }[]
>;
export const LOCK_CURRENT_ENCOUNTERS = Symbol('content.lockCurrentEncounters');

/** Canonical factual facet retrieval only. No text/topic-tag/global discovery fallback.
 * At most100 validated rows plus a key-only lookahead; incomplete selection is explicit. */
export interface RegionEncounterCandidate {
  readonly encounter: EncounterSnapshot;
  readonly coverage: CoverageAuthority;
}
export interface RegionEncounterQuery {
  readonly topicId: string;
  readonly facetId: string;
  readonly truthStatus: 'factual';
  readonly capabilities: unknown;
  readonly expected?: EncounterRef;
  /**
   * Policy v2 (D-408): order the place's bindings with the explanations the person has not met first, so a place with more
   * than 100 bindings does not show only what they have met. Nothing is left out, and the place's own order follows. An
   * `expected` encounter is read whatever the list says.
   */
  readonly unseenFirst?: UnseenFirst;
}
export type ReadRegionEncounterCandidates = (
  scope: PersonalScopeTx,
  query: RegionEncounterQuery,
) => Promise<
  | { readonly kind: 'read'; readonly candidates: readonly RegionEncounterCandidate[]; readonly hasMore: boolean }
  | { readonly kind: 'unsupported' }
>;
/** Holds exact current asset + canonical mapping SHARE fences until personal commit. */
export type LockRegionEncounterCandidates = (
  scope: PersonalScopeTx,
  query: Omit<RegionEncounterQuery, 'expected' | 'unseenFirst'> & {
    readonly candidates: readonly {
      readonly ref: EncounterRef;
      readonly coverage: CoverageAuthority;
    }[];
  },
) => Promise<boolean>;
export const READ_REGION_ENCOUNTER_CANDIDATES = Symbol('content.readRegionEncounterCandidates');
export const LOCK_REGION_ENCOUNTER_CANDIDATES = Symbol('content.lockRegionEncounterCandidates');

/** One exact content revision, as a message card or share link names it. */
export interface ContentRef {
  readonly assetId: string;
  readonly assetRevision: number;
}

export { madeToOrderKey } from './domain/order-key.js';

/**
 * One admitted library Scroll's prose, for what a room's residents say (v3 R-5): the current revision of a Scroll that anyone may
 * be served (not held by the review gate, not made for a thread), with the text of its prose blocks. A block is a
 * paragraph of a v1 document, or one stop's paragraph and line blocks joined by a space for a v2 document, and its
 * `blockId` is the block's own ID (a v2 stop's ID). Shared public content: no person, no scope.
 */
export interface LibraryPassageSource {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly title: string;
  readonly summary: string;
  readonly blocks: readonly { readonly blockId: string; readonly text: string }[];
}

/**
 * The library Scrolls under a topic: a system covers every planet of it, a planet is its own. At most `limit` (1 to 100), by
 * asset ID. With `only` the read is for that one exact revision (found only while it is still a served library Scroll
 * under the topic), so a check of one Scroll never depends on how many others the topic has.
 */
export type ReadLibraryPassages = (
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string; readonly assetRevision: number },
) => Promise<readonly LibraryPassageSource[]>;
export const READ_LIBRARY_PASSAGES = Symbol('content.readLibraryPassages');

/** One library Reel a room may watch together (v3 R-10): the current revision of an admitted Reel, as it is stored. */
export interface LibraryReel {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly title: string;
  /** The Reel's length from its stored document, for the session's end. */
  readonly durationMs: number;
}

/**
 * The library Reels under a topic: the current revision of each admitted, non-fixture Reel that is not under review and whose
 * primary topic is the topic (a system covers every planet of it, a planet is its own), by title, at most `limit` (1 to 50). With
 * `only` the read is for that one Reel, found only while it is still a served library Reel under the topic, so a check of one
 * Reel never depends on how many others the topic has. Shared public content read inside the caller's transaction: no person, no
 * evidence, nothing recorded.
 */
export type ReadLibraryReels = (
  scope: PersonalScopeTx,
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string },
) => Promise<readonly LibraryReel[]>;
export const READ_LIBRARY_REELS = Symbol('content.readLibraryReels');

/**
 * One admitted library asset a room's resident may post about (v3 R-8, D-248): a Reel or a Scroll that is the current revision of
 * its asset, that anyone may be served (not held by the review gate, not made for a thread), with the title and summary its
 * authors wrote. Shared public content: no person, no scope. Nothing here says who watched or read it.
 */
export interface LibraryFindSource {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly kind: 'reel' | 'scroll';
  readonly title: string;
  readonly summary: string;
}

/**
 * The admitted library assets under a topic, newest first: a system covers every planet of it, a planet is its own. At most `limit`
 * (1 to 100). With `only` the read is for that one exact revision, found only while it is still a served asset under the topic, so the
 * check that a post's asset still stands never depends on how many others the topic has. With `format` it finds only Reels or only Scrolls; a Reel then also needs a Reel document of positive
 * length that is not a fixture, the rule the library's own Reel read keeps, so every Reel it names can be opened (#697).
 */
export type ReadLibraryFinds = (
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string; readonly assetRevision: number },
  format?: 'reel' | 'scroll',
) => Promise<readonly LibraryFindSource[]>;
export const READ_LIBRARY_FINDS = Symbol('content.readLibraryFinds');

export type { FacetScrollsRead, ReadFacetScroll } from './domain/library/facet-scrolls.js';
/**
 * The released Scrolls mapped to one facet of a topic, split by the explanation units a reader read (#977, D-491): the Scrolls of
 * those units, each with the asset a client opens and its title, in the order of `readUnits`, and whether any other released Scroll
 * of the facet exists. A Scroll is released when its asset is admitted and its current revision has active coverage binding the facet
 * (never one held for review or withdrawn), and a binding counts only while `catalogue` still accepts the meaning it pinned.
 *
 * It never names an unread Scroll and never counts one: `hasUnread` is the only trace of them. The caller says what was read; this
 * read knows nothing of any person. Shared public content read inside the caller's transaction: nothing is written or recorded.
 */
export type ReadReleasedFacetScrolls = (
  scope: PersonalScopeTx,
  query: {
    readonly catalogue: CatalogueSnapshot;
    readonly topicId: string;
    readonly facetId: string;
    readonly readUnits: readonly string[];
  },
) => Promise<FacetScrollsRead>;
export const READ_RELEASED_FACET_SCROLLS = Symbol('content.readReleasedFacetScrolls');

/**
 * Scrolls ordered from code (D-049). A module that holds shared work (a scenario branch) builds a
 * brief, a framing and the research pages itself and orders a Scroll. Content stores the order,
 * researches the pages, writes the Scroll through the same production job and admits it, and adds
 * only what an order means: the Scroll is never offered in Explore, never attributed to a topic or
 * given coverage, never shareable as a card, and only the audience the ordering module names may open
 * it. The production job's recipe key is `order-…` and follows the same take rules as a library recipe.
 */
export interface MadeToOrderScroll {
  /** The order's identity, chosen by the caller (a scenario node's ID); a repeated order is the same order. */
  readonly orderId: string;
  /** The Scroll's identity, allocated by the caller. */
  readonly assetId: string;
  readonly mode: 'what_if' | 'perspective' | 'question';
  /** What the writer is told: subject, premise and direction, or a person's question. Built by the caller from validated parts. */
  readonly brief: string;
  /** One to three public pages the caller chose by code; research fetches them like any recipe's. */
  readonly pages: readonly string[];
  readonly kicker: string;
  /** Hypothetical or perspective framing, copied into the Scroll by code and shown by the reader. */
  readonly framing: Framing;
}

/** Stores the order in the caller's transaction; returns the recipe key to enqueue. A repeated order changes nothing. */
export type RecordMadeToOrderScroll = (
  scope: PersonalScopeTx,
  order: MadeToOrderScroll,
) => Promise<{ readonly recipe: string }>;
export const RECORD_MADE_TO_ORDER_SCROLL = Symbol('content.recordMadeToOrderScroll');

/** An order's production standing, as a library recipe's, with the admitted Scroll once there is one. */
export interface MadeToOrderStanding extends ScrollProductionReading {
  /** The admitted Scroll: its exact revision and the title the writer gave it. */
  readonly published?: ContentRef & { readonly title: string };
}
/** Where an order's production stands. Reads shared tables on the pool; a key that is no order is `stopped`. */
export type ReadMadeToOrderProduction = (recipe: string) => Promise<MadeToOrderStanding>;
export const READ_MADE_TO_ORDER_PRODUCTION = Symbol('content.readMadeToOrderProduction');

/** The same read on the caller's own personal transaction, for a use case that already holds one (no second connection). */
export type ReadMadeToOrderProductionIn = (scope: PersonalScopeTx, recipe: string) => Promise<MadeToOrderStanding>;
export const READ_MADE_TO_ORDER_PRODUCTION_IN = Symbol('content.readMadeToOrderProductionIn');

/**
 * Sends the production job of one take of a recipe or order outside any transaction. The queue keeps
 * one job per recipe, version and take while one is queued or running, so asking twice reaches one job
 * (`already_queued`); once it finished or failed, asking again resumes the same business run.
 */
export type EnqueueScrollProduction = (
  recipe: string,
  take: number,
  priority?: number,
  /** The writer arm whose version the job names (D-477); MiniMax's unless named. */
  arm?: WriterArm,
) => Promise<'queued' | 'already_queued'>;
export const ENQUEUE_SCROLL_PRODUCTION = Symbol('content.enqueueScrollProduction');

/**
 * The public pages an exact revision rests on, chosen by code for a what-if of it: its own recorded
 * sources, else those of the Scroll that gives the same explanation, else the library recipe of that
 * explanation. At most three; empty when nothing is known. Never a page a person or a model named.
 */
export type ReadScrollSourcePages = (scope: PersonalScopeTx, root: ContentRef) => Promise<readonly string[]>;
export const READ_SCROLL_SOURCE_PAGES = Symbol('content.readScrollSourcePages');

/** One claim a Scroll cites: its ID in the provenance and the passage text of a public source, as stored. */
export interface ScrollEvidenceClaim {
  readonly claimId: string;
  readonly text: string;
}

/**
 * The claims an exact revision rests on, for a short answer a what-if may cite: those the revision's own provenance
 * records, else those of the admitted Scroll that gives the same explanation (a Reel's twin, a Scroll's other
 * revision). The same Scrolls, under the same review gate, as `ReadScrollSourcePages`. Stored research text only:
 * nothing is fetched. At most 24, in the order the provenance lists them; empty when nothing is known.
 */
export type ReadScrollEvidence = (scope: PersonalScopeTx, root: ContentRef) => Promise<readonly ScrollEvidenceClaim[]>;
export const READ_SCROLL_EVIDENCE = Symbol('content.readScrollEvidence');

/**
 * Port the ordering module implements: which of these Scrolls it ordered may this caller open? Content
 * asks only about assets that have an order, so everything else stays as public as it was. `on` is
 * where to read: a check made inside a personal write reads on that scope's own transaction and never
 * takes a second connection. Read without a lock; whatever changes later re-asks.
 */
export type ReadOrderAudience = (
  on: ReadOn,
  authority: PersonalAuthority,
  assetIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export const READ_ORDER_AUDIENCE = Symbol('content.readOrderAudience');
/** The same port for the Scrolls ordered by a person's question (ask orders): only the person who asked may open one. */
export const READ_ASK_ORDER_AUDIENCE = Symbol('content.readAskOrderAudience');

/**
 * Which of these assets may this caller open, read, act on or see in a list: every asset that is not
 * an order, and an ordered one only if the ordering module says so. Reads on `on` (see
 * `ReadOrderAudience`). The answer is a subset of `assetIds`.
 */
export type CheckAssetAudience = (
  on: ReadOn,
  authority: PersonalAuthority,
  assetIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export const CHECK_ASSET_AUDIENCE = Symbol('content.checkAssetAudience');

/** What a card or link shows of one exact revision: available, corrected (original ref kept) or unavailable. */
export type ShareableContent = z.infer<typeof ConversationContentProjectionSchema>;

/**
 * Port: public metadata of exact revisions (at most 100), read inside the caller's personal
 * transaction (a pair-locked shared scope carries one too). Gives each ref `available`,
 * `corrected` (original ref kept, current revision's metadata attached) or `unavailable`. It
 * decides nothing about who may see a card.
 */
export type ReadShareableContent = (
  scope: PersonalScopeTx,
  refs: readonly ContentRef[],
) => Promise<readonly ShareableContent[]>;
export const READ_SHAREABLE_CONTENT = Symbol('content.readShareableContent');

/** The same read for a visitor with no account: shared content only, outside any transaction. */
export type ReadPublicContent = (refs: readonly ContentRef[]) => Promise<readonly ShareableContent[]>;
export const READ_PUBLIC_CONTENT = Symbol('content.readPublicContent');

/** What a sender asks to anchor in an exact revision: untrusted input, checked by `ValidateSnippetAnchor`. */
export type SnippetAnchorInput =
  | { readonly kind: 'reel_range'; readonly startMs: number; readonly endMs: number }
  | {
      readonly kind: 'scroll_passage';
      readonly blockId: string;
      readonly start: number;
      readonly end: number;
      readonly quoteHash: string;
    }
  | {
      readonly kind: 'scroll_block';
      readonly blockId: string;
      readonly blockType: string;
      readonly blockVersion: number;
      /** Settings travel only when the sender included them; personal values also need `confirmPersonal`. */
      readonly settings?: { readonly snapshot: BlockStateSnapshot; readonly confirmPersonal: boolean };
    };

/** A snippet anchor after it was checked, with the text copied from the exact, immutable revision. */
export type StoredSnippetAnchor =
  | { readonly kind: 'reel_range'; readonly startMs: number; readonly endMs: number }
  | {
      readonly kind: 'scroll_passage';
      readonly blockId: string;
      readonly start: number;
      readonly end: number;
      readonly quote: string;
      readonly quoteHash: string;
    }
  | {
      readonly kind: 'scroll_block';
      readonly blockId: string;
      readonly blockType: string;
      readonly blockVersion: number;
      /** The block's own accessible label. */
      readonly label: string;
      readonly settings?: {
        readonly snapshot: BlockStateSnapshot;
        /** Built from the block's own parameter labels, never from sender text. */
        readonly description: string;
      };
    };

export type SnippetValidation =
  | { readonly status: 'valid'; readonly anchor: StoredSnippetAnchor }
  /** A rule failed: range outside the Reel, unknown block, quote that does not match, settings that do not fit. */
  | { readonly status: 'invalid' }
  /** The exact revision is not the current admitted one: withdrawn, missing, corrected or another kind. */
  | { readonly status: 'unavailable' };

/**
 * Port: checks a snippet anchor against the exact revision it names, inside the caller's personal
 * transaction. A Reel range must lie inside the Reel's duration and be at least one second
 * long (it may be as long as the Reel); a passage needs a stable block, a range on grapheme boundaries and the hash of the
 * quote; a block needs its id, type and version and, only when included, a snapshot that fits the
 * block's own parameter declarations (a value the sender entered themselves needs
 * `confirmPersonal`). Only the current revision of an admitted asset can be anchored. It decides
 * nothing about who may share and reads nothing personal.
 */
export type ValidateSnippetAnchor = (
  scope: PersonalScopeTx,
  target: ContentRef,
  anchor: SnippetAnchorInput,
) => Promise<SnippetValidation>;
export const VALIDATE_SNIPPET_ANCHOR = Symbol('content.validateSnippetAnchor');

export interface ContentLocation {
  readonly kind: 'reel' | 'scroll';
  readonly assetId: string;
  readonly assetRevision: number;
}

export type SnippetResolution =
  | { readonly status: 'unavailable' }
  | { readonly status: 'changed'; readonly current: ContentLocation }
  | {
      readonly status: 'ready';
      readonly content: ContentLocation;
      readonly anchor:
        | { readonly kind: 'reel_range'; readonly startMs: number; readonly endMs: number }
        | { readonly kind: 'scroll_passage'; readonly blockId: string; readonly start: number; readonly end: number }
        | { readonly kind: 'scroll_block'; readonly blockId: string; readonly snapshot?: BlockStateSnapshot };
      /** True when a correction moved the anchor through an explicit mapping. */
      readonly mapped: boolean;
      /** True when shared settings no longer fit the block and were dropped. */
      readonly settingsReset: boolean;
    };

/**
 * Port: where a stored snippet leads now. On the revision it was made against it holds as is. After
 * a correction a Scroll anchor is re-pointed only through the explicit anchor map of the two
 * revisions and says so (`mapped`); a Reel range has no time mapping, so a corrected Reel is always
 * `changed`. Never moves a reference silently, never plays or shows the old moment of changed
 * content. Withdrawn or missing content is `unavailable`.
 */
export type ResolveSnippetAnchor = (
  scope: PersonalScopeTx,
  target: ContentRef,
  anchor: StoredSnippetAnchor,
) => Promise<SnippetResolution>;
export const RESOLVE_SNIPPET_ANCHOR = Symbol('content.resolveSnippetAnchor');

/** One episode of a sequence: an exact revision, its format, and its part when the sequence is a declared series. */
export interface SequenceUnit extends ContentRef {
  readonly kind: 'reel' | 'scroll';
  readonly part?: number;
}

/** The sequence an exact revision belongs to: itself alone, or the declared series that contains it, by part. */
export type ContentSequence =
  | { readonly kind: 'single'; readonly unit: SequenceUnit }
  | {
      readonly kind: 'series';
      readonly seriesId: string;
      readonly seriesRevision: number;
      readonly units: readonly (SequenceUnit & { readonly part: number })[];
    };

/**
 * Port: the declared series (latest series revision) that contains this exact revision, if any;
 * otherwise the revision alone. Shared metadata only; a withdrawn unit still has its place and format.
 * `undefined` when the revision does not exist at all.
 */
export type ReadContentSequence = (scope: PersonalScopeTx, root: ContentRef) => Promise<ContentSequence | undefined>;
export const READ_CONTENT_SEQUENCE = Symbol('content.readContentSequence');

/** Port: `ReadContentSequence` for many roots at once: each root's answer, in the order asked. */
export type ReadContentSequences = (
  scope: PersonalScopeTx,
  roots: readonly ContentRef[],
) => Promise<readonly (ContentSequence | undefined)[]>;
export const READ_CONTENT_SEQUENCES = Symbol('content.readContentSequences');

/** Minimized current immutable facts, bounded by canonical document validation. No rendering grant. */
export type KeepPositionTarget =
  | { readonly kind: 'reel'; readonly durationMs: number }
  | { readonly kind: 'scroll'; readonly topLevelBlockIds: readonly string[] };
/** Precondition: open own PersonalScopeTx, actual same-transaction FENCE_OWN_ACCOUNT, then exact
 * Saved membership check, before this Content SHARE lock. owner must be that fresh gate result.
 * Plain AccountAccess does NOT certify a held lock and cannot be cached/reused as authority.
 * Matching actor/account/universe/epoch is checked here; the caller owns the account-gate and
 * membership protocol. Missing/withdrawn/corrected/unsupported/malformed all return undefined.
 * Current eligibility is freshly read after SHARE waits and remains fenced until commit.
 * Ref uses the existing strict KeepAssetRef schema, not a guessed SQL UUID/revision cast.
 */
export type LockKeepPositionTarget = (
  scope: PersonalScopeTx,
  owner: AccountAccess,
  ref: unknown,
) => Promise<KeepPositionTarget | undefined>;
export const LOCK_KEEP_POSITION_TARGET = Symbol('content.lockKeepPositionTarget');
