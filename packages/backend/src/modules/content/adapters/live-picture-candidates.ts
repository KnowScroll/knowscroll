import { sql, type Kysely } from 'kysely';
import { parseDocumentV3, SCROLL_DOCUMENT_V3_SCHEMA_VERSION, type ScrollDocumentV3 } from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { candidatePictureOf } from '../production/live-picture/sample.js';

/**
 * Which pictures of the served Scrolls may get a live program, and the stored document of one of them (#895, D-480). Reads only: the operator's
 * `content live-picture candidates` lists them and `content live-picture make` reads the document it writes a program for. A Scroll is *served*
 * when its asset is admitted and the revision is the asset's current one; it is a *mechanism* when the document says so in its `shape`.
 */

/** One picture an operator may make a live program for. */
export interface LivePictureCandidate {
  readonly assetId: string;
  readonly revision: number;
  readonly pictureId: string;
  readonly scrollTitle: string;
  readonly pictureTitle: string;
  readonly kind: string;
  /** How many beats show the picture. */
  readonly beats: number;
  /** Whether a ready program is stored for it. */
  readonly program: 'ready' | 'none';
}

/** The most Scrolls the listing reads: the library is a few dozen. */
const MAX_SCROLLS = 500;

/**
 * The candidates, the picture the most beats show first. Only served document v3 Scrolls whose shape is `mechanism`, and of each the one
 * picture of kind flow, cycle or grid that the most beats show. A document that does not parse is left out (and counted by the caller as unread).
 */
export async function listLivePictureCandidates(
  db: Kysely<Database>,
  options: { readonly limit?: number | undefined } = {},
): Promise<{ readonly candidates: readonly LivePictureCandidate[]; readonly unreadable: number }> {
  const { rows } = await sql<{ asset_id: string; revision: number; document: unknown }>`
    select asset.id as asset_id, asset.revision, revision.document
    from content.assets asset
    join content.asset_revisions revision on revision.asset_id = asset.id and revision.revision = asset.revision
    where asset.kind = 'scroll' and asset.status = 'admitted'
      and revision.document_version = ${SCROLL_DOCUMENT_V3_SCHEMA_VERSION}
      and revision.document ->> 'shape' = 'mechanism'
    order by asset.id limit ${MAX_SCROLLS}`.execute(db);
  const ready =
    rows.length === 0
      ? { rows: [] as { asset_id: string; revision: number; picture_id: string }[] }
      : await sql<{ asset_id: string; revision: number; picture_id: string }>`
          select asset_id, revision, picture_id from content.live_pictures
          where status = 'ready' and asset_id = any(${rows.map((row) => row.asset_id)}::uuid[])`.execute(db);
  const hasProgram = new Set(ready.rows.map((row) => `${row.asset_id}:${String(row.revision)}:${row.picture_id}`));
  const candidates: LivePictureCandidate[] = [];
  let unreadable = 0;
  for (const row of rows) {
    const parsed = parseDocumentV3(row.document);
    if (parsed.kind !== 'valid') {
      unreadable += 1;
      continue;
    }
    const picture = candidatePictureOf(parsed.document);
    if (picture === undefined) continue;
    candidates.push({
      assetId: row.asset_id,
      revision: row.revision,
      pictureId: picture.pictureId,
      scrollTitle: parsed.document.title,
      pictureTitle: picture.title,
      kind: picture.kind,
      beats: picture.beats,
      program: hasProgram.has(`${row.asset_id}:${String(row.revision)}:${picture.pictureId}`) ? 'ready' : 'none',
    });
  }
  candidates.sort(
    (a, b) => b.beats - a.beats || a.scrollTitle.localeCompare(b.scrollTitle) || a.assetId.localeCompare(b.assetId),
  );
  const limit = options.limit;
  return { candidates: limit === undefined ? candidates : candidates.slice(0, limit), unreadable };
}

export type LivePictureSource =
  | { readonly kind: 'found'; readonly document: ScrollDocumentV3 }
  | {
      readonly kind: 'refused';
      readonly reason: 'revision_not_found' | 'not_document_v3' | 'not_served' | 'document_unreadable';
    };

/**
 * The stored document a program is made for. Refused when the revision is not stored, is not a document v3, is not the revision the asset
 * serves now (a program for an older revision is never read), or does not parse.
 */
export async function readLivePictureSource(
  db: Kysely<Database>,
  target: { readonly assetId: string; readonly revision: number },
): Promise<LivePictureSource> {
  const { rows } = await sql<{ document_version: string; document: unknown; status: string; served: number }>`
    select revision.document_version, revision.document, asset.status, asset.revision as served
    from content.asset_revisions revision join content.assets asset on asset.id = revision.asset_id
    where revision.asset_id = ${target.assetId}::uuid and revision.revision = ${target.revision}`.execute(db);
  const row = rows[0];
  if (row === undefined) return { kind: 'refused', reason: 'revision_not_found' };
  if (row.document_version !== SCROLL_DOCUMENT_V3_SCHEMA_VERSION) return { kind: 'refused', reason: 'not_document_v3' };
  if (row.status !== 'admitted' || row.served !== target.revision) return { kind: 'refused', reason: 'not_served' };
  const parsed = parseDocumentV3(row.document);
  return parsed.kind === 'valid'
    ? { kind: 'found', document: parsed.document }
    : { kind: 'refused', reason: 'document_unreadable' };
}
