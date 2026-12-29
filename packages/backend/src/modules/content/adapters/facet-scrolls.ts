import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { splitFacetScrolls, type ReleasedFacetScroll } from '../domain/library/facet-scrolls.js';
import type { ReadReleasedFacetScrolls } from '../public.js';
import { isReadable } from './readable-sql.js';

/**
 * The released Scrolls mapped to one facet, split by what a reader read (see `ReadReleasedFacetScrolls`). A Scroll is released when
 * its asset is `admitted` and the revision the asset points at has active coverage binding the facet: the same test the gap loop's
 * `readReleasedCoverage` makes, so a Scroll held for an operator's read or withdrawn is never listed and never makes `hasUnread`.
 * Reads shared tables in the caller's transaction; nothing personal is read, written or recorded. The rows read are the facet's own
 * released Scrolls, which the library's plan keeps to a handful, so the read has no cut-off that could hide an unread one.
 */
export const readReleasedFacetScrolls: ReadReleasedFacetScrolls = async (scope, query) => {
  const rows = await sql<{ asset_id: string; unit: string; title: string; meaning_sha256: string }>`
    select b.asset_id, r.explanation_unit_id as unit, r.title, bind->>'meaningSha256' as meaning_sha256
    from content.region_bindings b
    join content.assets a on a.id = b.asset_id and a.revision = b.asset_revision and a.status = 'admitted' and a.kind = 'scroll'
    join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision and ${isReadable('r.document_version')}
    join content.coverage_revisions c on c.asset_id = b.asset_id and c.asset_revision = b.asset_revision and c.revision = b.head_revision
    cross join lateral jsonb_array_elements(c.mapping->'bindings') bind
    where b.topic_id = ${query.topicId} and b.facet_id = ${query.facetId}
      and bind->>'topicId' = b.topic_id and bind->>'facetId' = b.facet_id
    order by a.created_at, a.id`.execute(transactionOf(scope));
  const released = rows.rows.map((row): ReleasedFacetScroll => ({
    assetId: row.asset_id,
    explanationUnitId: row.unit,
    title: row.title,
    meaningSha256: row.meaning_sha256,
  }));
  return splitFacetScrolls(released, query.readUnits, (meaning) =>
    query.catalogue.acceptsMeaning(query.topicId, query.facetId, meaning),
  );
};
