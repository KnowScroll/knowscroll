import { sql } from 'kysely';
import type { Scroll } from '@knowscroll/scroll-model';
import type { PersonalScopeTx } from '../../identity/public.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { readParagraphMap } from './paragraph-map-store.js';
import { isReadable } from './readable-sql.js';
import { notUnderReview } from './review-gate-sql.js';
import { readStoredScroll } from './stored-scroll.js';
import type { ContentRef, ReadScrollAskFacts } from '../public.js';

/** The Scroll a person asks from, and the part of it they mean. */
export interface AskedPart {
  readonly scroll: Scroll;
  readonly partId: string;
}

/**
 * The stored Scroll of one exact revision (never its provenance) with the part a person asks from, read inside the caller's personal
 * transaction. A revision the review gate holds or rejected reads as absent, like every read that takes an exact revision from its caller
 * (D-138), and so does one of an asset that is not admitted (withdrawn, D-418). An older revision of an admitted asset still reads. One in
 * a format of the past does not (D-536): then the question goes on from the paragraph that tells the same thing in the Scroll served now
 * (D-527), and reads as absent when none does. No lock and no network.
 */
export async function readAskedPart(
  scope: PersonalScopeTx,
  ref: ContentRef,
  partId: string,
): Promise<AskedPart | undefined> {
  const trx = transactionOf(scope);
  const row = await trx
    .selectFrom('content.asset_revisions as revision')
    .innerJoin('content.assets as asset', 'asset.id', 'revision.asset_id')
    .select(['revision.document', 'asset.revision as served', isReadable('revision.document_version').as('readable')])
    .where('revision.asset_id', '=', ref.assetId)
    .where('revision.revision', '=', ref.assetRevision)
    .where('asset.kind', '=', 'scroll')
    .where('asset.status', '=', 'admitted')
    .where(sql<boolean>`${notUnderReview('revision.asset_id', 'revision.revision')}`)
    .executeTakeFirst();
  if (row === undefined) return undefined;
  if (!row.readable) {
    if (row.served === ref.assetRevision) return undefined;
    const map = await readParagraphMap(trx, ref.assetId, { from: ref.assetRevision, to: row.served });
    const now = map?.[partId];
    return typeof now === 'string'
      ? readAskedPart(scope, { assetId: ref.assetId, assetRevision: row.served }, now)
      : undefined;
  }
  const scroll = readStoredScroll(row.document);
  return scroll && { scroll, partId };
}

/**
 * See `ReadScrollAskFacts`. Keeps the title, the anchored part's words and the questions the Scroll suggests. A document with no such
 * part reads as absent.
 */
export const readScrollAskFacts: ReadScrollAskFacts = async (scope, ref, anchorId) => {
  const asked = await readAskedPart(scope, ref, anchorId);
  if (asked === undefined) return undefined;
  const { scroll, partId } = asked;
  const words = scroll.paragraphs.find((paragraph) => paragraph.id === partId)?.text;
  return words === undefined ? undefined : { title: scroll.title, stopText: words, suggestions: scroll.questions };
};
