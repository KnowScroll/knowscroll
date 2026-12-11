import { sql, type Kysely, type Transaction } from 'kysely';
import {
  parseDocumentV2,
  beatsOfV3,
  parseDocumentV3,
  readingWords,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  type PictureKind,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { ScrollProvenanceV2, ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { summariseAnswerChecks, withoutCallText, type AnswerCheckSummary } from '../domain/answer-check.js';
import { codeRecipes } from '../application/recipe-book.js';
import { answerChecksOf } from '../production/answer-check.js';
import { LIBRARY_SUPPORT_CHECK_VERSION } from '../production/library-support.js';
import { checkerVersionOfDocument } from '../production/library-support-kinds.js';
import { libraryCheckStore, type StoredLibraryCheck } from '../production/library-support-store.js';
import {
  LIBRARY_SUPPORT_POLICY,
  countsOf,
  decideRevision,
  type CheckVerdict,
  type LibraryCounts,
} from '../domain/library-support.js';
import {
  decideReject,
  decideRelease,
  parseRejectReason,
  type RejectRefusal,
  type ReleaseRefusal,
  type ReviewState,
} from '../domain/review.js';
import type { AutoReleaseRefusal } from '../domain/release-policy.js';
import { reviewTextOf, reviewTextV3, type ReviewEvidence } from './review-text.js';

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
  /** The stops of a v2 Scroll; the beats of a document v3, which are its units. */
  readonly stops: number;
  /** The calls of a v2 Scroll; always 0 for a document v3, which has none. */
  readonly calls: number;
  /** Whether the Scroll has a picture; a document v3 always has at least one. */
  readonly hasPicture: boolean;
  /** What only a document v3 has: its pictures by kind and its controls. Absent for a v1 or v2 Scroll, so their listings are unchanged. */
  readonly v3?: ReviewListingV3;
  /** Whether the recipe's planet and angle are mapped to this revision (what formation needs). */
  readonly coverage: 'mapped' | 'unmapped';
  /** The revision the asset serves now, when it serves one. */
  readonly servedRevision: number | null;
  readonly heldAt: string;
  readonly decidedAt: string | null;
  readonly decidedBy: string | null;
  readonly reason: string | null;
  /**
   * What the answer check said about the calls (D-198), or `null` when no check ran for the revision.
   * `unchecked` means the checker gave no usable answer: read every call. The flags carry the checker's
   * problem and the call's id but not the text of the call: a list holds no body text. `review-show` prints it.
   */
  readonly answerCheck: AnswerCheckSummary | null;
  /**
   * What the library support check said about the sentences (D-415), or `null` when no check of the current version ran for the revision
   * yet. A model's opinion that informs the read and decides nothing: releasing stays the operator's. Counts only, no sentence. Absent unless
   * the operator asked to see it (`showCheck`): while the check is being measured against the operator's own decisions, the operator must not see
   * its verdict, or the decisions would no longer be the operator's own.
   */
  readonly supportCheck?: SupportCheckSummary | null;
}

/** What a reviewer counts in a document v3 before reading it. */
export interface ReviewListingV3 {
  readonly beats: number;
  /** How many pictures of each kind the document declares. */
  readonly pictures: Readonly<Partial<Record<PictureKind, number>>>;
  /** How many beats carry a scrub, a switch or a pick. */
  readonly controls: number;
}

/** What the support check said about a revision, by the policy in force (the verdict is decided again from the stored sentences, so a policy change shows at once). */
export interface SupportCheckSummary {
  readonly checkerVersion: string;
  readonly policy: string;
  readonly state: 'checked' | 'unchecked';
  readonly verdict: CheckVerdict;
  /** Why the check gave nothing, when it did not. Never provider text. */
  readonly code?: string;
  readonly counts: LibraryCounts;
}

/** The summary of a stored check; the verdict is decided from its sentences under the current policy. */
export function supportCheckSummaryOf(check: StoredLibraryCheck): SupportCheckSummary {
  const counts = countsOf(check.sentences);
  return {
    checkerVersion: check.checkerVersion,
    policy: LIBRARY_SUPPORT_POLICY.id,
    state: check.state,
    verdict: check.state === 'checked' ? decideRevision(counts, LIBRARY_SUPPORT_POLICY) : 'unchecked',
    ...(check.code === null ? {} : { code: check.code }),
    counts: check.state === 'checked' ? counts : { ...counts, sentences: check.sentenceCount },
  };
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
  /** The schema of `document`, which says how to read it. */
  document_version: string;
  held_at: Date;
  decided_at: Date | null;
  decided_by: string | null;
  reason: string | null;
  served_revision: number | null;
  asset_status: string;
  mapped: boolean;
  /** The receipts of the job that produced the revision; null for a revision no job made. */
  outcomes: unknown;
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

/** What the answer check said about the job that made a revision, with the text of its flagged calls; `null` when no check ran. */
export function answerCheckOf(outcomes: unknown): AnswerCheckSummary | null {
  return summariseAnswerChecks(answerChecksOf(outcomes)) ?? null;
}

/** The check's result for a listing: `undefined` leaves it out (hidden), `null` says none ran, a result becomes its summary. */
type SupportView = StoredLibraryCheck | null | undefined;

/** What a listing says about the document itself; everything else in it comes from the review row. */
export interface DocumentFacts {
  readonly words: number;
  readonly readingMinutes: number;
  readonly stops: number;
  readonly calls: number;
  readonly hasPicture: boolean;
  readonly v3?: ReviewListingV3;
}

function listingFrom(row: ListingRow, support: SupportView, facts: DocumentFacts): ReviewListing {
  const check = answerCheckOf(row.outcomes);
  return {
    assetId: row.asset_id,
    recipe: recipeOfAsset.get(row.asset_id) ?? row.stored_recipe,
    revision: row.revision,
    state: row.state,
    title: row.title,
    words: facts.words,
    readingMinutes: facts.readingMinutes,
    stops: facts.stops,
    calls: facts.calls,
    hasPicture: facts.hasPicture,
    ...(facts.v3 === undefined ? {} : { v3: facts.v3 }),
    coverage: row.mapped ? 'mapped' : 'unmapped',
    servedRevision: row.asset_status === 'admitted' ? row.served_revision : null,
    heldAt: row.held_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    decidedBy: row.decided_by,
    reason: row.reason,
    answerCheck: check === null ? null : withoutCallText(check),
    ...(support === undefined ? {} : { supportCheck: support === null ? null : supportCheckSummaryOf(support) }),
  };
}

/** What a reviewer counts in a document v3 before reading it. Pure. */
export function listingFactsOfV3(document: ScrollDocumentV3): DocumentFacts {
  const beats = beatsOfV3(document);
  const pictures: Partial<Record<PictureKind, number>> = {};
  for (const picture of document.pictures) pictures[picture.kind] = (pictures[picture.kind] ?? 0) + 1;
  return {
    words: document.measures.mainWords,
    readingMinutes: document.measures.readingMinutes,
    stops: beats.length,
    calls: 0,
    hasPicture: document.pictures.length > 0,
    v3: {
      beats: beats.length,
      pictures,
      controls: beats.filter((beat) => beat.kind === 'plain' && beat.control !== undefined).length,
    },
  };
}

/** The listing of a held revision, or `undefined` when its document does not parse as the schema it says it has. */
function listingOf(row: ListingRow, support: SupportView): ReviewListing | undefined {
  if (row.document_version === SCROLL_DOCUMENT_V3_SCHEMA_VERSION) {
    const parsed = parseDocumentV3(row.document);
    return parsed.kind === 'valid' ? listingFrom(row, support, listingFactsOfV3(parsed.document)) : undefined;
  }
  const parsed = parseDocumentV2(row.document);
  if (parsed.kind !== 'valid') return undefined;
  const { document } = parsed;
  return listingFrom(row, support, {
    words: readingWords(document),
    readingMinutes: document.measures.readingMinutes,
    stops: document.stops.length,
    calls: document.stops.filter((stop) => stop.kind !== 'read').length,
    hasPicture: document.stage !== undefined,
  });
}

/**
 * The support check results of the checker version that reads each revision's document, for the revisions of these rows, by `assetId:revision`: the v2
 * check's version for a document v2 and the v3 check's for a document v3 (D-435). It read the v2 version for every row until D-484, so a document v3
 * revision, whose result is stored under the v3 version, showed "Support: not run" in the app and no verdict in `review-list --show-check` even when the
 * check had run and flagged it.
 */
export async function readSupportChecks(
  db: Kysely<Database> | Transaction<Database>,
  rows: readonly ListingRow[],
): Promise<ReadonlyMap<string, StoredLibraryCheck>> {
  const byVersion = new Map<string, { assetId: string; revision: number }[]>();
  for (const row of rows) {
    const version = checkerVersionOfDocument(row.document_version) ?? LIBRARY_SUPPORT_CHECK_VERSION;
    byVersion.set(version, [...(byVersion.get(version) ?? []), { assetId: row.asset_id, revision: row.revision }]);
  }
  const found = await Promise.all(
    [...byVersion].map(([version, revisions]) => libraryCheckStore.readMany(db, version, revisions)),
  );
  return new Map(found.flatMap((results) => [...results]));
}

/** The review rows of one asset or of every asset, with what the operator's list needs. */
export async function readListingRows(
  db: Kysely<Database> | Transaction<Database>,
  where: { readonly assetId?: string; readonly revision?: number; readonly onlyHeld: boolean },
): Promise<readonly ListingRow[]> {
  const { rows } = await sql<ListingRow>`
    select review.asset_id, review.revision, review.state, revision.title, revision.document, revision.document_version,
      review.held_at, review.decided_at, review.decided_by, review.reason,
      asset.revision as served_revision, asset.status as asset_status,
      exists (select 1 from content.coverage_heads head
        join content.coverage_revisions mapping on mapping.asset_id = head.asset_id
          and mapping.asset_revision = head.asset_revision and mapping.revision = head.revision
        where head.asset_id = review.asset_id and head.asset_revision = review.revision
          and mapping.status = 'active') as mapped,
      (select job.outcomes from content.scroll_production_runs job
        where job.asset_id = review.asset_id and job.asset_revision = review.revision
        order by job.created_at desc limit 1) as outcomes,
      (select recipe.key from content.recipes recipe where recipe.asset_id = review.asset_id) as stored_recipe
    from content.revision_reviews review
    join content.asset_revisions revision on revision.asset_id = review.asset_id and revision.revision = review.revision
    join content.assets asset on asset.id = review.asset_id
    where (${where.onlyHeld} = false or review.state = 'held')
      and (${where.assetId ?? null}::uuid is null or review.asset_id = ${where.assetId ?? null}::uuid)
      and (${where.revision ?? null}::integer is null or review.revision = ${where.revision ?? null}::integer)
    order by review.held_at, review.asset_id, review.revision`.execute(db);
  return rows;
}

/** The claims, sources and citations of a stored revision's provenance: the part a v2 and a document v3 share. */
export interface CitedProvenance {
  readonly claims: readonly { readonly claimId: string; readonly quote: string; readonly sourceId: string }[];
  readonly sources: readonly { readonly sourceId: string; readonly title: string; readonly url: string }[];
  /** For each part (a stop or beat, an aside, a picture, `recap` or `takeaway`), the claims it cites in order. */
  readonly citations: readonly { readonly partId: string; readonly claimIds: readonly string[] }[];
}

/**
 * The provenance of a stored v2 or document v3 Scroll, or `undefined` when none is stored or it does not parse as either. The parts of
 * a v3 are its beat, aside and picture ids and `takeaway`; the provenance says which schema it is.
 */
export async function readCitedProvenance(
  db: Kysely<Database> | Transaction<Database>,
  assetId: string,
  revision: number,
): Promise<CitedProvenance | undefined> {
  const row = await db
    .selectFrom('content.asset_provenance')
    .select('provenance')
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .executeTakeFirst();
  const parsedV2 = ScrollProvenanceV2.safeParse(row?.provenance);
  const parsedV3 = parsedV2.success ? undefined : ScrollProvenanceV3.safeParse(row?.provenance);
  return parsedV2.success ? parsedV2.data : parsedV3?.success ? parsedV3.data : undefined;
}

/** The quotes each part of a stored v2 or document v3 Scroll cites and the pages they come from, for a factual read. */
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

export async function lockReview(trx: Transaction<Database>, assetId: string, revision: number) {
  return trx
    .selectFrom('content.revision_reviews')
    .select('state')
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .forUpdate()
    .executeTakeFirst();
}

/** The revisions waiting for a decision, or with `all` every revision that went through the gate. */
async function listRevisions(db: Kysely<Database>, options: { readonly all: boolean; readonly showCheck?: boolean }) {
  const rows = await readListingRows(db, { onlyHeld: !options.all });
  const supports = options.showCheck === true ? await readSupportChecks(db, rows) : undefined;
  return rows.flatMap(
    (row) =>
      listingOf(
        row,
        supports === undefined ? undefined : (supports.get(`${row.asset_id}:${String(row.revision)}`) ?? null),
      ) ?? [],
  );
}

/**
 * The text of a revision under review. Without a revision, the asset's one held revision. With
 * `withSources`, the passages each part cites follow it.
 */
async function showRevision(
  db: Kysely<Database>,
  request: {
    readonly assetId: string;
    readonly revision?: number;
    readonly withSources: boolean;
    /** Show what the support check said (hidden by default, see `ReviewListing.supportCheck`). */
    readonly showCheck?: boolean;
  },
): Promise<ReviewShowResult> {
  const rows = await readListingRows(db, {
    assetId: request.assetId,
    ...(request.revision === undefined ? {} : { revision: request.revision }),
    onlyHeld: request.revision === undefined,
  });
  if (rows.length === 0) return { kind: 'refused', reason: 'not_under_review' };
  const [row] = rows;
  if (rows.length > 1 || row === undefined) return { kind: 'refused', reason: 'ambiguous_revision' };
  const support: SupportView =
    request.showCheck === true
      ? ((await readSupportChecks(db, [row])).get(`${row.asset_id}:${String(row.revision)}`) ?? null)
      : undefined;
  const listing = listingOf(row, support);
  if (listing === undefined) return { kind: 'refused', reason: 'document_unreadable' };
  const evidence = request.withSources ? await readEvidence(db, row.asset_id, row.revision) : undefined;
  if (row.document_version === SCROLL_DOCUMENT_V3_SCHEMA_VERSION) {
    // The listing parsed, so the document does: a document v3 has no calls, so there is no answer check to print.
    const parsedV3 = parseDocumentV3(row.document);
    if (parsedV3.kind !== 'valid') return { kind: 'refused', reason: 'document_unreadable' };
    return { kind: 'shown', listing, text: reviewTextV3(parsedV3.document, evidence, support) };
  }
  const parsed = parseDocumentV2(row.document);
  if (parsed.kind !== 'valid') return { kind: 'refused', reason: 'document_unreadable' };
  return {
    kind: 'shown',
    listing,
    text: reviewTextOf(parsed.document, evidence, answerCheckOf(row.outcomes), support),
  };
}

/**
 * Whether a revision may be served as far as coverage goes: any v1 or v2 revision, and a document v3 revision only with
 * an active coverage head (#761, decision G1). Read in the release transaction after the asset's lock.
 */
async function coveredIfDocumentV3(
  trx: Transaction<Database>,
  target: { readonly assetId: string; readonly revision: number },
): Promise<boolean> {
  const row = await sql<{ document_v3: boolean; covered: boolean }>`select
      r.document_version = ${SCROLL_DOCUMENT_V3_SCHEMA_VERSION} as document_v3,
      exists(select 1 from content.coverage_heads h join content.coverage_revisions c
        on c.asset_id = h.asset_id and c.asset_revision = h.asset_revision and c.revision = h.revision
        where h.asset_id = r.asset_id and h.asset_revision = r.revision and c.status = 'active') as covered
    from content.asset_revisions r where r.asset_id = ${target.assetId}::uuid and r.revision = ${target.revision}`.execute(
    trx,
  );
  const found = row.rows[0];
  return found === undefined || !found.document_v3 || found.covered;
}

/**
 * Publishes exactly this revision: it becomes the asset's current revision (and a held asset becomes
 * admitted), so discovery, navigation, series reads and the Universe see it from now on. Repeating it
 * changes nothing. A `guard` (the release policy's) may refuse a release that would otherwise go ahead; it never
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
    if (!(await coveredIfDocumentV3(trx, common))) return { kind: 'refused', reason: 'coverage_missing' };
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
