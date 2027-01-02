import { sql } from 'kysely';

/**
 * SQL: a person can be given this revision. A Scroll has one format, `scroll-document.v4`, and a Reel has one. A row in a format of the past is
 * kept for what it says about that past (its title in someone's history or Keep), but it is never served, never offered and never counted as
 * material to offer (D-536). Every read that lists what there is, or gives a document, asks this next to `notUnderReview`.
 *
 * @param versionColumn the query's column holding the format of the revision, such as `r.document_version`
 */
export const isReadable = (versionColumn: string) =>
  sql<boolean>`${sql.ref(versionColumn)} in ('scroll-document.v4', 'reel-document.v1')`;
