import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import { readProductionGeneration, withTransaction } from '../../../../infrastructure/postgres/index.js';
import { withSessionLock } from '../../../../infrastructure/postgres/session-lock.js';
import { inAdmissionTransaction, makeAdmissionStore } from '../../adapters/postgres-store.js';
import { readLibraryStatus } from '../../adapters/production-state.js';
import type { LockedAsset } from '../../application/ports.js';
import { takeToSend, type LibraryRecipeStatus } from '../../domain/library/serving.js';
import type { EvidencePassage } from '../evidence.js';
import { placeByRecipe, readStoredPublication, type StoredPublication } from '../publication-record.js';
import { productionStore, storyLockOf, type ProductionRow } from '../store.js';
import { storeHeld, takesRevision } from '../store-held.js';
import { scrollOfStory } from '../story-making/story-scroll.js';
import { PICTURE_CHECK_VERSION } from '../story/index.js';
import { subjectOf, type ProductionSubject } from '../subject.js';
import type { RoleReceipt } from '../types.js';
import { checkCarriedStory, readCarriedStory, runOfCarried, type CarriedStory } from './carried-story.js';

/** What the topic of a carried story rests on: an operator of this world put it in for this recipe. */
const ATTRIBUTION_VERSION = 'carried-scroll-brief-taxonomy.v1';

export interface CarryStoryRequest {
  /** The content of the file, not yet checked. */
  readonly file: unknown;
  /** Who carries it in, as the review gate names people: `cli:<name>`. */
  readonly carriedBy: string;
  /** Does everything and keeps nothing. */
  readonly dryRun: boolean;
  /** Takes a story although its making doubted a picture. */
  readonly withDoubts: boolean;
}

interface CarriedPlace {
  readonly recipe: string;
  readonly take: number;
  readonly assetId: string;
  readonly revision: number;
}
export type CarryStoryResult =
  | ({ readonly outcome: 'carried' | 'would_carry'; readonly doubts: readonly string[] } & CarriedPlace)
  /** The same story was carried in before; `recipeState` says what became of the recipe since. */
  | ({ readonly outcome: 'already_carried'; readonly recipeState: string } & CarriedPlace)
  | { readonly outcome: 'refused'; readonly codes: readonly string[] };

/** Ends the transaction so that nothing of it stays, and brings its result out. */
class NothingKept extends Error {
  constructor(readonly result: CarryStoryResult) {
    super('nothing of this transaction is kept');
    this.name = 'NothingKept';
  }
}
const refuse = (...codes: readonly string[]): never => {
  throw new NothingKept({ outcome: 'refused', codes: [...new Set(codes)] });
};

/** The take a carried story becomes. A recipe that has a story, or one on its way, takes none. */
function takeFor(standing: LibraryRecipeStatus): number {
  switch (standing.state) {
    case 'published':
      return refuse('recipe_has_story');
    case 'held':
      return refuse('recipe_waits_for_review');
    case 'running':
      return refuse('recipe_in_production');
    case 'stopped':
      return refuse(standing.stoppedBy ?? 'recipe_stopped');
    case 'not_started':
    case 'retryable':
      return takeToSend(standing.state, standing.latestTake) ?? refuse('recipe_stopped');
  }
}

const refusalOfAsset = (asset: LockedAsset): string =>
  asset.kind === 'present' && asset.status === 'withdrawn' ? 'asset_withdrawn' : 'asset_conflict';

const Carried = z.tuple([
  z.object({ role: z.literal('operator'), kind: z.literal('carried'), by: z.string().min(1) }),
  z.object({ role: z.literal('checks'), kind: z.literal('published') }),
]);
/** The row and the evidence both say that it was carried in, and neither says that anything here made it. */
const saysCarried = ({ production, outcomes }: StoredPublication): boolean =>
  production.kind === 'carried' && Carried.safeParse(outcomes).success;

/**
 * Carries a finished story from a file into this world, held for review (D-538). It passes the checks a story passes that is made here, by the
 * same code, and is stored by the same code under the same locks: the recipe's session lock, then the job's row, then the asset. It asks no
 * model and reads no page. All of it is one transaction; a refusal and a dry run leave nothing behind.
 */
