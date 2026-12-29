import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import {
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import {
  ScrollEvidence,
  ScrollProvenance,
  ScrollProvenanceV2,
  ScrollProvenanceV3,
  type ProductionRecord,
} from '@knowscroll/scroll-model/internal';
import { ANTHROPIC_MODELS, MINIMAX_MODELS } from '../../../infrastructure/config/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { productionTransactionOf } from '../../../infrastructure/postgres/index.js';
import type {
  ProductionAttemptAccounting,
  ProductionReasoningHarness,
  ProductionScopeTx,
} from '../../../reasoning/public.js';
import { coverageHeadPorts } from '../adapters/coverage-store.js';
import { inAdmissionTransaction } from '../adapters/postgres-store.js';
import { readStoredScroll } from '../adapters/stored-scroll.js';
import { makeStoredRecipes } from '../adapters/stored-recipes.js';
import type { ScrollFormat } from '../public.js';
import { attributePrimaryTopic } from '../adapters/topic-attribution.js';
import { admitRecipeCoverage } from '../application/admit-recipe-coverage.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import type { BookRecipe } from '../domain/library/generated.js';
import { WRITER_PROMPT_VERSION } from './writer-v1-version.js';
import { WRITER_V2_PROMPT_VERSION } from './writer-v2-version.js';
import {
  PRODUCTION_VERSIONS,
  productionVersionOf,
  SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_FIRST_VERSION,
  SCROLL_PRODUCTION_V3_SECOND_VERSION,
  SCROLL_PRODUCTION_V3_THIRD_VERSION,
  SCROLL_PRODUCTION_V3_FOURTH_VERSION,
  SCROLL_PRODUCTION_V3_FIFTH_VERSION,
  SCROLL_PRODUCTION_V3_SIXTH_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V4_VERSION,
  scrollV3PlanOf,
} from './topics.js';
import { STORY_PLAN_VERSION } from './story/index.js';
import {
  WRITER_V3_PROMPT_VERSION,
  WRITER_V3_PROMPT_VERSION_V1,
  WRITER_V3_PROMPT_VERSION_V2,
  WRITER_V3_PROMPT_VERSION_V3,
  WRITER_V3_PROMPT_VERSION_V4,
  WRITER_V3_PROMPT_VERSION_V5,
  WRITER_V3_PROMPT_VERSION_V6,
} from './writer-v3-version.js';

const ATTRIBUTION_VERSION = 'published-scroll-brief-taxonomy.v1';
const SENT_STEP = /^(primary|repair|repair2)(\.[1-9])?$/;
/** The logical steps of a take's sent attempts, in order: the writer, its first repair and the second repair its roles opt into (D-445). */
const SENT_STEPS = ['primary', 'repair', 'repair2'] as const;
/**
 * One sent attempt of a writer run: the provider and model are those of an arm the production versions know (MiniMax, and since D-477 the
 * Sonnet arm), each with its own closed model list. An attempt of any other provider or model never proves a lineage.
 */
const AttemptIdentity = z.discriminatedUnion('provider', [
  z.object({
    attemptId: z.uuid(),
    step: z.string().regex(SENT_STEP),
    state: z.enum(['succeeded', 'reconciled']),
    provider: z.literal('minimax'),
    model: z.enum(MINIMAX_MODELS),
  }),
  z.object({
    attemptId: z.uuid(),
    step: z.string().regex(SENT_STEP),
    state: z.enum(['succeeded', 'reconciled']),
    provider: z.literal('anthropic'),
    model: z.enum(ANTHROPIC_MODELS),
  }),
]);
/** The writer receipt records every attempt of the run, including those that sent nothing. */
const WriterReceipt = z.object({
  role: z.literal('writer'),
  kind: z.literal('proposed'),
  attemptId: z.uuid(),
  attempts: z.array(z.looseObject({ attemptId: z.uuid(), state: z.string() })).min(1),
});

/**
 * Attempts that never reached the provider (a spent quota, a paused job) cost nothing and have no
 * say over the answer: they are left out of the lineage a published Scroll must prove.
 */
export function isSentAttempt(attempt: { readonly state: string }): boolean {
  return attempt.state !== 'reserved' && attempt.state !== 'not_sent';
}

/** `primary.2` is the second try of the primary step: the logical step is what the lineage names; `repair2` is the second repair. */
const logicalStep = (step: string): string => step.split('.')[0] ?? step;

/** A published generated revision whose job, recipe, document and writer attempts all agree. */
interface VerifiedPublication {
  readonly recipe: PublicationRecipe;
  readonly assetId: string;
  readonly revision: number;
}

/** What publication needs of the recipe a job ran: its identity, its planet and its angles. From the plan or from `content.recipes`. */
type PublicationRecipe = Pick<
  BookRecipe,
  'key' | 'assetId' | 'explanationUnitId' | 'topicId' | 'facetId' | 'supportingFacetId'
>;

type PublishedRevisionRow = NonNullable<Awaited<ReturnType<typeof readPublishedRevision>>>;

async function readPublishedRevision(
  tx: Transaction<Database>,
  jobId: string,
  writerRunId: string,
  generation: number,
) {
  // The revision is served now (the asset's current revision) or held for review (D-138): the gate keeps a
  // held revision away from the current-revision pointer, and attribution and coverage are decided for it all the same.
  return tx
    .selectFrom('content.scroll_production_runs as job')
    .innerJoin('content.asset_revisions as revision', (join) =>
      join.onRef('revision.asset_id', '=', 'job.asset_id').onRef('revision.revision', '=', 'job.asset_revision'),
    )
    .innerJoin('content.assets as asset', 'asset.id', 'revision.asset_id')
    .leftJoin('content.revision_reviews as review', (join) =>
      join.onRef('review.asset_id', '=', 'revision.asset_id').onRef('review.revision', '=', 'revision.revision'),
    )
    .innerJoin('content.asset_provenance as provenance', (join) =>
      join
        .onRef('provenance.asset_id', '=', 'revision.asset_id')
        .onRef('provenance.revision', '=', 'revision.revision'),
    )
    .select([
      'job.topic',
      'job.policy_version',
      'job.target_revision',
      sql<boolean>`job.claims is not null`.as('claims_present'),
      sql<boolean>`job.writer_output is not null`.as('writer_output_present'),
      'job.outcomes',
      'revision.asset_id',
      'revision.revision',
      'revision.explanation_unit_id',
      'revision.document_sha256',
      'revision.document_version',
      'provenance.provenance_version',
      'revision.document',
      'provenance.provenance',
    ])
    .where('job.id', '=', jobId)
    .where('job.state', '=', 'published')
    .where('job.policy_version', 'in', [
      ...PRODUCTION_VERSIONS,
      SCROLL_PRODUCTION_V3_FIRST_VERSION,
      SCROLL_PRODUCTION_V3_SECOND_VERSION,
      SCROLL_PRODUCTION_V3_THIRD_VERSION,
      SCROLL_PRODUCTION_V3_FOURTH_VERSION,
      SCROLL_PRODUCTION_V3_FIFTH_VERSION,
      SCROLL_PRODUCTION_V3_SIXTH_VERSION,
      SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
      SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION,
      SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
      SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION,
    ])
    .where('job.writer_run_id', '=', writerRunId)
    .where('job.scope_generation', '=', generation)
    .where('revision.provenance_kind', '=', 'generated')
    .where('asset.kind', '=', 'scroll')
    .where((eb) =>
      eb.or([
        eb.and([eb('asset.status', '=', 'admitted'), eb('asset.revision', '=', eb.ref('revision.revision'))]),
        eb('review.state', '=', 'held'),
      ]),
    )
    .executeTakeFirst();
}

/** What a stored document and its provenance state about themselves, whichever schema the revision has. */
interface StoredLineage {
  readonly document: {
    readonly schemaVersion: string;
    readonly assetId: string;
    readonly revision: number;
    readonly explanationUnitId: string;
    readonly integrity: { readonly sha256: string };
  };
  readonly provenance: {
    readonly schemaVersion: string;
    readonly assetId: string;
    readonly revision: number;
    readonly documentSha256: string;
    readonly production: ProductionRecord;
  };
}

/** The lineage a revision states, or `undefined` when its document or its provenance does not parse. */
function storedLineage(row: PublishedRevisionRow): StoredLineage | undefined {
  const document = readStoredScroll(row.document);
  if (document === undefined || document.schemaVersion !== row.document_version) return undefined;
  const provenance = provenanceOf(document.schemaVersion, row.provenance);
  return provenance === undefined ? undefined : { document, provenance };
}

function provenanceOf(format: ScrollFormat, stored: unknown): StoredLineage['provenance'] | undefined {
  switch (format) {
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return ScrollProvenanceV3.safeParse(stored).data;
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return ScrollProvenanceV2.safeParse(stored).data;
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
      return ScrollProvenance.safeParse(stored).data;
    case SCROLL_SCHEMA:
      return storyLineage(stored);
  }
}

/** A story is made in many runs. The one the job names is its plan's, and the plan is the first step of the record. */
function storyLineage(stored: unknown): StoredLineage['provenance'] | undefined {
  const evidence = ScrollEvidence.safeParse(stored).data;
  if (evidence?.production.kind !== 'model') return undefined;
  const { runId, steps } = evidence.production;
  const [plan] = steps;
  if (plan === undefined) return undefined;
  const { model, attemptId, version } = plan;
  return { ...evidence, production: { kind: 'model', runId, model, attemptIds: [attemptId], promptVersion: version } };
}

/**
 * The pairs of a job's production version and the writer prompt version its Scroll names that the lineage accepts for a recipe's
 * Scroll of this document schema. A pair is the version of the job and the instructions that ran under it, so a Scroll never
 * names a prompt its job did not run. A document v3 of a recipe the plan marks `scrollV3` also accepts the earlier pairs (D-438,
 * D-441, D-444, D-445, D-450, D-452, D-484): the revisions `scroll-production-v3.v1` to `.v8` (and the Sonnet arm's `.v7.sonnet` and `.v8.sonnet`) wrote keep their lineage
 * after the version moved, and no new job is made at any of them. `.v5`, `.v6`, `.v7` and `.v7.sonnet` ran the same writer, so their pairs share a prompt version, and so do `.v8` and `.v8.sonnet`.
 * The current version (`.v9`, D-484 amended) and its Sonnet arm (`.v9.sonnet`, D-477) run the current writer. Pure.
 */
export function lineagePairsOf(
  key: string,
  documentVersion: string,
): readonly (readonly [production: string, prompt: string])[] {
  if (documentVersion === SCROLL_SCHEMA) return [[SCROLL_PRODUCTION_V4_VERSION, STORY_PLAN_VERSION]];
  // The older formats came from the older writer, whatever a new job of the recipe would be.
  const current = [productionVersionOf(key, 'minimax'), promptVersionOf(documentVersion)] as const;
  return documentVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION && scrollV3PlanOf(key) !== undefined
    ? [
        current,
        [SCROLL_PRODUCTION_V3_FIRST_VERSION, WRITER_V3_PROMPT_VERSION_V1],
        [SCROLL_PRODUCTION_V3_SECOND_VERSION, WRITER_V3_PROMPT_VERSION_V2],
        [SCROLL_PRODUCTION_V3_THIRD_VERSION, WRITER_V3_PROMPT_VERSION_V3],
        [SCROLL_PRODUCTION_V3_FOURTH_VERSION, WRITER_V3_PROMPT_VERSION_V4],
        [SCROLL_PRODUCTION_V3_FIFTH_VERSION, WRITER_V3_PROMPT_VERSION_V5],
        [SCROLL_PRODUCTION_V3_SIXTH_VERSION, WRITER_V3_PROMPT_VERSION_V5],
        [SCROLL_PRODUCTION_V3_SEVENTH_VERSION, WRITER_V3_PROMPT_VERSION_V5],
        // The Sonnet arm (D-477) ran the `.v5` writer under `.v7.sonnet` and runs the current writer under its own production version.
        [SCROLL_PRODUCTION_V3_SEVENTH_ANTHROPIC_VERSION, WRITER_V3_PROMPT_VERSION_V5],
        [SCROLL_PRODUCTION_V3_EIGHTH_VERSION, WRITER_V3_PROMPT_VERSION_V6],
        [SCROLL_PRODUCTION_V3_EIGHTH_ANTHROPIC_VERSION, WRITER_V3_PROMPT_VERSION_V6],
        [SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION, WRITER_V3_PROMPT_VERSION],
      ]
    : [current];
}

function promptVersionOf(documentVersion: string): string {
  if (documentVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION) return WRITER_V3_PROMPT_VERSION;
  return documentVersion === SCROLL_DOCUMENT_V2_SCHEMA_VERSION ? WRITER_V2_PROMPT_VERSION : WRITER_PROMPT_VERSION;
}

/** The stored document and provenance are the recipe's, at the revision the job targeted. */
function matchesRecipe(row: PublishedRevisionRow, writerRunId: string, recipe: PublicationRecipe | undefined) {
  if (
    recipe === undefined ||
    row.asset_id !== recipe.assetId ||
    row.revision !== row.target_revision ||
    row.explanation_unit_id !== recipe.explanationUnitId
  )
    return undefined;
  const stored = storedLineage(row);
  if (stored === undefined) return undefined;
  const { document, provenance } = stored;
  const production = provenance.production;
  if (
    document.schemaVersion !== row.document_version ||
    provenance.schemaVersion !== row.provenance_version ||
    document.assetId !== row.asset_id ||
    document.revision !== row.revision ||
    document.explanationUnitId !== row.explanation_unit_id ||
    document.integrity.sha256 !== row.document_sha256 ||
    provenance.assetId !== row.asset_id ||
    provenance.revision !== row.revision ||
    provenance.documentSha256 !== row.document_sha256 ||
    production.kind !== 'model' ||
    production.runId !== writerRunId ||
    !lineagePairsOf(recipe.key, row.document_version).some(
      ([policyVersion, promptVersion]) =>
        policyVersion === row.policy_version && promptVersion === production.promptVersion,
    )
  )
    return undefined;
  return { recipe, production };
}

/** The job's single writer receipt names exactly the sent attempts the harness accounted. */
function matchesWriterAttempts(
  outcomes: unknown,
  attempts: readonly ProductionAttemptAccounting[],
  production: { readonly model: string; readonly attemptIds: readonly string[] },
): boolean {
  const identities = z.array(AttemptIdentity).min(1).max(SENT_STEPS.length).safeParse(attempts.filter(isSentAttempt));
  const receipts = z.array(z.unknown()).safeParse(outcomes);
  if (!identities.success || !receipts.success) return false;
  const writers = receipts.data.filter((outcome) => z.object({ role: z.literal('writer') }).safeParse(outcome).success);
  const receipt = WriterReceipt.safeParse(writers[0]);
  const recorded = receipt.success
    ? z.array(AttemptIdentity).safeParse(receipt.data.attempts.filter(isSentAttempt))
    : undefined;
  const final = identities.data.at(-1);
  return !(
    writers.length !== 1 ||
    !receipt.success ||
    !recorded?.success ||
    final === undefined ||
    // The sent attempts are the writer, then its first repair, then the second: each at its place, none skipped.
    identities.data.some((attempt, index) => logicalStep(attempt.step) !== SENT_STEPS[index]) ||
    new Set(identities.data.map((attempt) => attempt.attemptId)).size !== identities.data.length ||
    identities.data.some((attempt) => attempt.model !== production.model) ||
    receipt.data.attemptId !== final.attemptId ||
    JSON.stringify(recorded.data) !== JSON.stringify(identities.data) ||
    JSON.stringify(production.attemptIds) !== JSON.stringify(identities.data.map((attempt) => attempt.attemptId))
  );
}

/** The recipe a job's key names: the plan's, or the stored one (even a retired one: its Scroll still belongs to its planet). */
async function recipeOfJob(tx: Transaction<Database>, key: string): Promise<PublicationRecipe | undefined> {
  return codeRecipeOf(key) ?? (await makeStoredRecipes(tx).get(key));
}

/**
 * Missing, foreign or fixture lineage yields `undefined` and the revision stays without attribution:
 * attribution never borrows authority from an explanation ID.
 */
async function verifyPublication(
  tx: Transaction<Database>,
  jobId: string,
  writerRunId: string,
  generation: number,
  attempts: readonly ProductionAttemptAccounting[],
): Promise<VerifiedPublication | undefined> {
  const row = await readPublishedRevision(tx, jobId, writerRunId, generation);
  if (row === undefined || !row.claims_present || !row.writer_output_present) return undefined;
  const recipe = matchesRecipe(row, writerRunId, await recipeOfJob(tx, row.topic));
  if (recipe === undefined || !matchesWriterAttempts(row.outcomes, attempts, recipe.production)) return undefined;
  return { recipe: recipe.recipe, assetId: row.asset_id, revision: row.revision };
}

/** Records the recipe's planet as the published revision's single primary topic (`attributePrimaryTopic`). */
function attributeTopic(tx: Transaction<Database>, publication: VerifiedPublication): Promise<boolean> {
  return attributePrimaryTopic(tx, {
    assetId: publication.assetId,
    revision: publication.revision,
    topicId: publication.recipe.topicId,
    version: ATTRIBUTION_VERSION,
  });
}

/** Adds a code-only receipt to the job so the operator can see why a published Scroll lacks metadata. */
async function recordGap(tx: Transaction<Database>, jobId: string, code: string): Promise<void> {
  const receipt = { role: 'checks', kind: 'published', code };
  await sql`update content.scroll_production_runs set outcomes=outcomes||${JSON.stringify([receipt])}::jsonb where id=${jobId}`.execute(
    tx,
  );
}

/**
 * Admits the recipe's facet coverage for the revision, decided by code (D-033). When the document
 * cannot be bound, the Scroll stays published and readable but unmapped, and the job's outcomes say
 * why so the operator can see the gap.
 */
async function admitCoverage(tx: Transaction<Database>, jobId: string, publication: VerifiedPublication) {
  const outcome = await inAdmissionTransaction(tx, (admission) =>
    admitRecipeCoverage(coverageHeadPorts, admission, publication.recipe, {
      assetId: publication.assetId,
      assetRevision: publication.revision,
    }),
  );
  if (outcome.kind === 'not_admitted') await recordGap(tx, jobId, `coverage_${outcome.code}`);
}

/**
 * Unexported: attribution and coverage have no generic admission/read/backfill API. Only a newly
 * closed writer in completeWriterPublication below reaches this function, after the exact job is
 * published, and everything it writes shares that transaction. A Scroll that cannot be attributed
 * still publishes; the job's outcomes record `attribution_unverified` or `attribution_conflict`.
 */
async function projectNewPublication(
  tx: Transaction<Database>,
  jobId: string,
  writerRunId: string,
  generation: number,
  attempts: readonly ProductionAttemptAccounting[],
): Promise<void> {
  const publication = await verifyPublication(tx, jobId, writerRunId, generation, attempts);
  if (publication === undefined) return recordGap(tx, jobId, 'attribution_unverified');
  if (!(await attributeTopic(tx, publication))) return recordGap(tx, jobId, 'attribution_conflict');
  await admitCoverage(tx, jobId, publication);
}

/**
 * Private producer completion path, not an attribution port. Requires the live production scope,
 * locked writer-stage job and actual successful harness closure. Publication, topic attribution and
 * coverage share that transaction: any failure rolls the closure and domain writes back together. No
 * network, arbitrary reasoning SQL, caller-supplied closure proof or historical reconciliation.
 *
 * `attribution: 'none'` is a Scroll ordered from code (a hypothetical or a lens): it is published and
 * closed like any other and then gets no topic and no coverage, by design (D-049), so a hypothetical
 * can never grow a real-world planet.
 *
 * `writerRunId` is the run whose answer is stored. The job names it once `publish` has run. Until then it
 * names `namedRunId`, which differs when the answer came from the answer check's repair (D-198): the caller
 * changes the name inside `publish`, so a refusal here (it returns false) leaves the job exactly as it was.
 */
export async function completeWriterPublication(
  scope: ProductionScopeTx,
  harness: ProductionReasoningHarness,
  jobId: string,
  writerRunId: string,
  attribution: 'library' | 'none',
  publish: () => Promise<void>,
  namedRunId: string = writerRunId,
): Promise<boolean> {
  const tx = productionTransactionOf(scope);
  const job = await tx
    .selectFrom('content.scroll_production_runs')
    .select('id')
    .where('id', '=', jobId)
    .where('state', '=', 'writer')
    .where('policy_version', 'in', PRODUCTION_VERSIONS)
    .where('scope_generation', '=', scope.authority.generation)
    .where('writer_run_id', '=', namedRunId)
    .forUpdate()
    .executeTakeFirst();
  if (job === undefined) return false;
  const accounting = await harness.readProductionRunAccounting(scope, writerRunId);
  if (accounting.kind !== 'accounted') return false;
  if ((await harness.closeProductionRun(scope, { runId: writerRunId, state: 'completed' })) !== 'closed') return false;
  await publish();
  if (attribution === 'library')
    await projectNewPublication(tx, jobId, writerRunId, scope.authority.generation, accounting.attempts);
  return true;
}
