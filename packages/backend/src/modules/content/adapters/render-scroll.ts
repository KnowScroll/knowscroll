import type { Kysely } from 'kysely';
import { parseCapabilities, SCROLL_SCHEMA, type Scroll } from '@knowscroll/scroll-model';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EarlierParts, RenderScroll, RenderScrollResult } from '../public.js';
import { readEarlierParts } from './paragraph-map-store.js';
import { readStoredScrollDocument } from './postgres-store.js';
import { readStoredScroll } from './stored-scroll.js';

/**
 * Stored revisions are immutable, so a parsed document can be kept: parsing up to 128 KiB of JSON
 * through the schema on every read would cost for nothing. A small bounded cache, oldest first out.
 */
const CACHE_LIMIT = 32;

/** Why a client with these capabilities cannot be given a `scroll-document.v4`, or `undefined` when it can. It is whole or nothing. */
function refusalOfScroll(capabilities: unknown): RenderScrollResult | undefined {
  const parsed = parseCapabilities(capabilities);
  if (parsed.kind === 'invalid') return { kind: 'cannot_render', reason: 'capabilities_invalid' };
  return parsed.capabilities.documentSchemas.includes(SCROLL_SCHEMA)
    ? undefined
    : { kind: 'cannot_render', reason: 'unsupported_document' };
}

/** Whether a client declaring `capabilities` can be given a Scroll at all. */
export const canReadScroll = (capabilities: unknown): boolean => refusalOfScroll(capabilities) === undefined;

/** A stored Scroll and where the ids of its earlier revisions lead in it. Neither changes once the revision is served. */
interface Served {
  readonly scroll: Scroll;
  readonly earlierParts: EarlierParts;
}

function render({ scroll, earlierParts }: Served, capabilities: unknown): RenderScrollResult {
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
 * capabilities the client declared (D-012). It is served whole to a client that declares `scroll-document.v4` and is
 * `cannot_render` for any other. A revision in a format of the past is `not_found`, as any revision that cannot be read is (D-536).
 * Pure reads; no lock, no network.
 */
export function makeRenderScroll(db: Kysely<Database>): RenderScroll {
  const cache = new Map<string, Served>();
  return async ({ assetId, revision, capabilities }) => {
    const key = `${assetId}@${String(revision)}`;
    let served = cache.get(key);
    if (served === undefined) {
      const scroll = readStoredScroll(await readStoredScrollDocument(db, assetId, revision));
      if (scroll === undefined) return { kind: 'not_found' };
      served = { scroll, earlierParts: await readEarlierParts(db, assetId, revision) };
      if (cache.size >= CACHE_LIMIT) {
        const oldest = cache.keys().next();
        if (!oldest.done) cache.delete(oldest.value);
      }
      cache.set(key, served);
    }
    return render(served, capabilities);
  };
}
