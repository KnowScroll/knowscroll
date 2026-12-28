import { sql } from 'kysely';
import {
  beatsOfV3,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  type ScrollDocument,
  type ScrollDocumentV2,
} from '@knowscroll/scroll-model';
import type { PersonalScopeTx } from '../../identity/public.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { readParagraphMap } from './paragraph-map-store.js';
import { notRetired } from './retirement-sql.js';
import { notUnderReview } from './review-gate-sql.js';
import { readStoredScroll, type StoredScroll } from './stored-scroll.js';
import type { ContentRef, ReadScrollAskFacts } from '../public.js';

type Stop = ScrollDocumentV2['stops'][number];

/** The words of one stop as a reader sees them: its lines, or the question a call asks. */
function stopText(stop: Stop): string {
  return stop.kind === 'read' ? stop.blocks.map((block) => block.text).join(' ') : stop.prompt;
}

/** A stored Scroll of a format whose parts a person can ask from; the first format never had them. */
type AskedScroll = Exclude<StoredScroll, ScrollDocument>;

/** The Scroll a person asks from, and the part of it they mean. */
export interface AskedPart {
  readonly scroll: AskedScroll;
  readonly partId: string;
}

/**
 * The stored Scroll of one exact revision (never its provenance) with the part a person asks from, read inside the caller's personal
 * transaction. A revision the review gate holds or rejected reads as absent, like every read that takes an exact revision from its caller
 * (D-138), and so does one of an asset that is not admitted (withdrawn, D-418). An older revision of an admitted asset still reads, unless
 * one in a newer format retired it (D-435): then the question goes on from the paragraph that tells the same thing in the Scroll served now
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
    .select([
      'revision.document',
      'asset.revision as served',
      sql<boolean>`${notRetired('revision.asset_id', 'revision.revision')}`.as('readable'),
    ])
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
  return scroll === undefined || scroll.schemaVersion === SCROLL_DOCUMENT_SCHEMA_VERSION
    ? undefined
    : { scroll, partId };
}

/**
 * See `ReadScrollAskFacts`. Keeps the title, the anchored part's words and the questions the Scroll suggests. A document with no such
 * part reads as absent.
 */
export const readScrollAskFacts: ReadScrollAskFacts = async (scope, ref, anchorId) => {
  const asked = await readAskedPart(scope, ref, anchorId);
  if (asked === undefined) return undefined;
  const { scroll, partId } = asked;
  const words = wordsOfPart(scroll, partId);
  if (words === undefined) return undefined;
  const suggestions = scroll.schemaVersion === SCROLL_SCHEMA ? scroll.questions : scroll.askSuggestions;
  return { title: scroll.title, stopText: words, suggestions };
};

function wordsOfPart(scroll: AskedScroll, partId: string): string | undefined {
  switch (scroll.schemaVersion) {
    case SCROLL_SCHEMA:
      return scroll.paragraphs.find((paragraph) => paragraph.id === partId)?.text;
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return beatsOfV3(scroll).find((beat) => beat.id === partId)?.text;
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION: {
      const stop = scroll.stops.find((candidate) => candidate.id === partId);
      return stop === undefined ? undefined : stopText(stop);
    }
  }
}
