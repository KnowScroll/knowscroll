import type { Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { savePictureCheck, type PictureCheck } from './picture-check-store.js';
import { saveSharePicture } from './share-picture-store.js';

/** What a made story keeps beside its document: what was said about its pictures, and the picture its public link shows. */
export interface StoryPictures {
  readonly check: PictureCheck;
  readonly share: Buffer;
}

/** Written in the transaction that stores the revision, so that no made revision is without them. */
export async function saveStoryPictures(
  tx: Transaction<Database>,
  scroll: { readonly assetId: string; readonly revision: number },
  { check, share }: StoryPictures,
): Promise<void> {
  await savePictureCheck(tx, scroll, check);
  await saveSharePicture(tx, scroll, share);
}
