import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { readerOn } from '../../../infrastructure/postgres/personal-scope.js';
import type { CheckAssetAudience } from '../public.js';

/**
 * Which of these assets may a caller open, read or act on. A Scroll once made for one person's question or one thread's branch
 * (a row of `content.made_to_order_scrolls`) was private to its asker. Nothing makes or lists them any more, so one that is
 * stored is open to nobody; every other asset is as public as it always was.
 */
export function makeCheckAssetAudience(db: Kysely<Database>): CheckAssetAudience {
  return async (on, _authority, assetIds) => {
    if (assetIds.length === 0) return new Set();
    // An ID is the same ID in any letter case; the stored ones are lower case, so compare in lower case.
    const orders = await readerOn(db, on)
      .selectFrom('content.made_to_order_scrolls')
      .select('asset_id')
      .where(
        'asset_id',
        'in',
        assetIds.map((assetId) => assetId.toLowerCase()),
      )
      .execute();
    const ordered = new Set(orders.map((order) => order.asset_id.toLowerCase()));
    return new Set(assetIds.filter((assetId) => !ordered.has(assetId.toLowerCase())));
  };
}
