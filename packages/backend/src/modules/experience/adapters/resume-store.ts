import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { Opening, ResumePorts } from '../application/read-resume.js';

/**
 * The caller's own activated Scroll exposures at their current epoch, newest first. One row per
 * opening, so the same Scroll may appear twice; the use case stops at the first that answers. An opening made while
 * recording was paused is not here (D-284), so reading while paused leaves no prompt to continue.
 */
export const readRecentOpenings: ResumePorts['readRecentOpenings'] = async (scope, query) => {
  const since = new Date(Date.now() - query.days * 86_400_000);
  const rows = await transactionOf(scope)
    .selectFrom('experience.exposures')
    .select(['asset_id', 'asset_revision', 'capabilities'])
    .where('universe_id', '=', scope.authority.universeId)
    .where('privacy_epoch', '=', scope.authority.privacyEpoch)
    .where('kind', '=', 'scroll')
    .where('made_while_paused', '=', false)
    .where('activated_at', '>=', since)
    .orderBy('activated_at', 'desc')
    .orderBy('id', 'desc')
    .limit(query.limit)
    .execute();
  return rows.map((row) => ({
    source: { assetId: row.asset_id, assetRevision: row.asset_revision },
    capabilities: row.capabilities as Opening['capabilities'],
  }));
};
