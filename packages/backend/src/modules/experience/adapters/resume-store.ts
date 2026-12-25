import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { NextPart, ResumePorts } from '../application/read-resume.js';

/**
 * The next Part after each of the caller's newest Scroll openings, in one statement. The openings are their own activated
 * exposures at their current epoch, newest first, one row for each, so the same Scroll may appear twice; the use case
 * stops at the first that answers. An opening made while recording was paused is not here (D-284), so reading while paused
 * leaves no prompt to continue.
 *
 * The next Part is the `next` link `readContinuations` would give: active, between two admitted assets. The table allows one
 * for each revision, and only a series step.
 */
export const readNextParts: ResumePorts['readNextParts'] = async (scope, query) => {
  const since = new Date(Date.now() - query.days * 86_400_000);
  const rows = await transactionOf(scope)
    .with('opening', (db) =>
      db
        .selectFrom('experience.exposures')
        .select(['id', 'asset_id', 'asset_revision', 'capabilities', 'activated_at'])
        .where('universe_id', '=', scope.authority.universeId)
        .where('privacy_epoch', '=', scope.authority.privacyEpoch)
        .where('kind', '=', 'scroll')
        .where('made_while_paused', '=', false)
        .where('activated_at', '>=', since)
        .orderBy('activated_at', 'desc')
        .orderBy('id', 'desc')
        .limit(query.limit),
    )
    .selectFrom('opening')
    .innerJoin('content.continuity_links as link', (join) =>
      join
        .onRef('link.source_asset_id', '=', 'opening.asset_id')
        .onRef('link.source_asset_revision', '=', 'opening.asset_revision')
        .on('link.direction', '=', 'next')
        .on('link.active', '=', true),
    )
    .innerJoin('content.assets as source', 'source.id', 'link.source_asset_id')
    .innerJoin('content.assets as target', 'target.id', 'link.target_asset_id')
    .select(['opening.capabilities', 'link.target_asset_id', 'link.target_asset_revision'])
    .where('source.status', '=', 'admitted')
    .where('target.status', '=', 'admitted')
    .orderBy('opening.activated_at', 'desc')
    .orderBy('opening.id', 'desc')
    .execute();
  return rows.map((row) => ({
    target: { assetId: row.target_asset_id, assetRevision: row.target_asset_revision },
    capabilities: row.capabilities as NextPart['capabilities'],
  }));
};
