import { RECIPES, type RecipeKey } from '../domain/library/index.js';
import { ASK_SUPPORT_MAX_BATCHES } from '../domain/ask-support.js';
import {
  GENERATED_SCROLL_V3_MARKER,
  isGeneratedRecipeKey,
  type GeneratedRecipeKey,
} from '../domain/library/generated.js';
import type { ScrollV3Plan } from '../domain/library/plan.js';

/** The current production recipe. A topic has one job per version; a new recipe is a new version. */
export const SCROLL_PRODUCTION_VERSION = 'scroll-production.v14';
/**
 * The production version of the v2 writer's jobs, paired with `WRITER_V2_PROMPT_VERSION` (`scroll-writer.v22`). The v2 writer is deleted
 * (#815) and no job is made at this version, but stage and main hold the jobs and the revisions it wrote: the publication lineage
 * (`lineagePairsOf`) names the pair for a stored v2 revision and `PRODUCTION_VERSIONS` lists it, so those job rows stay readable.
 */
export const SCROLL_PRODUCTION_V2_VERSION = 'scroll-production.v22';
/**
 * The production recipe of a recipe the plan marks `scrollV3`: the same job with the document v3 writer. Like the v2 version it
 * is a version of its own, so a recipe already served as a v2 Scroll is a new job here and its Scroll becomes a new revision of
 * the same asset. It must change whenever the v3 writer's instructions (`WRITER_V3_PROMPT_VERSION`) or the job's steps change,
 * which gives every recipe fresh takes; `versions.test.ts` pins the pair. v2 (D-438): the compile leaves out a link it cannot place
 * (`WRITER_V3_PROMPT_VERSION` `scroll-writer-v3.v2`), so a recipe whose Scroll is not yet a document v3 gets three new takes.
 * v3 (D-441): a copy finding names the part and quotes the words, and the instructions say a chart always has its marks
 * (`scroll-writer-v3.v3`): three new takes again for a recipe whose Scroll is not yet a document v3. v4 (D-444): a figure finding says where
 * the figure is, a copy note lists more runs, and a picture's short texts are the writer's own words (`scroll-writer-v3.v4`): three new takes again.
 * v5 (D-445): the writer's roles get a second repair when copies are the only findings left, and a repair is told to change only the
 * parts its notes name (`scroll-writer-v3.v5`): three new takes again.
 * v6 (D-450): the writer is unchanged (`scroll-writer-v3.v5`); the plans of `black-hole-horizon` and `black-hole-formation` changed after
 * all their takes at v5 failed on the plan, which by D-197 is a new production version: three new takes again.
 * v7 (D-452): the writer is unchanged again; `industrial-towns` gained a 19th-century page after its three takes at v6 failed on a plan
 * with too few period passages: three new takes again.
 * v8 (D-484): the writer's instructions gain a support rule (`scroll-writer-v3.v6`) and the writer stage checks every sentence of a draft against
 * the passages it cites before the take is held, sends the unsupported ones back once and rejects a take that still has one
 * (`support-repair.ts`): three new takes again, for both writer arms.
 * v9 (D-484, amended): the SUPPORT rule asks for what a cited passage means in the writer's own words and says that nine or more words in a row
 * that match a passage are refused (`scroll-writer-v3.v7`), and the support repair's request says the same (`scroll-writer-v3s.v3`), after the Sonnet arm
 * copied the research under `.v8.sonnet`: three new takes again, for both writer arms.
 */
export const SCROLL_PRODUCTION_V3_VERSION = 'scroll-production-v3.v9';
/**
 * The Sonnet writer's arm of the document v3 production version (#895, D-477): the same job, the same plan and the same writer instructions
 * (`WRITER_V3_PROMPT_VERSION`), with Claude Sonnet writing. It is a version of its own, derived from the current one, so a recipe has three
 * takes per arm (D-197), a take of one writer never spends a take of the other, and the writer is part of the job's identity: no column and
 * no migration. It moves with {@link SCROLL_PRODUCTION_V3_VERSION}. Only a recipe the plan marks `scrollV3` has an arm. The suffix is `.sonnet`
 * and not `.anthropic` because the harness bounds a run's policy version at 32 characters (`scroll-production-v3.v7.anthropic` is 33).
 */
export const SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION = `${SCROLL_PRODUCTION_V3_VERSION}.sonnet`;
/**
 * The version of the jobs that make a `scroll-document.v4`: a story, told and staged in steps (D-526). It must change when a step's version does
 * in a way that is worth new takes. A recipe has three takes at it beside those of the other arms.
 */
