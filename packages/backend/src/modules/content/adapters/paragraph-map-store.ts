import { sql, type Kysely, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EarlierParts } from '../public.js';
import { mapParagraphs, type CitingPart, type ParagraphMap } from '../domain/paragraph-map.js';
import { citedProvenanceOf } from './cited-provenance.js';
import { proseBlocksOf } from './prose-blocks.js';
import { notUnderReview } from './review-gate-sql.js';

type Queryable = Kysely<Database> | Transaction<Database>;

const PlacesSchema = z.record(z.string(), z.string().nullable());

/** The parts of a stored Scroll a person can point at, each with the passages it cites. */
function citingPartsOf(document: unknown, provenance: unknown): readonly CitingPart[] {
  const evidence = citedProvenanceOf(provenance);
  const quotes = new Map(evidence?.claims.map((claim) => [claim.claimId, claim.quote]));
  const cited = new Map(evidence?.citations.map((entry) => [entry.partId, entry.claimIds]));
  return proseBlocksOf(document).map(({ blockId, text }) => ({
    id: blockId,
    text,
    passages: (cited.get(blockId) ?? []).flatMap((claimId) => quotes.get(claimId) ?? []),
  }));
}

/**
 * Keeps where every earlier revision of the asset is told in the one just stored (D-527), inside the transaction that stored it and under the
 * asset's admission lock. An earlier revision that is not a Scroll with words, or none, writes nothing.
 */
export async function storeParagraphMaps(
  trx: Transaction<Database>,
  stored: {
    readonly assetId: string;
    readonly revision: number;
    readonly document: unknown;
    readonly provenance: unknown;
  },
): Promise<void> {
  const earlier = await trx
    .selectFrom('content.asset_revisions as revision')
    .leftJoin('content.asset_provenance as provenance', (join) =>
      join
        .onRef('provenance.asset_id', '=', 'revision.asset_id')
        .onRef('provenance.revision', '=', 'revision.revision'),
    )
    .select(['revision.revision', 'revision.document', 'provenance.provenance'])
    .where('revision.asset_id', '=', stored.assetId)
    .where('revision.revision', '<', stored.revision)
    .execute();
  const later = citingPartsOf(stored.document, stored.provenance);
  const rows = earlier.flatMap((row) => {
    const parts = citingPartsOf(row.document, row.provenance);
    if (parts.length === 0) return [];
    return [
      {
        asset_id: stored.assetId,
        revision: stored.revision,
        from_revision: row.revision,
        places: JSON.stringify(mapParagraphs(parts, later)),
      },
    ];
  });
  if (rows.length > 0) await trx.insertInto('content.paragraph_maps').values(rows).execute();
}

/** Where the paragraphs of one revision are told in a later one; `undefined` when nothing was kept about the two. */
export async function readParagraphMap(
  db: Queryable,
  assetId: string,
  revisions: { readonly from: number; readonly to: number },
): Promise<ParagraphMap | undefined> {
  const row = await db
    .selectFrom('content.paragraph_maps')
    .select('places')
    .where('asset_id', '=', assetId)
    .where('revision', '=', revisions.to)
    .where('from_revision', '=', revisions.from)
    .executeTakeFirst();
  return row === undefined ? undefined : PlacesSchema.parse(row.places);
}

/** The most old ids sent with a document, as the contract bounds them. */
const MOST_EARLIER_PARTS = 512;

/**
 * The ids the paragraphs of a Scroll had before, for a link or a moment that still names one, with the paragraph that tells the same now or
 * `null`. Two revisions may have used one id for different things: the later one is meant, as it was the last to be read. Only revisions
 * people were given count.
 */
export async function readEarlierParts(db: Queryable, assetId: string, revision: number): Promise<EarlierParts> {
  const { rows } = await sql<{ places: unknown }>`select map.places from content.paragraph_maps map
    where map.asset_id = ${assetId}::uuid and map.revision = ${revision}::integer
      and ${notUnderReview('map.asset_id', 'map.from_revision')}
    order by map.from_revision desc`.execute(db);
  const merged = new Map<string, string | null>();
  for (const row of rows)
    for (const [partId, paragraphId] of Object.entries(PlacesSchema.parse(row.places)))
      if (!merged.has(partId)) merged.set(partId, paragraphId);
  return [...merged].slice(0, MOST_EARLIER_PARTS).map(([partId, paragraphId]) => ({ partId, paragraphId }));
}
