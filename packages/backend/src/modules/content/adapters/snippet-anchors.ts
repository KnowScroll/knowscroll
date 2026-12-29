import { ReelDocumentSchema, MIN_SNIPPET_RANGE_MS } from '@knowscroll/contracts';
import { anchorIsMoment, type Moment, type Scroll } from '@knowscroll/scroll-model';
import type { Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { reelRangeHolds } from '../domain/snippets.js';
import { readParagraphMap } from './paragraph-map-store.js';
import { readExactScroll } from './stored-scroll.js';
import type {
  ContentLocation,
  ContentRef,
  ResolveSnippetAnchor,
  SentSnippetAnchor,
  SnippetAnchorInput,
  SnippetResolution,
  StoredSnippetAnchor,
  ValidateSnippetAnchor,
} from '../public.js';

interface Head {
  readonly kind: 'reel' | 'scroll';
  readonly status: string;
  readonly revision: number;
}

async function readHead(trx: Transaction<Database>, assetId: string): Promise<Head | undefined> {
  const row = await trx
    .selectFrom('content.assets')
    .select(['kind', 'status', 'revision'])
    .where('id', '=', assetId)
    .executeTakeFirst();
  return row !== undefined && (row.kind === 'reel' || row.kind === 'scroll') ? { ...row, kind: row.kind } : undefined;
}

/** The duration of an exact Reel revision, from its stored document. */
async function readReelDuration(trx: Transaction<Database>, ref: ContentRef): Promise<number | undefined> {
  const row = await trx
    .selectFrom('content.asset_revisions')
    .select('document')
    .where('asset_id', '=', ref.assetId)
    .where('revision', '=', ref.assetRevision)
    .where('document_version', '=', 'reel-document.v1')
    .executeTakeFirst();
  const parsed = row === undefined ? undefined : ReelDocumentSchema.safeParse(row.document);
  if (!parsed?.success) return undefined;
  const document = parsed.data;
  return document.assetId.toLowerCase() === ref.assetId && document.revision === ref.assetRevision
    ? document.durationMs
    : undefined;
}

/**
 * An exact Scroll revision, proved again from its stored bytes, so a snippet can never anchor into a document the platform would not
 * serve.
 */
async function readScrollRevision(trx: Transaction<Database>, ref: ContentRef): Promise<Scroll | undefined> {
  const row = await trx
    .selectFrom('content.asset_revisions')
    .select(['document', 'document_sha256'])
    .where('asset_id', '=', ref.assetId)
    .where('revision', '=', ref.assetRevision)
    .executeTakeFirst();
  return row === undefined ? undefined : readExactScroll(row, ref);
}

/** The moment a paragraph is: what a snippet of a Scroll quotes, whole (D-292). */
function momentIn(scroll: Scroll, partId: string): Moment | undefined {
  const paragraph = scroll.paragraphs.find((candidate) => candidate.id === partId);
  return paragraph && { stopId: paragraph.id, quote: paragraph.text };
}

/** Exactly one whole part of a Scroll, with the hash of the words the sender saw. */
function validateMoment(
  moment: Moment | undefined,
  anchor: Exclude<SnippetAnchorInput, { kind: 'reel_range' }>,
): SentSnippetAnchor | undefined {
  if (moment === undefined || !anchorIsMoment(moment, anchor)) return undefined;
  return { ...anchor, quote: moment.quote };
}

/** See `ValidateSnippetAnchor`. Reads shared content only, inside the caller's transaction. */
export const validateSnippetAnchor: ValidateSnippetAnchor = async (scope, target, anchor) => {
  const trx = transactionOf(scope);
  const ref = { assetId: target.assetId.toLowerCase(), assetRevision: target.assetRevision };
  const head = await readHead(trx, ref.assetId);
  if (head?.status !== 'admitted' || head.revision !== ref.assetRevision) return { status: 'unavailable' };
  if (anchor.kind === 'reel_range') {
    if (head.kind !== 'reel') return { status: 'invalid' };
    const durationMs = await readReelDuration(trx, ref);
    if (durationMs === undefined) return { status: 'unavailable' };
    return reelRangeHolds(anchor.startMs, anchor.endMs, durationMs, MIN_SNIPPET_RANGE_MS)
      ? { status: 'valid', anchor: { kind: 'reel_range', startMs: anchor.startMs, endMs: anchor.endMs } }
      : { status: 'invalid' };
  }
  if (head.kind !== 'scroll') return { status: 'invalid' };
  const scroll = await readScrollRevision(trx, ref);
  if (scroll === undefined) return { status: 'unavailable' };
  const moment = validateMoment(momentIn(scroll, anchor.blockId), anchor);
  return moment === undefined ? { status: 'invalid' } : { status: 'valid', anchor: moment };
};

function readyOn(
  content: ContentLocation,
  anchor: Extract<SnippetResolution, { status: 'ready' }>['anchor'],
  mapped: boolean,
): SnippetResolution {
  return { status: 'ready', content, anchor, mapped };
}

/**
 * A Scroll that was replaced: the moment is the paragraph that tells the same thing now, by the map kept when the revision was stored
 * (D-527). The sender's own words stay on the card, and `mapped` says that the Scroll says it its own way now. When no paragraph tells it, or
 * nothing was kept about the two revisions, the moment changed.
 */
async function followMoment(
  trx: Transaction<Database>,
  target: ContentRef,
  anchor: Exclude<StoredSnippetAnchor, { kind: 'reel_range' }>,
  current: ContentLocation,
): Promise<SnippetResolution> {
  const next = await readScrollRevision(trx, { assetId: target.assetId, assetRevision: current.assetRevision });
  const map = await readParagraphMap(trx, target.assetId, { from: target.assetRevision, to: current.assetRevision });
  const now = map?.[anchor.blockId];
  const moment = next !== undefined && typeof now === 'string' ? momentIn(next, now) : undefined;
  if (moment === undefined) return { status: 'changed', current };
  return readyOn(
    current,
    { kind: 'scroll_passage', blockId: moment.stopId, start: 0, end: moment.quote.length },
    anchor.kind !== 'scroll_passage' || !anchorIsMoment(moment, anchor),
  );
}

/** See `ResolveSnippetAnchor`. */
export const resolveSnippetAnchor: ResolveSnippetAnchor = async (scope, target, anchor) => {
  const trx = transactionOf(scope);
  const ref = { assetId: target.assetId.toLowerCase(), assetRevision: target.assetRevision };
  const head = await readHead(trx, ref.assetId);
  if (head?.status !== 'admitted') return { status: 'unavailable' };
  const current: ContentLocation = { kind: head.kind, assetId: ref.assetId, assetRevision: head.revision };
  if (head.revision !== ref.assetRevision)
    return anchor.kind === 'reel_range' ? { status: 'changed', current } : followMoment(trx, ref, anchor, current);
  switch (anchor.kind) {
    case 'reel_range':
      return readyOn(current, { kind: 'reel_range', startMs: anchor.startMs, endMs: anchor.endMs }, false);
    case 'scroll_passage':
      return readyOn(
        current,
        { kind: 'scroll_passage', blockId: anchor.blockId, start: anchor.start, end: anchor.end },
        false,
      );
    case 'scroll_block':
      // A block belongs to a format that is not read any more (D-536), and nothing of today tells it: the card keeps the words that were sent.
      return { status: 'unavailable' };
  }
};
