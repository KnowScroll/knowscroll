import { ScrollEvidence, ScrollProvenanceV2, ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

/** The claims, sources and citations of a stored revision's provenance: the part every format from v2 on shares. */
export interface CitedProvenance {
  readonly claims: readonly { readonly claimId: string; readonly quote: string; readonly sourceId: string }[];
  readonly sources: readonly { readonly sourceId: string; readonly title: string; readonly url: string }[];
  /** For each part (a stop or beat, an aside, a picture, `recap` or `takeaway`), the claims it cites in order. */
  readonly citations: readonly { readonly partId: string; readonly claimIds: readonly string[] }[];
}

/** The formats of stored evidence that cite passages by part. Each says its own version, so at most one parses. */
const CITED_PROVENANCES = [ScrollEvidence, ScrollProvenanceV3, ScrollProvenanceV2] as const;

/**
 * What a stored Scroll rests on, or `undefined` when nothing is stored or it is of no format that cites by part. The parts of a
 * `scroll-document.v4` are its paragraphs; those of a v3 are its beat, aside and picture ids and `takeaway`.
 */
export async function readCitedProvenance(
  db: Kysely<Database> | Transaction<Database>,
  assetId: string,
  revision: number,
): Promise<CitedProvenance | undefined> {
  const row = await db
    .selectFrom('content.asset_provenance')
    .select('provenance')
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .executeTakeFirst();
  return citedProvenanceOf(row?.provenance);
}

/** Stored evidence as what cites what; see {@link readCitedProvenance}. Pure. */
export function citedProvenanceOf(provenance: unknown): CitedProvenance | undefined {
  for (const format of CITED_PROVENANCES) {
    const parsed = format.safeParse(provenance);
    if (parsed.success) return parsed.data;
  }
  return undefined;
}
