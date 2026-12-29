import { sql, type Kysely, type Transaction } from 'kysely';
import { SCROLL_SCHEMA, type Scroll } from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { codeRecipes } from '../application/recipe-book.js';
import {
  decideReject,
  decideRelease,
  parseRejectReason,
  type RejectRefusal,
  type ReleaseRefusal,
  type ReviewState,
} from '../domain/review.js';
import type { AutoReleaseRefusal } from '../domain/release-policy.js';
import { readPictureCheck } from './picture-check-store.js';
import { readCitedProvenance } from './cited-provenance.js';
import { coverForRelease, linkForRelease } from './finish-release.js';
import { listingFactsOf, reviewTextOf, type ReviewEvidence } from './review-text.js';
import { readStoredScroll } from './stored-scroll.js';

/** One revision at the review gate, as the operator's list shows it. Never any body text. */
export interface ReviewListing {
  readonly assetId: string;
  /** The library recipe that produced the Scroll, when the plan or `content.recipes` names its asset. */
  readonly recipe: string | null;
  readonly revision: number;
  readonly state: ReviewState;
  readonly title: string;
  readonly words: number;
  readonly readingMinutes: number;
  readonly paragraphs: number;
  /** Whether the recipe's planet and angle are mapped to this revision (what formation needs). */
  readonly coverage: 'mapped' | 'unmapped';
  /** The revision the asset serves now, when it serves one. */
  readonly servedRevision: number | null;
  readonly heldAt: string;
  readonly decidedAt: string | null;
  readonly decidedBy: string | null;
  readonly reason: string | null;
}

export type ReviewShowResult =
  | { readonly kind: 'shown'; readonly listing: ReviewListing; readonly text: string }
  | { readonly kind: 'refused'; readonly reason: 'not_under_review' | 'ambiguous_revision' | 'document_unreadable' };

export type ReleaseResult =
  | {
      readonly kind: 'released' | 'already_released';
      readonly assetId: string;
      readonly revision: number;
      /** The revision that was served before, when there was one. */
      readonly replacedRevision: number | null;
    }
  | { readonly kind: 'refused'; readonly reason: ReleaseRefusal | AutoReleaseRefusal };

/**
 * A condition of a release that is checked inside the release transaction, under the asset's lock and after the review row is read, so
 * that a fact read earlier cannot have changed. The release policy (D-418) passes one that re-checks the topic's approval, the raises and
 * the day's cap. It returns the code that refuses the release, or `undefined` to let it go ahead; it writes nothing the release does not need.
 */
export type ReleaseGuard = (
  trx: Transaction<Database>,
  facts: { readonly assetStatus: 'admitted' | 'held' | 'withdrawn' },
) => Promise<AutoReleaseRefusal | undefined>;

export type RejectResult =
  | { readonly kind: 'rejected' | 'already_rejected'; readonly assetId: string; readonly revision: number }
  | { readonly kind: 'refused'; readonly reason: RejectRefusal | 'reason_invalid' };

/** One row of the review gate's read: a revision's review state, stored document and the facts a reviewer needs beside it. */
export interface ListingRow {
  asset_id: string;
  revision: number;
  state: ReviewState;
  title: string;
  document: unknown;
  held_at: Date;
  decided_at: Date | null;
  decided_by: string | null;
  reason: string | null;
  served_revision: number | null;
  asset_status: string;
  mapped: boolean;
  /** The stored recipe (D-412) whose asset this is, when the plan does not name it. */
  stored_recipe: string | null;
}

const recipeOfAsset = new Map<string, string>(codeRecipes().map((recipe) => [recipe.assetId, recipe.key]));

/** The library recipe whose Scroll an asset is (the plan's, or a stored one, D-412), or `null` for an asset neither names. */
async function recipeKeyOfAsset(db: Kysely<Database>, assetId: string): Promise<string | null> {
  const id = assetId.toLowerCase();
  const code = recipeOfAsset.get(id);
  if (code !== undefined) return code;
  const stored = await db.selectFrom('content.recipes').select('key').where('asset_id', '=', id).executeTakeFirst();
  return stored?.key ?? null;
}