export function makeCarryStory(db: Kysely<Database>) {
  const jobs = productionStore(db);
  const admission = makeAdmissionStore(db);

  /** The job of the next take, as a job stands when its story is made: with its research, and named by the story's own run. */
  async function openJob(tx: Transaction<Database>, story: CarriedStory, assetId: string, take: number) {
    const runId = runOfCarried(story);
    const generation = await readProductionGeneration(tx);
    const created = await jobs.create(tx, story.recipe.key, assetId, generation, take);
    if (created.kind !== 'job' || !created.created) return refuse('take_refused');
    await jobs.research(tx, created.row.id, story.pages);
    await jobs.useWriterRun(tx, created.row.id, runId);
    return { ...created.row, writer_run_id: runId };
  }

  async function store(
    tx: Transaction<Database>,
    request: CarryStoryRequest,
    { story, subject, passages }: Checked,
    job: ProductionRow,
  ): Promise<void> {
    const { assetId, explanationUnitId } = subject.identity;
    const { told, verdicts } = story.finished;
    const receipt: RoleReceipt = { role: 'operator', kind: 'carried', by: request.carriedBy };
    await inAdmissionTransaction(tx, async (admissionTx) => {
      const asset = await admission.lockAsset(admissionTx, assetId);
      if (!takesRevision(asset, job.target_revision)) return refuse(refusalOfAsset(asset));
      const compiled = scrollOfStory(
        { assetId, revision: job.target_revision, explanationUnitId },
        story.finished,
        { passages, pages: story.pages },
        { kind: 'carried', ...story.made },
      );
      if (compiled.kind === 'refused') return refuse(...compiled.issues.map(({ code, path }) => `${code}:${path}`));
      await storeHeld({ admission, jobs }, tx, admissionTx, {
        job,
        assetId,
        createsAsset: asset.kind === 'absent',
        receipts: [receipt],
        authored: { plan: told.plan, story: told.story },
        compiled,
        pictures: {
          check: { checker: PICTURE_CHECK_VERSION, verdicts },
          share: Buffer.from(story.share, 'base64'),
        },
      });
    });
    const stored = await readStoredPublication(tx, {
      id: job.id,
      writerRunId: job.writer_run_id,
      generation: job.scope_generation,
    });
    if (stored === undefined || !saysCarried(stored)) return refuse('attribution_unverified');
    // A story made here is kept without its topic, because it was paid for. A file can be put right and carried again.
    const gap = await placeByRecipe(tx, stored, ATTRIBUTION_VERSION);
    if (gap !== undefined) return refuse(gap);
  }

  async function carry(
    tx: Transaction<Database>,
    request: CarryStoryRequest,
    checked: Checked,
  ): Promise<CarryStoryResult> {
    const { story, subject } = checked;
    const { assetId } = subject.identity;
    const [standing] = await readLibraryStatus(tx, [subject.key]);
    if (standing === undefined) return refuse('unknown_recipe');
    const before = await jobs.ofWriterRun(tx, runOfCarried(story));
    if (before !== undefined)
      return {
        outcome: 'already_carried',
        recipe: subject.key,
        take: before.take,
        assetId,
        revision: before.target_revision,
        recipeState: standing.state,
      };
    const job = await openJob(tx, story, assetId, takeFor(standing));
    await store(tx, request, checked, job);
    return {
      outcome: request.dryRun ? 'would_carry' : 'carried',
      recipe: subject.key,
      take: job.take,
      assetId,
      revision: job.target_revision,
      doubts: checked.doubts,
    };
  }

  return async (request: CarryStoryRequest): Promise<CarryStoryResult> => {
    const read = readCarriedStory(request.file);
    if (read.kind === 'refused') return { outcome: 'refused', codes: read.codes };
    const { story } = read;
    const subject = await subjectOf(db, story.recipe.key);
    if (subject === undefined) return { outcome: 'refused', codes: ['unknown_recipe'] };
    const check = checkCarriedStory(story, subject, request);
    if (check.kind === 'refused') return { outcome: 'refused', codes: check.codes };
    const inOne = () =>
      withTransaction(db, 'content.carry-story', async (tx) => {
        const result = await carry(tx, request, { story, subject, ...check });
        if (request.dryRun) throw new NothingKept(result);
        return result;
      }).catch((error: unknown) => {
        if (error instanceof NothingKept) return error.result;
        throw error;
      });
    const result = await withSessionLock(db, storyLockOf(subject.key), inOne);
    return result ?? { outcome: 'refused', codes: ['recipe_in_production'] };
  };
}

interface Checked {
  readonly story: CarriedStory;
  readonly subject: ProductionSubject;
  readonly passages: readonly EvidencePassage[];
  readonly doubts: readonly string[];
}