export const SCROLL_PRODUCTION_V4_VERSION = 'scroll-production-v4.v1';
/** The most questions one story may ask. A good one asks about 30, one with many repairs and drawings of its own about 80. */
export const STORY_REQUEST_BOUND = 120;
/**
 * Who makes a Scroll: the job's identity names it (D-477). Every job is a `story` now (D-526). The other two are the writers of the document v3.
 * Nothing in the product orders one any more; their code and their tests go together.
 */
export const WRITER_ARMS = ['story', 'minimax', 'anthropic'] as const;
export type WriterArm = (typeof WRITER_ARMS)[number];
/** The role id the writer's requests are counted under, for its own daily cap and failure brake (D-477 amends D-197's "same role"). */
export const WRITER_ROLE_IDS: Readonly<Record<Exclude<WriterArm, 'story'>, string>> = {
  minimax: 'content.scroll-writer',
  anthropic: 'content.scroll-writer.anthropic',
};
/**
 * The document v3 production version before D-438. No new job is made at it; its revisions stay stored, released and served, and the
 * publication lineage keeps accepting the pair it wrote (`lineagePairsOf`, `publication-topic.ts`).
 */
export const SCROLL_PRODUCTION_V3_FIRST_VERSION = 'scroll-production-v3.v1';
/** The document v3 production version of D-438, before D-441: kept like {@link SCROLL_PRODUCTION_V3_FIRST_VERSION}. */
export const SCROLL_PRODUCTION_V3_SECOND_VERSION = 'scroll-production-v3.v2';
/** The document v3 production version of D-441, before D-444: kept like {@link SCROLL_PRODUCTION_V3_FIRST_VERSION}. */
export const SCROLL_PRODUCTION_V3_THIRD_VERSION = 'scroll-production-v3.v3';
/** The document v3 production version of D-444, before D-445: kept like {@link SCROLL_PRODUCTION_V3_FIRST_VERSION}. */
export const SCROLL_PRODUCTION_V3_FOURTH_VERSION = 'scroll-production-v3.v4';
/**
 * The document v3 production version of D-445, before D-450: kept like {@link SCROLL_PRODUCTION_V3_FIRST_VERSION}. It ran the same
 * writer as the current version (`scroll-writer-v3.v5`), so its pair and the current one share a prompt version.
 */
export const SCROLL_PRODUCTION_V3_FIFTH_VERSION = 'scroll-production-v3.v5';
/** The document v3 production version of D-450, before D-452: kept like {@link SCROLL_PRODUCTION_V3_FIFTH_VERSION}, with the same writer. */
export const SCROLL_PRODUCTION_V3_SIXTH_VERSION = 'scroll-production-v3.v6';
/**
 * The document v3 production version of D-452, before D-484: kept like {@link SCROLL_PRODUCTION_V3_FIFTH_VERSION}, with the same writer
 * (`scroll-writer-v3.v5`). Its revisions, and those of its Sonnet arm ({@link SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION}), are stored and held.
 */
export const SCROLL_PRODUCTION_V3_SEVENTH_VERSION = 'scroll-production-v3.v7';
/** The Sonnet arm of {@link SCROLL_PRODUCTION_V3_SEVENTH_VERSION} (D-477): kept for the revisions it wrote, which name the `.v5` writer. */
export const SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION = `${SCROLL_PRODUCTION_V3_SEVENTH_VERSION}.sonnet`;
/**
 * The document v3 production version of D-484, before its amendment: kept like {@link SCROLL_PRODUCTION_V3_FIFTH_VERSION}, with the writer of its time
 * (`scroll-writer-v3.v6`, the SUPPORT rule that read as "copy what the passage says"). Its revisions, and those of its Sonnet arm
 * ({@link SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION}), are stored and held.
 */
export const SCROLL_PRODUCTION_V3_EIGHTH_VERSION = 'scroll-production-v3.v8';
/** The Sonnet arm of {@link SCROLL_PRODUCTION_V3_EIGHTH_VERSION} (D-477): kept for the revisions it wrote, which name the `.v6` writer. */
export const SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION = `${SCROLL_PRODUCTION_V3_EIGHTH_VERSION}.sonnet`;
/** One writer call and at most one repair, per take. */
export const REQUEST_BOUND_PER_TOPIC = 2;
/**
 * The bound a library take is claimed for: six paid requests. It was a v2 take's (the writer once and at most one repair, and the
 * answer check once for each of the two drafts, each with at most one repair of an unusable reply, D-198). The v2 writer and that check
 * are deleted (#815); a document v3 take is held to the same bound (`REQUEST_BOUND_V3_PER_TOPIC`), which the queue's claim and
 * the library operator still use.
 */
export const REQUEST_BOUND_V2_PER_TOPIC = 6;
/**
 * The most paid requests the document v3 writer sends for one writer run: the writer once, the harness's first repair and the second repair
 * its roles opt into when copies are all that is left (D-445). The writer's roles name `secondRepairOnlyFor`, and `writer-stage.ts`
 * refuses a take whose run was charged more. A take has two such runs at most since D-484: the first draft's, and the support repair's
 * ({@link REQUEST_BOUND_V3_SUPPORT_REPAIR}).
 */