/** The listing of a revision at the gate, or `undefined` when its document cannot be read. */
function listingOf(row: ListingRow): ReviewListing | undefined {
  const scroll = readReviewedScroll(row);
  if (scroll === undefined) return undefined;
  return {
    assetId: row.asset_id,
    recipe: recipeOfAsset.get(row.asset_id) ?? row.stored_recipe,
    revision: row.revision,
    state: row.state,
    title: row.title,
    ...listingFactsOf(scroll),
    coverage: row.mapped ? 'mapped' : 'unmapped',
    servedRevision: row.asset_status === 'admitted' ? row.served_revision : null,
    heldAt: row.held_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    decidedBy: row.decided_by,
    reason: row.reason,
  };
}

/** The Scroll of a revision at the gate, or `undefined` when it cannot be read. */
export function readReviewedScroll(row: Pick<ListingRow, 'document'>): Scroll | undefined {
  const scroll = readStoredScroll(row.document);
  return scroll?.schemaVersion === SCROLL_SCHEMA ? scroll : undefined;
}

/** The review rows of one asset or of every asset, with what the operator's list needs. A Scroll of an older format waits for nobody. */
export async function readListingRows(
  db: Kysely<Database> | Transaction<Database>,
  where: { readonly assetId?: string; readonly revision?: number; readonly onlyHeld: boolean },
): Promise<readonly ListingRow[]> {
  const { rows } = await sql<ListingRow>`
    select review.asset_id, review.revision, review.state, revision.title, revision.document,
      review.held_at, review.decided_at, review.decided_by, review.reason,
      asset.revision as served_revision, asset.status as asset_status,
      exists (select 1 from content.coverage_heads head
        join content.coverage_revisions mapping on mapping.asset_id = head.asset_id
          and mapping.asset_revision = head.asset_revision and mapping.revision = head.revision
        where head.asset_id = review.asset_id and head.asset_revision = review.revision
          and mapping.status = 'active') as mapped,
      (select recipe.key from content.recipes recipe where recipe.asset_id = review.asset_id) as stored_recipe
    from content.revision_reviews review
    join content.asset_revisions revision on revision.asset_id = review.asset_id and revision.revision = review.revision
    join content.assets asset on asset.id = review.asset_id
    where revision.document_version = ${SCROLL_SCHEMA}
      and (${where.onlyHeld} = false or review.state = 'held')
      and (${where.assetId ?? null}::uuid is null or review.asset_id = ${where.assetId ?? null}::uuid)
      and (${where.revision ?? null}::integer is null or review.revision = ${where.revision ?? null}::integer)
    order by review.held_at, review.asset_id, review.revision`.execute(db);
  return rows;
}

/** The quotes each part of a stored Scroll cites and the pages they come from, for a factual read. */
async function readEvidence(
  db: Kysely<Database> | Transaction<Database>,
  assetId: string,
  revision: number,
): Promise<ReviewEvidence | undefined> {
  const provenance = await readCitedProvenance(db, assetId, revision);
  if (provenance === undefined) return undefined;
  const quoteOf = new Map(provenance.claims.map((claim) => [claim.claimId, claim.quote]));
  const quotesByPart = new Map(
    provenance.citations.map((entry) => [
      entry.partId,
      entry.claimIds.flatMap((id) => (quoteOf.has(id) ? [quoteOf.get(id)!] : [])),
    ]),
  );
  return { quotesByPart, sources: provenance.sources.map((source) => `${source.title} (${source.url})`) };
}

