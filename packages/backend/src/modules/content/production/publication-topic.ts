import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { SCROLL_SCHEMA, type Scroll } from '@knowscroll/scroll-model';
import { ScrollEvidence } from '@knowscroll/scroll-model/internal';
import { MINIMAX_MODELS } from '../../../infrastructure/config/index.js';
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
import { attributePrimaryTopic } from '../adapters/topic-attribution.js';
import { admitRecipeCoverage } from '../application/admit-recipe-coverage.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import type { BookRecipe } from '../domain/library/generated.js';
import { SCROLL_PRODUCTION_V4_VERSION } from './topics.js';
import { STORY_PLAN_VERSION } from './story/index.js';

const ATTRIBUTION_VERSION = 'published-scroll-brief-taxonomy.v1';
/** The one question the run of the plan sent, with its answer (`primary.2` is a second try after one that sent nothing). An attempt of any other provider or model never proves a lineage. */
const AttemptIdentity = z.object({
  attemptId: z.uuid(),
  step: z.string().regex(/^primary(\.[1-9])?$/),
  state: z.enum(['succeeded', 'reconciled']),
  provider: z.literal('minimax'),
  model: z.enum(MINIMAX_MODELS),
});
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
    .where('job.policy_version', '=', SCROLL_PRODUCTION_V4_VERSION)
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

/** What a stored Scroll and its evidence say about who made it, or `undefined` when one of them is not what it should be. */
function storedLineage(
  row: PublishedRevisionRow,
): { readonly document: Scroll; readonly evidence: ScrollEvidence; readonly production: PlanRun } | undefined {
  const document = readStoredScroll(row.document);
  const evidence = ScrollEvidence.safeParse(row.provenance).data;
  if (document?.schemaVersion !== SCROLL_SCHEMA || evidence?.production.kind !== 'model') return undefined;
  // A story is made in many runs. The one the job names is its plan's, and the plan is the first step of the record.
  const { runId, steps } = evidence.production;
  const [plan] = steps;
  return plan === undefined ? undefined : { document, evidence, production: { runId, ...plan } };
}

interface PlanRun {
  readonly runId: string;
  readonly model: string;
  readonly attemptId: string;
  readonly version: string;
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
  const { document, evidence, production } = stored;
  if (
    row.document_version !== document.schemaVersion ||
    evidence.schemaVersion !== row.provenance_version ||
    document.assetId !== row.asset_id ||
    document.revision !== row.revision ||
    document.explanationUnitId !== row.explanation_unit_id ||
    document.integrity.sha256 !== row.document_sha256 ||
    evidence.assetId !== row.asset_id ||
    evidence.revision !== row.revision ||
    evidence.documentSha256 !== row.document_sha256 ||
    production.runId !== writerRunId ||
    production.version !== STORY_PLAN_VERSION
  )
    return undefined;
  return { recipe, production };
}

/** The job's single writer receipt names exactly the sent attempt the harness accounted, and so does the record of the Scroll. */
function matchesWriterAttempt(
  outcomes: unknown,
  attempts: readonly ProductionAttemptAccounting[],
  production: Pick<PlanRun, 'model' | 'attemptId'>,
): boolean {
  const one = z.tuple([AttemptIdentity]);
  const sent = one.safeParse(attempts.filter(isSentAttempt)).data;
  const receipts = z.array(z.unknown()).safeParse(outcomes).data ?? [];
  const writers = receipts.filter((outcome) => z.object({ role: z.literal('writer') }).safeParse(outcome).success);
  const receipt = WriterReceipt.safeParse(writers[0]).data;
  const recorded = one.safeParse(receipt?.attempts.filter(isSentAttempt)).data;
  if (sent === undefined || receipt === undefined || recorded === undefined || writers.length !== 1) return false;
  const [{ attemptId, model }] = sent;
  return (
    attemptId === production.attemptId &&
    attemptId === receipt.attemptId &&
    model === production.model &&
    JSON.stringify(recorded) === JSON.stringify(sent)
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
  if (recipe === undefined || !matchesWriterAttempt(row.outcomes, attempts, recipe.production)) return undefined;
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
 * `writerRunId` is the run whose answer is stored. The job names it once `publish` has run. Until then it
 * names `namedRunId`, which differs when the plan that was followed had to be mended in a later run: the caller
 * changes the name inside `publish`, so a refusal here (it returns false) leaves the job exactly as it was.
 */
export async function completeWriterPublication(
  scope: ProductionScopeTx,
  harness: ProductionReasoningHarness,
  jobId: string,
  writerRunId: string,
  publish: () => Promise<void>,
  namedRunId: string = writerRunId,
): Promise<boolean> {
  const tx = productionTransactionOf(scope);
  const job = await tx
    .selectFrom('content.scroll_production_runs')
    .select('id')
    .where('id', '=', jobId)
    .where('state', '=', 'writer')
    .where('policy_version', '=', SCROLL_PRODUCTION_V4_VERSION)
    .where('scope_generation', '=', scope.authority.generation)
    .where('writer_run_id', '=', namedRunId)
    .forUpdate()
    .executeTakeFirst();
  if (job === undefined) return false;
  const accounting = await harness.readProductionRunAccounting(scope, writerRunId);
  if (accounting.kind !== 'accounted') return false;
  if ((await harness.closeProductionRun(scope, { runId: writerRunId, state: 'completed' })) !== 'closed') return false;
  await publish();
  await projectNewPublication(tx, jobId, writerRunId, scope.authority.generation, accounting.attempts);
  return true;
}
