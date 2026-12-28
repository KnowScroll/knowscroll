/**
 * A stored Scroll in the format the app writes today, seen only as a reader sees it: a title, the one line under the
 * title, and paragraphs a person can point at. Promise tests use this, so a new Scroll format changes this file and
 * leaves what they assert alone.
 */
import type { Kysely } from 'kysely';
import type { SnippetAnchor } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  beatsOfV3,
  computeIntegrityV3,
  momentAnchorOf,
  momentOfBeat,
  validateDocumentV3,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { seedDocumentV3 } from './scroll-v3.js';

export interface CurrentScroll {
  readonly assetId: string;
  readonly revision: number;
  readonly unit: string;
  readonly title: string;
  /** The line a card shows under the title. */
  readonly standfirst: string;
  readonly paragraphs: readonly { readonly id: string; readonly text: string }[];
  /** What the app sends to share one paragraph: its place and a hash, never its words. */
  readonly anchorOf: (paragraphId: string) => SnippetAnchor;
  /**
   * Stores the next revision of the same Scroll with one paragraph saying something else, and makes it the current one.
   * The paragraph keeps its id.
   */
  readonly rewrite: (paragraphId: string) => Promise<number>;
}

export async function storeCurrentScroll(db: Kysely<Database>): Promise<CurrentScroll> {
  const stored = await seedDocumentV3(db, 'seasons-v3-ci');
  const { assetId, revision, document } = stored;
  const unit = `ci-v3-${assetId.slice(0, 8)}`;
  return {
    assetId,
    revision,
    unit,
    title: document.title,
    standfirst: document.dek,
    paragraphs: beatsOfV3(document).map((beat) => ({ id: beat.id, text: beat.text })),
    anchorOf: (paragraphId) => {
      const moment = momentOfBeat(document, paragraphId);
      if (moment === undefined) throw new Error(`CI Scroll has no paragraph ${paragraphId}`);
      return momentAnchorOf(moment);
    },
    rewrite: (paragraphId) => storeRewrite(db, document, unit, paragraphId),
  };
}

async function storeRewrite(
  db: Kysely<Database>,
  from: ScrollDocumentV3,
  unit: string,
  paragraphId: string,
): Promise<number> {
  const document = structuredClone(from);
  const beat = beatsOfV3(document).find((candidate) => candidate.id === paragraphId);
  if (beat === undefined) throw new Error(`CI Scroll has no paragraph ${paragraphId}`);
  // The same words backwards: the document's measured length and limits stay as they were.
  Object.assign(beat, { text: beat.text.split(' ').reverse().join(' '), links: [] });
  Object.assign(document, { revision: from.revision + 1 });
  document.integrity.sha256 = computeIntegrityV3(document);
  const checked = validateDocumentV3(document);
  if (checked.kind !== 'valid') throw new Error('The rewritten CI Scroll is no longer a valid document');
  await db
    .insertInto('content.asset_revisions')
    .values({
      asset_id: document.assetId,
      revision: document.revision,
      provenance_kind: 'authored_editorial',
      document_version: document.schemaVersion,
      document: JSON.stringify(document),
      document_sha256: document.integrity.sha256,
      explanation_unit_id: unit,
      language: 'en',
      title: document.title,
      reading_facts: '{}',
    })
    .execute();
  await db
    .updateTable('content.assets')
    .set({ revision: document.revision })
    .where('id', '=', document.assetId)
    .execute();
  return document.revision;
}
