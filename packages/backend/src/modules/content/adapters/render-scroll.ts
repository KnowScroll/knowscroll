import type { Kysely } from 'kysely';
import { parseCapabilities, SCROLL_SCHEMA } from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EarlierParts, RenderScroll, RenderScrollResult, ScrollFormat } from '../public.js';
import { bareOlder, pictureKindsOf, renderOlder } from './older-scrolls/render.js';
import { readEarlierParts } from './paragraph-map-store.js';
import { readStoredScrollDocument } from './postgres-store.js';
import { isRetiredRevision } from './retirement-sql.js';
import { readStoredScroll, type StoredScroll } from './stored-scroll.js';

/**
 * Stored revisions are immutable, so a parsed document can be kept: parsing up to 128 KiB of JSON
 * through the schema on every read would cost for nothing. A small bounded cache, oldest first out.
 */
const CACHE_LIMIT = 32;

/** All that decides which clients can be given a valid stored document: its format and, for a v3, the kinds of its pictures. */
export interface RenderOutline {
  readonly schemaVersion: ScrollFormat;
  readonly pictureKinds: readonly string[];
}

/** The outline of a stored document, or `undefined` when it does not parse, so no client can be given it. */
export function renderOutlineOf(stored: unknown): RenderOutline | undefined {
  const scroll = readStoredScroll(stored);
  if (scroll === undefined) return undefined;
  return {
    schemaVersion: scroll.schemaVersion,
    pictureKinds: scroll.schemaVersion === SCROLL_SCHEMA ? [] : pictureKindsOf(scroll),
  };
}

/** Why a client with these capabilities cannot be given a `scroll-document.v4`, or `undefined` when it can. It is whole or nothing. */
function refusalOfScroll(capabilities: unknown): RenderScrollResult | undefined {
  const parsed = parseCapabilities(capabilities);
  if (parsed.kind === 'invalid') return { kind: 'cannot_render', reason: 'capabilities_invalid' };
  return parsed.capabilities.documentSchemas.includes(SCROLL_SCHEMA)
    ? undefined
    : { kind: 'cannot_render', reason: 'unsupported_document' };
}

/**
 * Whether a client declaring `capabilities` can be given the document this is the outline of. For an older format the rule stays in
 * scroll-model: its negotiation is given a document that holds the outline and nothing else (`render-scroll.test.ts` checks that it
 * decides the same).
 */
export function canRenderOutline({ schemaVersion, pictureKinds }: RenderOutline, capabilities: unknown): boolean {
  if (schemaVersion === SCROLL_SCHEMA) return refusalOfScroll(capabilities) === undefined;
  return renderOlder(bareOlder(schemaVersion, pictureKinds), capabilities).kind === 'rendition';
}

/** Whether a client declaring `capabilities` can be given this stored Scroll document at all. */
export function canRenderScroll(stored: unknown, capabilities: unknown): boolean {
  const outline = renderOutlineOf(stored);
  return outline !== undefined && canRenderOutline(outline, capabilities);
}

/** A stored Scroll and where the ids of its earlier revisions lead in it. Neither changes once the revision is served. */
interface Served {
  readonly scroll: StoredScroll;
  readonly earlierParts: EarlierParts;
}

function render({ scroll, earlierParts }: Served, capabilities: unknown): RenderScrollResult {
  if (scroll.schemaVersion !== SCROLL_SCHEMA) return renderOlder(scroll, capabilities);
  return (
    refusalOfScroll(capabilities) ?? {
      kind: 'rendition',
      document: scroll,
      degradedEssential: [],
      ...(earlierParts.length === 0 ? {} : { earlierParts }),
    }
  );
}

/**
 * Creates `renderScroll` over one database: reads the stored consumer document of one revision (never
 * its provenance), parses it on the client path (its shape; admission already proved the rest) and answers for the
 * capabilities the client declared (D-012). A `scroll-document.v4` is served whole to a client that declares it and is
 * `cannot_render` for any other, as a v2 and a v3 are for theirs. A revision that a later one retired (D-435, D-526) is
 * `not_found`, as any revision that cannot be read is, and the cache never answers for it. Pure reads; no lock, no network.
 */
export function makeRenderScroll(db: Kysely<Database>): RenderScroll {
  const cache = new Map<string, Served>();
  return async ({ assetId, revision, capabilities }) => {
    const key = `${assetId}@${String(revision)}`;
    // A stored revision never changes, but whether it is retired does, so the cache is asked after this and never instead of it.
    if (await isRetiredRevision(db, assetId, revision)) return { kind: 'not_found' };
    let served = cache.get(key);
    if (served === undefined) {
      const scroll = readStoredScroll(await readStoredScrollDocument(db, assetId, revision));
      if (scroll === undefined) return { kind: 'not_found' };
      const earlierParts = scroll.schemaVersion === SCROLL_SCHEMA ? await readEarlierParts(db, assetId, revision) : [];
      served = { scroll, earlierParts };
      if (cache.size >= CACHE_LIMIT) {
        const oldest = cache.keys().next();
        if (!oldest.done) cache.delete(oldest.value);
      }
      cache.set(key, served);
    }
    return render(served, capabilities);
  };
}