export async function lockAssetForReview(trx: Transaction<Database>, assetId: string) {
  // The lock admission takes, so a release never interleaves with a revision being stored.
  await sql`select pg_advisory_xact_lock(hashtextextended(${`content.asset:${assetId}`}, 0))`.execute(trx);
  return trx
    .selectFrom('content.assets')
    .select(['kind', 'status', 'revision'])
    .where('id', '=', assetId)
    .forUpdate()
    .executeTakeFirst();
}

/** Locks the review row of a Scroll that is read today. One of an older format is no longer under review: there is nothing to serve. */
export async function lockReview(trx: Transaction<Database>, assetId: string, revision: number) {
  return trx
    .selectFrom('content.revision_reviews as review')
    .innerJoin('content.asset_revisions as stored', (join) =>
      join.onRef('stored.asset_id', '=', 'review.asset_id').onRef('stored.revision', '=', 'review.revision'),
    )
    .select('review.state')
    .where('review.asset_id', '=', assetId)
    .where('review.revision', '=', revision)
    .where('stored.document_version', '=', SCROLL_SCHEMA)
    .forUpdate('review')
    .executeTakeFirst();
}

/** The revisions waiting for a decision, or with `all` every revision that went through the gate. */
async function listRevisions(db: Kysely<Database>, options: { readonly all: boolean }) {
  return (await readListingRows(db, { onlyHeld: !options.all })).flatMap((row) => listingOf(row) ?? []);
}

/**
 * The text of a revision under review. Without a revision, the asset's one held revision. With
 * `withSources`, the passages each part cites follow it.
 */
async function showRevision(
  db: Kysely<Database>,
  request: { readonly assetId: string; readonly revision?: number; readonly withSources: boolean },
): Promise<ReviewShowResult> {
  const rows = await readListingRows(db, {
    assetId: request.assetId,
    ...(request.revision === undefined ? {} : { revision: request.revision }),
    onlyHeld: request.revision === undefined,
  });
  if (rows.length === 0) return { kind: 'refused', reason: 'not_under_review' };
  const [row] = rows;
  if (rows.length > 1 || row === undefined) return { kind: 'refused', reason: 'ambiguous_revision' };
  const listing = listingOf(row);
  const scroll = readReviewedScroll(row);
  if (listing === undefined || scroll === undefined) return { kind: 'refused', reason: 'document_unreadable' };
  const evidence = request.withSources ? await readEvidence(db, row.asset_id, row.revision) : undefined;
  const pictures = await readPictureCheck(db, row.asset_id, row.revision);
  return { kind: 'shown', listing, text: reviewTextOf(scroll, evidence, pictures) };
}

/** Whether a revision may be served as far as coverage goes (#761, decision G1). Read in the release transaction after the asset's lock. */
async function isCovered(
  trx: Transaction<Database>,
  target: { readonly assetId: string; readonly revision: number },
): Promise<boolean> {
  const { rows } = await sql<{ covered: boolean }>`select exists(select 1 from content.coverage_heads h
      join content.coverage_revisions c on c.asset_id = h.asset_id and c.asset_revision = h.asset_revision and c.revision = h.revision
      where h.asset_id = ${target.assetId}::uuid and h.asset_revision = ${target.revision} and c.status = 'active') as covered`.execute(
    trx,
  );
  return rows[0]?.covered === true;
}

/**
 * Publishes exactly this revision: it becomes the asset's current revision (and a held asset becomes
 * admitted), so discovery, navigation, series reads and the Universe see it from now on, with its
 * coverage and what comes before and after it (`finish-release.ts`). Repeating it changes nothing. A `guard` (the release policy's) may refuse a release that would otherwise go ahead; it never
 * refuses a repeat.
 */
