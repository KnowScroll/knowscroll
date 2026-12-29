import { sql } from 'kysely';
import type { ContinuityLink, EncounterRef } from '../domain/discovery.js';
import type { ReadNextLinks } from '../public.js';
import { isReadable } from './readable-sql.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';

/**
 * SQL, the `from` of every read that follows a continuity link: a link `l` that is active, from an admitted asset `a` to an admitted
 * asset `b`, whose revision a person can be given. A caller adds which sources and directions it wants, and never repeats what makes a link usable.
 */
export const usableLinks = sql`content.continuity_links l join content.assets a on a.id=l.source_asset_id and a.status='admitted' join content.assets b on b.id=l.target_asset_id and b.status='admitted' and l.active
  join content.asset_revisions led on led.asset_id=l.target_asset_id and led.revision=l.target_asset_revision and ${isReadable('led.document_version')}`;

/**
 * SQL: the exact revision whose place in a series the row `r` of an asset `a` has. A Scroll has its own. A Reel is never written into a series: it
 * tells the Scroll it was made from, so it is the same Part (D-528), and the two are one explanation unit. The lowest asset id, as for siblings.
 */
export const partOfRow = sql`(select part.asset_id, part.asset_revision from (
    select r.asset_id, r.revision as asset_revision where a.kind='scroll'
    union all
    (select twin.asset_id, twin.revision from content.asset_revisions twin
      join content.assets told on told.id=twin.asset_id and told.revision=twin.revision and told.kind='scroll' and told.status='admitted'
      where a.kind='reel' and twin.explanation_unit_id=r.explanation_unit_id and ${isReadable('twin.document_version')} order by twin.asset_id limit 1)
  ) part)`;

export type LinkRow = {
  id: string;
  revision: number;
  source_asset_id: string;
  source_asset_revision: number;
  target_asset_id: string;
  target_asset_revision: number;
  direction: ContinuityLink['direction'];
  relation: ContinuityLink['relation'];
  strength: number;
  authority_reference: string;
};

/**
 * The usable links out of one exact revision. A Reel has none of its own: its Next and Previous are those of the Scroll it was made from, each
 * leading to the Reel of that Part, or to its Scroll while it has no Reel (D-528). Related moves stay between Scrolls.
 */
export const linksFrom = (source: EncounterRef) => sql<LinkRow>`
  select l.id, l.revision, l.source_asset_id, l.source_asset_revision, l.target_asset_id, l.target_asset_revision,
    l.direction, l.relation, l.strength, l.authority_reference
  from ${usableLinks} where l.source_asset_id=${source.assetId}::uuid and l.source_asset_revision=${source.assetRevision}
  union all
  select l.id, l.revision, r.asset_id, r.revision, coalesce(film.asset_id, l.target_asset_id), coalesce(film.revision, l.target_asset_revision),
    l.direction, l.relation, l.strength, l.authority_reference
  from content.asset_revisions r
    join content.assets reel on reel.id=r.asset_id and reel.kind='reel' and reel.status='admitted'
    join content.asset_revisions twin on twin.explanation_unit_id=r.explanation_unit_id
    join content.assets told on told.id=twin.asset_id and told.revision=twin.revision and told.kind='scroll' and told.status='admitted'
      and ${isReadable('twin.document_version')}
    join (${usableLinks}) on l.source_asset_id=twin.asset_id and l.source_asset_revision=twin.revision and l.direction in ('next','previous')
    join content.asset_revisions target on target.asset_id=l.target_asset_id and target.revision=l.target_asset_revision
    left join lateral (select f.asset_id, f.revision from content.asset_revisions f
      join content.assets fa on fa.id=f.asset_id and fa.revision=f.revision and fa.kind='reel' and fa.status='admitted'
      where f.explanation_unit_id=target.explanation_unit_id order by f.asset_id limit 1) film on true
  where r.asset_id=${source.assetId}::uuid and r.revision=${source.assetRevision}
  order by direction, id limit 3`;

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
