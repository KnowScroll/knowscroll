import { ScrollEvidence } from '@knowscroll/scroll-model/internal';
import type { Kysely, Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

/** The claims, sources and citations of a stored revision's provenance: what says which paragraph rests on what. */
export interface CitedProvenance {
  readonly claims: readonly { readonly claimId: string; readonly quote: string; readonly sourceId: string }[];
  readonly sources: readonly { readonly sourceId: string; readonly title: string; readonly url: string }[];
  /** For each paragraph, the claims it cites in order. */
  readonly citations: readonly { readonly partId: string; readonly claimIds: readonly string[] }[];
}

/** What a stored Scroll rests on, or `undefined` when nothing is stored or it is the evidence of a format of the past. */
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
  return ScrollEvidence.safeParse(row?.provenance).data;
}