export const REQUEST_BOUND_V3_WRITER = 3;
/**
 * The most paid requests the support repair's writer run sends (D-484): the repair itself and the harness's one repair of an answer the
 * compile refused. Its role has no second repair for copies, so the run is bound by two, and `writer-stage.ts` refuses a run charged more.
 */
export const REQUEST_BOUND_V3_SUPPORT_REPAIR = 2;
/**
 * The most paid requests the support check of a draft sends (D-484): at most {@link SUPPORT_CHECK_MAX_BATCHES} batches of
 * {@link SUPPORT_CHECK_BATCH_SENTENCES} sentences for the first draft and at most {@link SUPPORT_RECHECK_MAX_BATCHES} for the sentences of the
 * repaired draft that were not already supported, and, for each of the two checks, the harness's one repair of an unusable reply.
 */
export const SUPPORT_CHECK_BATCH_SENTENCES = 25;
export const SUPPORT_CHECK_MAX_BATCHES = 6;
export const SUPPORT_RECHECK_MAX_BATCHES = 3;
export const REQUEST_BOUND_V3_SUPPORT_CHECKS = SUPPORT_CHECK_MAX_BATCHES + 1 + (SUPPORT_RECHECK_MAX_BATCHES + 1);
/**
 * The most paid requests a document v3 library recipe's take may send: the writer run ({@link REQUEST_BOUND_V3_WRITER}), the support
 * repair's run ({@link REQUEST_BOUND_V3_SUPPORT_REPAIR}) and the two support checks ({@link REQUEST_BOUND_V3_SUPPORT_CHECKS}): 3 + 2 + 11 = 16
 * (D-484; it was the six of a v2 take until then, and the v3 answer check sends none). A take rarely sends more than 7: the writer, one
 * check of four or five batches and, when a sentence is flagged, the repair and a check of its few changed sentences. The bound sizes the
 * queue's claim (`PRODUCE_SCROLL_CLAIM_SECONDS`), and `versions.test.ts` holds the sum.
 */
export const REQUEST_BOUND_V3_PER_TOPIC =
  REQUEST_BOUND_V3_WRITER + REQUEST_BOUND_V3_SUPPORT_REPAIR + REQUEST_BOUND_V3_SUPPORT_CHECKS;
/**
 * The answer to a person's question sends at most fourteen paid requests a take: the writer's first draft and the validator's
 * repair of it (2), the revision a support check earns (1) and its repair, for a length out of range, an opening paragraph taken out whole or a copied run the trim could not place (1), and the support check for
 * each of the two drafts. A draft is checked in at most `ASK_SUPPORT_MAX_BATCHES` batches of sentences, one request each, and
 * the harness repairs one unusable reply in the whole check, so a draft costs its batches plus one (D-250, D-267, D-297, D-353).
 */
export const REQUEST_BOUND_ASK_ORDER = 2 + 1 + 1 + 2 * (ASK_SUPPORT_MAX_BATCHES + 1);
export { MAX_TAKES_PER_RECIPE, MAX_TAKE_NUMBER } from '../domain/library/serving.js';
/**
 * The explanation recipes the generator runs, by operator key. The plan itself (systems, planets,
 * facets, briefs and research pages) is code-owned data in `domain/library/`, one file per system.
 */
export const TOPICS = RECIPES;
export type ScrollTopic = RecipeKey;
/** Explicit explanation identity; only the original three share their approved Reel identity. */
export function explanationUnitFor(topic: ScrollTopic): string {
  return TOPICS[topic].explanationUnitId;
}
/** Parse a bounded, code-defined topic identifier. */
export function parseScrollTopic(raw: string | undefined): ScrollTopic | undefined {
  return raw !== undefined && Object.hasOwn(TOPICS, raw) ? (raw as ScrollTopic) : undefined;
}

/**
 * The key of a recipe a job may run: a code recipe, or a stored one by its `gen-` shape (D-412). The shape says only that
 * the key may be a stored recipe: whether the row exists is `subjectOf`'s question, asked of the database.
 */
export function parseProductionRecipe(raw: string | undefined): ScrollTopic | GeneratedRecipeKey | undefined {
  if (raw === undefined) return undefined;
  return parseScrollTopic(raw) ?? (isGeneratedRecipeKey(raw) ? raw : undefined);
}

