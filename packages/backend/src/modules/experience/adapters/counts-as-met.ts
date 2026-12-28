import { SCROLL_SCHEMA } from '@knowscroll/scroll-model';
import { sql } from 'kysely';

/**
 * SQL: opening this revision still says that the person has met its explanation (D-529). False only for an opening of an older format whose Scroll
 * is served as a `scroll-document.v4` now: the subject is told anew there, so everyone gets it once, whoever read the old one. Everything
 * else counts as it did: a corrected v4, a Reel, and an old Scroll that nothing replaced.
 *
 * Only for "has this explanation been met". What the person read is history and stays: their reading, their planets and the facets they know.
 *
 * @param assetColumn the query's column holding the opened asset, such as `l.asset_id`
 * @param revisionColumn the query's column holding the opened revision, such as `l.asset_revision`
 */
export const countsAsMet = (assetColumn: string, revisionColumn: string) =>
  sql`not exists (select 1 from content.assets served
    join content.asset_revisions told on told.asset_id = served.id and told.revision = served.revision
    join content.asset_revisions opened on opened.asset_id = served.id and opened.revision = ${sql.ref(revisionColumn)}
    where served.id = ${sql.ref(assetColumn)} and told.document_version = ${SCROLL_SCHEMA}
      and opened.document_version <> ${SCROLL_SCHEMA})`;
