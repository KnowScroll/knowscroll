import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { WithPersonalScope } from '../../identity/public.js';
import type { ReadOwnStanding } from '../../access/public.js';
import type { ReadSavedPageMetadata } from '../../content/public.js';
import type { ListSaved } from '../public.js';
export function hydratedSaved(
  withScope: WithPersonalScope,
  metadata: ReadSavedPageMetadata,
  readOwnStanding: ReadOwnStanding,
): ListSaved {
  return async (authority, limit) => {
    const entered = await withScope(authority, async (scope) => {
      const rows = await sql<{
        asset_id: string;
        asset_revision: number;
        saved_at: Date;
      }>`select asset_id,asset_revision,saved_at from experience.saved_items where universe_id=${scope.authority.universeId}::uuid order by saved_at desc,asset_id limit ${Math.max(1, Math.min(100, Math.trunc(limit)))}`.execute(
        transactionOf(scope),
      );
      const refs = rows.rows.map((r) => ({ assetId: r.asset_id, assetRevision: r.asset_revision }));
      const shared = await metadata(scope, refs);
      const hasReels = (await readOwnStanding(scope)).features.reels === 'on';
      return {
        kind: 'read' as const,
        revision: scope.revisionAtEntry,
        // Without Reels a kept Reel is left out and stays kept (D-522).
        items: rows.rows.flatMap((r, i) =>
          shared[i]?.kind === 'reel' && !hasReels
            ? []
            : [
                {
                  assetId: r.asset_id,
                  assetRevision: r.asset_revision,
                  savedAt: new Date(r.saved_at),
                  ...(shared[i] && {
                    metadata: shared[i].metadata,
                    availability: shared[i].availability,
                    currentAssetRevision: shared[i].currentAssetRevision,
                  }),
                },
              ],
        ),
      };
    });
    return entered.kind === 'entered'
      ? entered.value
      : {
          kind: 'refused',
          reason: entered.refusal.kind === 'epoch_changed' ? 'epoch_changed' : 'universe_unavailable',
        };
  };
}
