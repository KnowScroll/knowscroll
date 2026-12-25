import { sql } from 'kysely';
import type { ReadNextLinks } from '../public.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';

/**
 * SQL, the `from` of every read that follows a continuity link: a link `l` that is active, from an admitted asset `a` to an admitted
 * asset `b`. A caller adds which sources and directions it wants, and never repeats what makes a link usable.
 */
export const usableLinks = sql`content.continuity_links l join content.assets a on a.id=l.source_asset_id and a.status='admitted' join content.assets b on b.id=l.target_asset_id and b.status='admitted' and l.active`;

/** The usable `next` link of each of these exact revisions, in one statement and in no order; the table allows one for each. */
export const readNextLinks: ReadNextLinks = async (scope, sources) => {
  if (sources.length === 0) return [];
  const { rows } = await sql<{
    sourceId: string;
    sourceRevision: number;
    targetId: string;
    targetRevision: number;
  }>`select l.source_asset_id as "sourceId",l.source_asset_revision as "sourceRevision",l.target_asset_id as "targetId",l.target_asset_revision as "targetRevision"
    from ${usableLinks}
    where l.direction='next' and (l.source_asset_id,l.source_asset_revision) in (
      select x."assetId",x."assetRevision" from jsonb_to_recordset(${JSON.stringify(sources)}::jsonb) as x("assetId" uuid,"assetRevision" integer))`.execute(
    transactionOf(scope),
  );
  return rows.map((row) => ({
    source: { assetId: row.sourceId, assetRevision: row.sourceRevision },
    target: { assetId: row.targetId, assetRevision: row.targetRevision },
  }));
};
