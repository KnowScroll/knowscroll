import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { SCROLL_FORMATS } from '../public.js';

/**
 * Retirement (D-435, D-526). A revision is retired when the asset's current revision is a later one in a newer format, and that format is a
 * document v3 or a `scroll-document.v4`: a v3 retires v1 and v2, a v4 retires v1, v2 and v3. A retired revision is served to no one, whoever
 * pinned it. An earlier revision in the same format is not retired: it is a correction's predecessor, and stays readable for a person who
 * opened it before the correction, as D-129 has it. The rule is derived from rows that already exist (the asset's current revision pointer
 * and the formats of the two revisions), so there is no table and no flag to keep in step: releasing a revision retires the ones before it
 * in the same statement that moves the pointer, and no later write can bring one back. A revision a review gate still holds is not current,
 * so it retires nothing.
 */

/** The format from which a newer one retires every older one. A v2 does not: a v1 stood in for a client that could not read it (D-129). */
const FIRST_RETIRING_FORMAT = SCROLL_FORMATS.indexOf('scroll-document.v3');

/** `(newer, older)` for every pair of formats in which the newer retires the older. A Reel's document version is in no pair. */
const RETIRES: RawBuilder<unknown> = sql.join(
  SCROLL_FORMATS.flatMap((newer, rank) =>
    rank < FIRST_RETIRING_FORMAT
      ? []
      : SCROLL_FORMATS.slice(0, rank).map((older) => sql`(${newer}::text, ${older}::text)`),
  ),
);

/**
 * SQL: the revision is not retired. True for a current revision, for an earlier one in the format of the current one, for every revision of
 * an asset whose current revision is a v1 or a v2 and for one whose asset has no current revision row. A read that takes an exact asset and
 * revision from its caller applies it next to `notUnderReview`.
 *
 * @param assetColumn the query's column holding the asset id, such as `r.asset_id`
 * @param revisionColumn the query's column holding the revision, such as `r.revision`
 */
export const notRetired = (assetColumn: string, revisionColumn: string) =>
  sql`not exists (select 1 from content.assets head
    join content.asset_revisions head_revision on head_revision.asset_id = head.id and head_revision.revision = head.revision
    join content.asset_revisions own on own.asset_id = head.id and own.revision = ${sql.ref(revisionColumn)}
    where head.id = ${sql.ref(assetColumn)} and head.revision > ${sql.ref(revisionColumn)}
      and (head_revision.document_version, own.document_version) in (${RETIRES}))`;

/**
 * Whether a revision is retired, for a read that has no query of its own to put `notRetired` in. A revision that does not exist is not retired
 * (the caller finds it absent in its own way).
 */
export async function isRetiredRevision(
  db: Kysely<Database> | Transaction<Database>,
  assetId: string,
  revision: number,
): Promise<boolean> {
  const { rows } = await sql<{ retired: boolean }>`select not (${notRetired('r.asset_id', 'r.revision')}) as retired
    from content.asset_revisions r
    where r.asset_id = ${assetId}::uuid and r.revision = ${revision}::integer`.execute(db);
  return rows[0]?.retired === true;
}
