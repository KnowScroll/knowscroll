import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Scroll } from './content.js';
import { AssetIdSchema } from './ids.js';
import { OfferCoverSchema } from './navigation.js';

/**
 * The operator's review screen (#780, D-044, D-138): a library Scroll that a model wrote waits **held** until the release
 * policy or a person releases it. These routes let an operator read a held revision as a reader would, with the passages
 * each part cites and what the checks said, and release or reject it. Like every operator route, each answers `NOT_FOUND`
 * (404) unless the signed-in account is an operator of this world, and also for a revision that is not held, so nobody
 * learns which revisions exist. Reading is shared content, never personal data; the decision is recorded by the review gate.
 *
 * The inputs are plain strings on purpose: a malformed value must reach the operator check first, so an account that
 * is not an operator gets the same 404 whatever it sends. The handler parses them afterwards and answers
 * `INVALID_REQUEST` (400) to an operator.
 */

const Time = z.iso.datetime();

/** One held revision, as the list shows it. Titles, counts and words about the checks; never body text. */
export const ReviewListItemSchema = z.strictObject({
  assetId: AssetIdSchema,
  revision: z.number().int().min(1),
  title: z.string().min(1).max(200),
  heldAt: Time,
  /** The recipe the Scroll was written for, when the plan or the stored recipes name its asset. */
  recipe: z.string().min(1).max(80).nullable(),
  /** The primary topic it is attributed to, when it has one. */
  topic: z.string().min(1).max(120).nullable(),
  /** Whether the recipe's planet and angle are mapped to this revision (it cannot be released without it). */
  coverage: z.enum(['mapped', 'unmapped']),
  readingMinutes: z.number().min(0).max(240),
});
export type ReviewListItem = z.infer<typeof ReviewListItemSchema>;

export const ReviewListSchema = z.strictObject({ revisions: z.array(ReviewListItemSchema).max(500) });
export type ReviewList = z.infer<typeof ReviewListSchema>;

/** A passage a part cites, word for word, and the title of the page it comes from. Never the page's address. */
export const ReviewPassageSchema = z.strictObject({
  quote: z.string().min(1).max(1_200),
  source: z.string().min(1).max(300),
});

/** The passages one part cites. `partId` is the id of a paragraph. */
export const ReviewCitedPartSchema = z.strictObject({
  partId: z.string().min(1).max(64),
  passages: z.array(ReviewPassageSchema).min(1).max(8),
});

/** What the making said about one of its own pictures: a help for the one who reads, which decides nothing. */
export const ReviewPictureVerdictSchema = z.strictObject({
  partId: z.string().min(1).max(64),
  verdict: z.string().min(1).max(40),
  why: z.string().max(2_000),
  /** What the check would have changed. */
  advice: z.string().max(2_000),
});
export const ReviewPictureCheckSchema = z.strictObject({
  checker: z.string().min(1).max(64),
  verdicts: z.array(ReviewPictureVerdictSchema).max(24),
});

/**
 * One held revision to read: the document exactly as stored (the client parses it with its own parser), the cover a reader
 * would see in Explore, the passages each part cites, and what the making said about its own pictures.
 */
export const ReviewShowSchema = z.strictObject({
  assetId: AssetIdSchema,
  revision: z.number().int().min(1),
  heldAt: Time,
  recipe: z.string().min(1).max(80).nullable(),
  topic: z.string().min(1).max(120).nullable(),
  coverage: z.enum(['mapped', 'unmapped']),
  document: Scroll,
  /** The cover of this document, as Explore is sent it; `null` when the stored shape makes none. */
  cover: OfferCoverSchema.nullable(),
  parts: z.array(ReviewCitedPartSchema).max(64),
  /** Absent for a Scroll whose making did not look at its pictures. */
  pictureCheck: ReviewPictureCheckSchema.optional(),
});
export type ReviewShow = z.infer<typeof ReviewShowSchema>;

/** Why a release was refused, in the review gate's own words. */
export const ReviewReleaseRefusalSchema = z.enum([
  'asset_withdrawn',
  'not_newer_than_served',
  'coverage_missing',
  'revision_rejected',
]);

/** The release's result. A refusal is an answer, not an error: the screen says why in words. */
export const ReviewReleaseResultSchema = z.strictObject({
  outcome: z.enum(['released', 'already_released', 'refused']),
  reason: ReviewReleaseRefusalSchema.nullable(),
  /** The revision that was served before, when a release replaced one. */
  replacedRevision: z.number().int().min(1).nullable(),
});
export type ReviewReleaseResult = z.infer<typeof ReviewReleaseResultSchema>;

/** The reject's result. A revision that was served meanwhile cannot be rejected. */
export const ReviewRejectResultSchema = z.strictObject({
  outcome: z.enum(['rejected', 'already_rejected', 'refused']),
  reason: z.literal('revision_released').nullable(),
});
export type ReviewRejectResult = z.infer<typeof ReviewRejectResultSchema>;

const ReviewTarget = { assetId: z.string(), revision: z.string() } as const;

/** The held revisions, oldest first. `NOT_FOUND` (404) for anyone who is not an operator. */
export const reviewListContract = oc
  .route({ method: 'GET', path: '/v1/operator/review', successStatus: 200, tags: ['operator'] })
  .output(ReviewListSchema);

/**
 * One held revision to read. `NOT_FOUND` (404) for anyone who is not an operator and for a revision that is not held;
 * `INVALID_REQUEST` (400) for an operator whose asset or revision is malformed.
 */
export const reviewShowContract = oc
  .route({ method: 'GET', path: '/v1/operator/review/{assetId}/{revision}', successStatus: 200, tags: ['operator'] })
  .input(z.strictObject(ReviewTarget))
  .output(ReviewShowSchema);

/**
 * Releases exactly this held revision, as `content release` does: it is served from now on. Idempotent. `NOT_FOUND` for
 * anyone who is not an operator and for a revision that is not held.
 */
export const reviewReleaseContract = oc
  .route({
    method: 'POST',
    path: '/v1/operator/review/{assetId}/{revision}/release',
    successStatus: 200,
    tags: ['operator'],
  })
  .input(z.strictObject(ReviewTarget))
  .output(ReviewReleaseResultSchema);

/**
 * Rejects exactly this held revision with a reason of 1 to 500 characters, as `content reject` does: it is never served
 * and the recipe's next take is freed. Idempotent; the first reason is kept. `NOT_FOUND` for anyone who is not an operator
 * and for a revision that is not held; `INVALID_REQUEST` for an operator whose reason is empty or too long.
 */
export const reviewRejectContract = oc
  .route({
    method: 'POST',
    path: '/v1/operator/review/{assetId}/{revision}/reject',
    successStatus: 200,
    tags: ['operator'],
  })
  .input(z.strictObject({ ...ReviewTarget, reason: z.string().max(5_000).optional() }))
  .output(ReviewRejectResultSchema);

export const operatorReviewContract = {
  reviewList: reviewListContract,
  reviewShow: reviewShowContract,
  reviewRelease: reviewReleaseContract,
  reviewReject: reviewRejectContract,
};