function releaseRevision(
  db: Kysely<Database>,
  request: {
    readonly assetId: string;
    readonly revision: number;
    readonly decidedBy: string;
    readonly guard?: ReleaseGuard;
  },
): Promise<ReleaseResult> {
  return withTransaction(db, 'content.review-release', async (trx): Promise<ReleaseResult> => {
    const asset = await lockAssetForReview(trx, request.assetId);
    const review = await lockReview(trx, request.assetId, request.revision);
    if (asset === undefined || asset.kind !== 'scroll') return { kind: 'refused', reason: 'not_under_review' };
    const decision = decideRelease({
      review: review?.state as ReviewState | undefined,
      assetStatus: asset.status === 'admitted' || asset.status === 'held' ? asset.status : 'withdrawn',
      servedRevision: asset.revision,
      revision: request.revision,
    });
    if (decision.kind === 'refused') return decision;
    const common = { assetId: request.assetId, revision: request.revision };
    if (decision.kind === 'already_released') return { kind: 'already_released', ...common, replacedRevision: null };
    const refusal = await request.guard?.(trx, {
      assetStatus: asset.status === 'admitted' || asset.status === 'held' ? asset.status : 'withdrawn',
    });
    if (refusal !== undefined) return { kind: 'refused', reason: refusal };
    await coverForRelease(trx, common);
    if (!(await isCovered(trx, common))) return { kind: 'refused', reason: 'coverage_missing' };
    await trx
      .updateTable('content.assets')
      .set({ revision: request.revision, status: 'admitted' })
      .where('id', '=', request.assetId)
      .execute();
    await trx
      .updateTable('content.revision_reviews')
      .set({ state: 'released', decided_at: sql`now()`, decided_by: request.decidedBy })
      .where('asset_id', '=', request.assetId)
      .where('revision', '=', request.revision)
      .execute();
    await linkForRelease(trx, request.assetId);
    return { kind: 'released', ...common, replacedRevision: asset.status === 'admitted' ? asset.revision : null };
  });
}

/**
 * Keeps the revision out of the library for good and frees the recipe's next take. The asset keeps
 * serving whatever it served before; a new asset stays held. Repeating it keeps the first reason.
 */
async function rejectRevision(
  db: Kysely<Database>,
  request: {
    readonly assetId: string;
    readonly revision: number;
    readonly reason: string | undefined;
    readonly decidedBy: string;
  },
): Promise<RejectResult> {
  const reason = parseRejectReason(request.reason);
  if (reason === undefined) return { kind: 'refused', reason: 'reason_invalid' };
  return withTransaction(db, 'content.review-reject', async (trx): Promise<RejectResult> => {
    await lockAssetForReview(trx, request.assetId);
    const review = await lockReview(trx, request.assetId, request.revision);
    const decision = decideReject(review?.state as ReviewState | undefined);
    if (decision.kind === 'refused') return decision;
    const common = { assetId: request.assetId, revision: request.revision };
    if (decision.kind === 'already_rejected') return { kind: 'already_rejected', ...common };
    await trx
      .updateTable('content.revision_reviews')
      .set({ state: 'rejected', decided_at: sql`now()`, decided_by: request.decidedBy, reason })
      .where('asset_id', '=', request.assetId)
      .where('revision', '=', request.revision)
      .execute();
    return { kind: 'rejected', ...common };
  });
}

/**
 * The operator's review gate over the shared content tables (D-138): what is held, the text to read,
 * and the two decisions. Every decision is one short transaction under the asset's admission lock;
 * no model, network or personal root is involved. `decidedBy` is the operator's shell user
 * (`cli:<name>`), or `policy:<name>` for a release by the release policy (D-418), recorded with the time of the decision.
 */
export function makeReviewGate(db: Kysely<Database>) {
  return {
    list: (options: Parameters<typeof listRevisions>[1]) => listRevisions(db, options),
    recipeKeyOf: (assetId: string) => recipeKeyOfAsset(db, assetId),
    show: (request: Parameters<typeof showRevision>[1]) => showRevision(db, request),
    release: (request: Parameters<typeof releaseRevision>[1]) => releaseRevision(db, request),
    reject: (request: Parameters<typeof rejectRevision>[1]) => rejectRevision(db, request),
  };
}

export type ReviewGate = ReturnType<typeof makeReviewGate>;
