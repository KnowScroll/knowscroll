import { KeepAssetRefSchema, ReelDocumentSchema } from '@knowscroll/contracts';
import {
  beatsOfV3,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { LockKeepPositionTarget } from '../public.js';
import { readReelMediaBinding } from './media-access.js';
import { readParagraphMap } from './paragraph-map-store.js';
import { readExactScroll, type StoredScroll } from './stored-scroll.js';

/** The places a reader can keep in a Scroll, in reading order: the units the recorder and the reader name. */
function placesOf(scroll: StoredScroll): string[] {
  switch (scroll.schemaVersion) {
    case SCROLL_SCHEMA:
      return scroll.paragraphs.map((paragraph) => paragraph.id);
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
      return beatsOfV3(scroll).map((beat) => beat.id);
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
      return scroll.stops.map((stop) => stop.id);
    case SCROLL_DOCUMENT_SCHEMA_VERSION:
      return scroll.sections.flatMap((section) => section.blocks.map((block) => block.id));
  }
}

/** Caller already holds its own Identity account gate and has checked the Saved membership.
 * AccountAccess is plain context, not proof of that gate. Content owns only its SHARE lock,
 * fresh current-head check and minimized canonical facts, all in this still-open transaction. */
export const lockKeepPositionTarget: LockKeepPositionTarget = async (scope, owner, input) => {
  const trx = transactionOf(scope);
  const authority = scope.authority;
  if (
    authority.actor.kind !== 'account' ||
    owner.accountId !== authority.actor.accountId ||
    owner.universeId !== authority.universeId ||
    owner.privacyEpoch !== authority.privacyEpoch
  )
    return undefined;
  const parsed = KeepAssetRefSchema.safeParse(input);
  if (!parsed.success) return undefined;
  const ref = parsed.data;
  // Never read head/status in a statement that might wait: re-read separately after SHARE.
  const locked = await trx
    .selectFrom('content.assets')
    .select('id')
    .where('id', '=', ref.assetId)
    .forShare()
    .executeTakeFirst();
  if (!locked) return undefined;
  const head = await trx
    .selectFrom('content.assets')
    .select(['kind', 'revision', 'status'])
    .where('id', '=', ref.assetId)
    .executeTakeFirst();
  if (head?.status !== 'admitted') return undefined;
  // A Scroll replaced since it was saved keeps its place through the paragraph map; a Reel's place is a time of that Reel only.
  const earlierPlaces =
    head.revision === ref.assetRevision
      ? undefined
      : await readParagraphMap(trx, ref.assetId, { from: ref.assetRevision, to: head.revision });
  if (head.revision !== ref.assetRevision && earlierPlaces === undefined) return undefined;
  const row = await trx
    .selectFrom('content.asset_revisions')
    .select(['document', 'document_version', 'document_sha256'])
    .where('asset_id', '=', ref.assetId)
    .where('revision', '=', head.revision)
    .executeTakeFirst();
  if (!row) return undefined;
  if (head.kind === 'scroll') {
    const scroll = readExactScroll(row, { assetId: ref.assetId, assetRevision: head.revision });
    if (scroll === undefined) return undefined;
    return {
      kind: 'scroll',
      topLevelBlockIds: placesOf(scroll),
      ...(earlierPlaces === undefined ? {} : { earlierPlaces }),
    };
  }
  if (head.kind !== 'reel' || row.document_version !== 'reel-document.v1') return undefined;
  const result = ReelDocumentSchema.safeParse(row.document);
  if (
    !result.success ||
    result.data.assetId.toLowerCase() !== ref.assetId.toLowerCase() ||
    result.data.revision !== ref.assetRevision
  )
    return undefined;
  // Same immutable document/media-key binding as Content's existing media-access port.
  // No media URL/key leaves this adapter and no filesystem/probe/network I/O runs here.
  const media = await readReelMediaBinding(trx, ref);
  if (!media || media.key !== result.data.mediaKey) return undefined;
  return { kind: 'reel', durationMs: result.data.durationMs };
};
