import type { PartCover, ScrollCover } from '@knowscroll/contracts';
import { SCROLL_SCHEMA } from '@knowscroll/scroll-model';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EncounterRef } from '../domain/discovery.js';
import { frontOf } from './offer-cover.js';
import { notUnderReview } from './review-gate-sql.js';

/** The most a cover may hold of its other Parts, in bytes of JSON: with the cover itself it stays inside the 32 KiB an offer is stored in. */
const LARGEST_PARTS = 14_000;
const MOST_PARTS = 8;

interface PartRow {
  readonly part: number;
  readonly asset_id: string;
  readonly asset_revision: number;
  readonly title: string;
  readonly dek: string;
  readonly document: unknown;
}

/** The Parts nearest to this one come first when there is no room for all; those that stay keep their order. */
function withinRoom(covers: readonly PartCover[], from: number): readonly PartCover[] {
  let room = LARGEST_PARTS;
  return covers
    .toSorted((one, other) => Math.abs(one.part - from) - Math.abs(other.part - from))
    .filter((cover) => (room -= Buffer.byteLength(JSON.stringify(cover))) >= 0)
    .toSorted((one, other) => one.part - other.part);
}

/**
 * The covers of the other Parts of a series, for the cover of one of them (D-528): the Scrolls served now, in a format this cover can show.
 * A Part that is not among them is left out, not made up. `undefined` when there is no other to turn to.
 */
export async function readPartCovers(
  db: Kysely<Database>,
  of: EncounterRef,
  series: { readonly seriesId: string; readonly seriesRevision: number; readonly part: number; readonly total: number },
): Promise<ScrollCover['parts']> {
  const { rows } =
    await sql<PartRow>`select u.part, r.asset_id, r.revision as asset_revision, r.title, d.summary as dek, r.document
    from content.series_units u
    join content.assets a on a.id = u.asset_id and a.revision = u.asset_revision and a.status = 'admitted' and a.kind = 'scroll'
    join content.asset_revisions r on r.asset_id = u.asset_id and r.revision = u.asset_revision
    join content.discovery_revisions d on d.asset_id = r.asset_id and d.asset_revision = r.revision
    where u.series_id = ${series.seriesId} and u.series_revision = ${series.seriesRevision} and u.asset_id <> ${of.assetId}::uuid
      and r.document_version = ${SCROLL_SCHEMA} and ${notUnderReview('r.asset_id', 'r.revision')}
    order by abs(u.part - ${series.part}::integer), u.part limit ${MOST_PARTS}`.execute(db);
  const covers = rows.flatMap((row): PartCover[] => {
    const front = frontOf(row.document);
    return front === undefined
      ? []
      : [
          {
            part: row.part,
            assetId: row.asset_id,
            assetRevision: row.asset_revision,
            title: row.title,
            dek: row.dek,
            ...front,
          },
        ];
  });
  const others = withinRoom(covers, series.part);
  return others.length === 0 ? undefined : { part: series.part, total: series.total, others: [...others] };
}
