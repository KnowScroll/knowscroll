import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { Verdict } from '../production/story/index.js';

const Verdicts = z.record(z.string(), Verdict);

/**
 * What the making said about each of its own pictures, by paragraph. It is shown to whoever reviews the Scroll. Where the pictures are in doubt no
 * policy releases the Scroll, only a person (`domain/release-policy.ts`).
 */
export interface PictureCheck {
  readonly checker: string;
  readonly verdicts: z.infer<typeof Verdicts>;
}

/** Written once, in the transaction that stores the revision. */
export async function savePictureCheck(
  tx: Transaction<Database>,
  scroll: { readonly assetId: string; readonly revision: number },
  { checker, verdicts }: PictureCheck,
): Promise<void> {
  await tx
    .insertInto('content.picture_checks')
    .values({
      asset_id: scroll.assetId,
      revision: scroll.revision,
      checker_version: checker,
      verdicts: JSON.stringify(verdicts),
    })
    .execute();
}

export async function readPictureCheck(
  db: Kysely<Database>,
  assetId: string,
  revision: number,
): Promise<PictureCheck | null> {
  const row = await db
    .selectFrom('content.picture_checks')
    .select(['checker_version', 'verdicts'])
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .executeTakeFirst();
  if (row === undefined) return null;
  const verdicts = Verdicts.safeParse(row.verdicts);
  return verdicts.success ? { checker: row.checker_version, verdicts: verdicts.data } : null;
}
