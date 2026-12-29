import { sql, type Transaction } from 'kysely';
import { ScrollEvidence } from '@knowscroll/scroll-model/internal';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { coverageHeadPorts } from '../adapters/coverage-store.js';
import { inAdmissionTransaction } from '../adapters/postgres-store.js';
import { readStoredScroll } from '../adapters/stored-scroll.js';
import { makeStoredRecipes } from '../adapters/stored-recipes.js';
import { attributePrimaryTopic } from '../adapters/topic-attribution.js';
import { admitRecipeCoverage } from '../application/admit-recipe-coverage.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import type { BookRecipe } from '../domain/library/generated.js';
import { SCROLL_PRODUCTION_V4_VERSION } from './topics.js';

/** The job that stored a story, as it names itself. */
export interface StoringJob {
  readonly id: string;
  readonly writerRunId: string;
  readonly generation: number;
}

/** What publication needs of the recipe a job ran: its identity, its planet and its angles. From the plan or from `content.recipes`. */
type PublicationRecipe = Pick<
  BookRecipe,
  'key' | 'assetId' | 'explanationUnitId' | 'topicId' | 'facetId' | 'supportingFacetId'
>;

/** A stored story whose job, recipe, document and evidence agree. Who made it is still to be proven, by whoever stored it. */
export interface StoredPublication {
  readonly recipe: PublicationRecipe;
  readonly assetId: string;
  readonly revision: number;
  readonly production: ScrollEvidence['production'];
  /** The receipts of the job, as they are stored. */
  readonly outcomes: unknown;
}

async function readPublishedRevision(tx: Transaction<Database>, { id, writerRunId, generation }: StoringJob) {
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
    .where('job.id', '=', id)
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

/** The recipe a job's key names: the plan's, or the stored one (even a retired one: its Scroll still belongs to its planet). */
async function recipeOfJob(tx: Transaction<Database>, key: string): Promise<PublicationRecipe | undefined> {
  return codeRecipeOf(key) ?? (await makeStoredRecipes(tx).get(key));
}

/** The story that a job stored, at the revision it targeted, when everything stored about it is its recipe's; otherwise `undefined`. */
export async function readStoredPublication(
  tx: Transaction<Database>,
  job: StoringJob,
): Promise<StoredPublication | undefined> {
  const row = await readPublishedRevision(tx, job);
  if (row === undefined || !row.claims_present || !row.writer_output_present) return undefined;
  const recipe = await recipeOfJob(tx, row.topic);
  const document = readStoredScroll(row.document);
  const evidence = ScrollEvidence.safeParse(row.provenance).data;
  if (
    recipe === undefined ||
    document === undefined ||
    evidence === undefined ||
    row.asset_id !== recipe.assetId ||
    row.revision !== row.target_revision ||
    row.explanation_unit_id !== recipe.explanationUnitId ||
    row.document_version !== document.schemaVersion ||
    evidence.schemaVersion !== row.provenance_version ||
    document.assetId !== row.asset_id ||
    document.revision !== row.revision ||
    document.explanationUnitId !== row.explanation_unit_id ||
    document.integrity.sha256 !== row.document_sha256 ||
    evidence.assetId !== row.asset_id ||
    evidence.revision !== row.revision ||
    evidence.documentSha256 !== row.document_sha256
  )
    return undefined;
  return {
    recipe,
    assetId: row.asset_id,
    revision: row.revision,
    production: evidence.production,
    outcomes: row.outcomes,
  };
}

/**
 * Gives a proven story its recipe's planet as its single primary topic, and its facet coverage, both decided by code from the recipe (D-033).
 * `basis` is what the attribution rests on. Returns the code of what it could not give, for the caller to record or to refuse.
 */
export async function placeByRecipe(
  tx: Transaction<Database>,
  { recipe, assetId, revision }: StoredPublication,
  basis: string,
): Promise<string | undefined> {
  if (!(await attributePrimaryTopic(tx, { assetId, revision, topicId: recipe.topicId, version: basis })))
    return 'attribution_conflict';
  const outcome = await inAdmissionTransaction(tx, (admission) =>
    admitRecipeCoverage(coverageHeadPorts, admission, recipe, { assetId, assetRevision: revision }),
  );
  return outcome.kind === 'not_admitted' ? `coverage_${outcome.code}` : undefined;
}
