import type { ClientCapabilities } from '@knowscroll/contracts';
import {
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  type Scroll,
  type ScrollDocument,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { SCROLL_CAPABILITIES, SCROLL_FOLIO_CAPABILITIES } from './capabilities';

/**
 * The readers that draw a Scroll: the article draws `scroll-document.v1`; `ScrollReaderSurface` draws every
 * later one: v2 and v3 as Folio's essay (D-425, #762), v4 as a story with its pictures (#1130). Which one draws an opened Scroll is decided by `readerFor` and nowhere else; a screen says which readers it
 * offers and switches on the answer.
 */
export type ScrollReaderKind = 'article' | 'folio';

/** Every reader a screen can draw any Scroll with. */
export const EVERY_READER: readonly ScrollReaderKind[] = ['article', 'folio'];

/** The article alone, for a screen that draws only v1 documents (a What-if branch). */
export const ARTICLE_ONLY: readonly ScrollReaderKind[] = ['article'];

type FolioDocument = ScrollDocumentV2 | ScrollDocumentV3 | Scroll;

interface WithDocument {
  readonly document: ScrollDocument | FolioDocument;
}

/** An opened Scroll with the reader that draws it; switching on `reader` narrows the document too. */
export type ScrollToDraw<Opened extends WithDocument> =
  | { readonly reader: 'article'; readonly scroll: Opened & { readonly document: ScrollDocument } }
  | { readonly reader: 'folio'; readonly scroll: Opened & { readonly document: FolioDocument } };

/** The reader that draws this Scroll among those the screen offers, or none (the screen then says it needs an update). */
export function readerFor<Opened extends WithDocument>(
  scroll: Opened,
  offered: readonly ScrollReaderKind[],
): ScrollToDraw<Opened> | undefined {
  // The same object, narrowed: screens and sessions keep a Scroll by identity.
  if (
    scroll.document.schemaVersion === SCROLL_DOCUMENT_V2_SCHEMA_VERSION ||
    scroll.document.schemaVersion === SCROLL_DOCUMENT_V3_SCHEMA_VERSION ||
    scroll.document.schemaVersion === SCROLL_SCHEMA
  ) {
    return offered.includes('folio')
      ? { reader: 'folio', scroll: scroll as Opened & { readonly document: FolioDocument } }
      : undefined;
  }
  return offered.includes('article')
    ? { reader: 'article', scroll: scroll as Opened & { readonly document: ScrollDocument } }
    : undefined;
}

/**
 * What a screen offering these readers declares when it opens a Scroll (D-012, D-129): the server sends a document
 * only in a version one of them draws.
 */
export function capabilitiesFor(offered: readonly ScrollReaderKind[]): ClientCapabilities {
  return offered.includes('folio') ? SCROLL_FOLIO_CAPABILITIES : SCROLL_CAPABILITIES;
}
