import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { SharePictures } from '../public/sharing.js';

export async function saveSharePicture(
  tx: Transaction<Database>,
  scroll: { readonly assetId: string; readonly revision: number },
  jpeg: Buffer,
): Promise<void> {
  await tx
    .insertInto('content.share_pictures')
    .values({ asset_id: scroll.assetId, revision: scroll.revision, jpeg })
    .execute();
}

export function makeSharePictures(db: Kysely<Database>): SharePictures {
  return {
    async has({ assetId, assetRevision }) {
      const row = await db
        .selectFrom('content.share_pictures')
        .select('revision')
        .where('asset_id', '=', assetId)
        .where('revision', '=', assetRevision)
        .executeTakeFirst();
      return row !== undefined;
    },
    async read({ assetId, assetRevision }) {
      const row = await db
        .selectFrom('content.share_pictures')
        .select('jpeg')
        .where('asset_id', '=', assetId)
        .where('revision', '=', assetRevision)
        .executeTakeFirst();
      return row?.jpeg ?? null;
    },
  };
}
