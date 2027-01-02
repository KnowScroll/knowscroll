import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { releasePolicyStore } from './release-policy-store.js';
import { lockAssetForReview } from './review-gate.js';

export interface WithdrawalRequest {
  readonly assetId: string;
  readonly revision: number;
  /** The operator's shell user, `cli:<name>`. */
  readonly withdrawnBy: string;
  /** Says what would happen and changes nothing. */
  readonly dryRun: boolean;
}

export type WithdrawalResult =
  | {
      readonly kind: 'withdrawn' | 'would_withdraw' | 'already_withdrawn';
      readonly assetId: string;
      readonly revision: number;
      readonly title: string;
      readonly format: string;
    }
  | { readonly kind: 'refused'; readonly reason: 'not_found' | 'not_released' | 'not_the_served_revision' };

const storedRevision = (trx: Transaction<Database>, assetId: string, revision: number) =>
  trx
    .selectFrom('content.asset_revisions')
    .select(['title', 'document_version'])
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .executeTakeFirst();

/**
 * Takes a released Scroll of any format down, whoever released it. Only the asset's status changes, which every read already treats as not
 * served: what people read, kept and said about it stays. The approval of its topic is left alone, since a person judged this one Scroll. A
 * withdrawn asset takes no later revision, so a recipe that is to be made again is made and released first.
 */
export function withdrawScroll(db: Kysely<Database>, request: WithdrawalRequest): Promise<WithdrawalResult> {
  const { assetId, revision, withdrawnBy, dryRun } = request;
  return withTransaction(db, 'content.withdraw', async (trx): Promise<WithdrawalResult> => {
    const asset = await lockAssetForReview(trx, assetId);
    const stored = await storedRevision(trx, assetId, revision);
    if (asset?.kind !== 'scroll' || stored === undefined) return { kind: 'refused', reason: 'not_found' };
    if (asset.status === 'held') return { kind: 'refused', reason: 'not_released' };
    if (asset.revision !== revision) return { kind: 'refused', reason: 'not_the_served_revision' };
    const scroll = { assetId, revision, title: stored.title, format: stored.document_version };
    if (asset.status === 'withdrawn') return { kind: 'already_withdrawn', ...scroll };
    if (dryRun) return { kind: 'would_withdraw', ...scroll };
    await trx.updateTable('content.assets').set({ status: 'withdrawn' }).where('id', '=', assetId).execute();
    const topics = await releasePolicyStore.primaryTopics(trx, assetId, revision);
    await releasePolicyStore.recordWithdrawal(trx, {
      assetId,
      revision,
      withdrawnBy,
      topicId: topics.length === 1 ? (topics[0] ?? null) : null,
      approval: 'kept',
    });
    return { kind: 'withdrawn', ...scroll };
  });
}
