import type { Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { AdmissionStore } from '../adapters/postgres-store.js';
import { saveStoryPictures, type StoryPictures } from '../adapters/story-pictures.js';
import type { AdmissionTx, CompileOutcome, LockedAsset } from '../application/ports.js';
import type { ProductionRow, productionStore } from './store.js';
import type { RoleReceipt } from './types.js';

/** The receipt code a job records when its Scroll was stored: it is held for the operator review gate, and served to nobody before (D-138). */
const HELD_FOR_REVIEW_CODE = 'held_for_review';

/** Whether the asset, as it is under its lock, can take this revision: it is a Scroll that is not withdrawn, and the revision is its next. */
export const takesRevision = (asset: LockedAsset, revision: number): boolean =>
  asset.kind === 'absent'
    ? revision === 1
    : asset.assetKind === 'scroll' && asset.status !== 'withdrawn' && asset.latestRevision === revision - 1;

/** A story that passed every check, with the job it belongs to. */
export interface StoryToHold {
  readonly job: Pick<ProductionRow, 'id' | 'target_revision'>;
  readonly assetId: string;
  readonly createsAsset: boolean;
  readonly receipts: readonly RoleReceipt[];
  readonly authored: unknown;
  readonly compiled: Extract<CompileOutcome, { kind: 'compiled' }>;
  /** What was seen in its pictures: the review and the release policy read it, so no story is stored without it. */
  readonly pictures: StoryPictures;
}

/**
 * Stores the revision held for review, with its evidence and its pictures, and ends its job as published. The caller holds the asset's lock and
 * gives the story its topic and coverage in the same transaction.
 */
export async function storeHeld(
  stores: { readonly admission: AdmissionStore; readonly jobs: ReturnType<typeof productionStore> },
  tx: Transaction<Database>,
  admissionTx: AdmissionTx,
  { job, assetId, createsAsset, receipts, authored, compiled, pictures }: StoryToHold,
): Promise<void> {
  const scroll = { assetId, revision: job.target_revision };
  await stores.admission.storeRevision(admissionTx, {
    ...scroll,
    provenanceKind: 'generated',
    compiled,
    createsAsset,
    held: true,
  });
  await saveStoryPictures(tx, scroll, pictures);
  await stores.jobs.finish(
    tx,
    job.id,
    'writer',
    'published',
    [...receipts, { role: 'checks', kind: 'published', code: HELD_FOR_REVIEW_CODE }],
    scroll,
    { authored, claims: compiled.provenance['claims'] },
  );
}