/**
 * What the plan decides for a document v3 recipe, or `undefined` for a recipe that is not one. A stored (`gen-`) recipe is a document v3
 * recipe, always (#781, owner decision 4 on #771: dev holds no stored recipe, and stage and main do not run this code, so nothing older
 * is left). Everything that holds only a key (`productionVersionOf`, `requestBoundOf`, the job queue, the standing) decides from this
 * function, so it stays key-only and returns {@link GENERATED_SCROLL_V3_MARKER} for a stored key: a plan that says "document v3, no
 * misconception" and nothing else. The recipe's real shape and sections are in its row and reach the writer through `bookRecipeOf`, the
 * subject's `scrollV3`; a row whose plan is not a v3 one is refused as a plan problem ({@link storedPlanRefusalOf}).
 */
export function scrollV3PlanOf(key: string): ScrollV3Plan | undefined {
  if (isGeneratedRecipeKey(key)) return GENERATED_SCROLL_V3_MARKER;
  const topic = parseScrollTopic(key);
  return topic === undefined ? undefined : TOPICS[topic].scrollV3;
}

/**
 * Why a stored recipe cannot be produced as the document v3 its key says it is, or `undefined`. The production version, the request bound
 * and the takes of a `gen-` key are the document v3 ones, so a row that holds anything else (a v2 plan, which the database no longer
 * writes but an older row could hold) must not be written by the v3 version silently: it is refused before any job is reserved and
 * any request is sent. A code recipe and an order are never refused here.
 */
export function storedPlanRefusalOf(
  key: string,
  subject: { readonly scrollV3?: unknown },
): 'stored_recipe_plan_not_v3' | undefined {
  return isGeneratedRecipeKey(key) && subject.scrollV3 === undefined ? 'stored_recipe_plan_not_v3' : undefined;
}

/**
 * Why a code recipe cannot be produced because its plan holds no document v3 plan, or `undefined`. The document v3 writer is the only writer
 * (the v1 writer is deleted, #818), so a recipe without a v3 plan has no writer: it is refused before any job is reserved and any request is
 * sent, instead of failing inside the job. Every recipe the plan holds is a document v3 recipe, so this never refuses one today.
 */
export function codeRecipeWriterRefusalOf(
  key: string,
  subject: { readonly scrollV3?: unknown },
): 'recipe_plan_not_v3' | undefined {
  return parseScrollTopic(key) !== undefined && subject.scrollV3 === undefined ? 'recipe_plan_not_v3' : undefined;
}

/**
 * Why the plan does not let a recipe be produced at all, or `undefined`. A recipe whose
 * misconception source label no person has reviewed is a plan problem: the library admits only
 * reviewed labels, so no request is spent on it until the plan says `reviewed` (D-129).
 */
export function planRefusalOf(key: string): 'misconception_source_unreviewed' | undefined {
  const misconception = scrollV3PlanOf(key)?.misconception;
  return misconception?.kind === 'myth' && !misconception.source.reviewed
    ? 'misconception_source_unreviewed'
    : undefined;
}

/** Whether a job key names a recipe, of the code or a stored one, and not a Scroll ordered from code. */
export const isRecipeKey = (key: string): boolean => parseProductionRecipe(key) !== undefined;

/**
 * The production version of a job key: the story's for every recipe, and v14 for a Scroll ordered from code, which has no writer now (D-443).
 * Every place that names a job by recipe and version asks here.
 */
export function productionVersionOf(key: string, arm: WriterArm = 'story'): string {
  if (!isRecipeKey(key) || (arm !== 'story' && scrollV3PlanOf(key) === undefined)) return SCROLL_PRODUCTION_VERSION;
  return ARM_VERSIONS[arm];
}

const ARM_VERSIONS: Readonly<Record<WriterArm, string>> = {
  minimax: SCROLL_PRODUCTION_V3_VERSION,
  anthropic: SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  story: SCROLL_PRODUCTION_V4_VERSION,
};

/** The writer arm a job's production version names: MiniMax for every version that is not another arm's. */
export function writerArmOfVersion(version: string): WriterArm {
  return WRITER_ARMS.find((arm) => ARM_VERSIONS[arm] === version) ?? 'minimax';
}

/**
 * The most paid model requests one take of this recipe, or order, may send. An order's key does not say what it
 * answers, so a caller that has read the order passes its mode: the answer to a question is checked (D-250).
 */
export function requestBoundOf(key: string, arm: WriterArm = 'story', mode?: string): number {
  if (isRecipeKey(key) && arm === 'story') return STORY_REQUEST_BOUND;
  if (scrollV3PlanOf(key) !== undefined) return REQUEST_BOUND_V3_PER_TOPIC;
  return mode === 'question' ? REQUEST_BOUND_ASK_ORDER : REQUEST_BOUND_PER_TOPIC;
}

/** Every production version a job row may carry. */
export const PRODUCTION_VERSIONS: readonly string[] = [
  SCROLL_PRODUCTION_VERSION,
  SCROLL_PRODUCTION_V2_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
  SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V4_VERSION,
];
