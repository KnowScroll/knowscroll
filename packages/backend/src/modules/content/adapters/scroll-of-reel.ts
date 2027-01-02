import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { FindScrollOfReel } from '../public.js';
import { isReadable } from './readable-sql.js';

/** The same sibling the feed names for a Reel: the first admitted Scroll of its explanation unit that can be read, at its current revision. */
export const findScrollOfReel: FindScrollOfReel = async (scope, reelId) => {
  const { rows } = await sql<{ asset_id: string }>`select scroll.id as asset_id
    from content.assets reel
    join content.asset_revisions of_reel on of_reel.asset_id = reel.id and of_reel.revision = reel.revision
    join content.asset_revisions of_scroll on of_scroll.explanation_unit_id = of_reel.explanation_unit_id
    join content.assets scroll on scroll.id = of_scroll.asset_id and scroll.revision = of_scroll.revision
    where reel.id = ${reelId}::uuid and reel.kind = 'reel' and reel.status = 'admitted'
      and scroll.kind = 'scroll' and scroll.status = 'admitted' and ${isReadable('of_scroll.document_version')}
    order by scroll.id limit 1`.execute(transactionOf(scope));
  return rows[0]?.asset_id;
};
