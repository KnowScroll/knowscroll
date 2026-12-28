import {
  parseDocument,
  parseDocumentV2,
  parseDocumentV3,
  readScroll,
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
  validateDocumentV2,
  validateDocumentV3,
  type Scroll,
  type ScrollDocument,
  type ScrollDocumentV2,
  type ScrollDocumentV3,
} from '@knowscroll/scroll-model';
import { admitDocument } from '@knowscroll/scroll-model/admission';
import { SCROLL_FORMATS, type ScrollFormat } from '../public.js';

/**
 * The one place that knows which formats a stored Scroll can have. A caller gets the document as a value whose `schemaVersion` says which
 * it is, and handles every format of {@link StoredScroll}, so the compiler names a caller that forgets one. What belongs to the formats
 * before `scroll-document.v4` is in `older-scrolls/` and in the files named `-v2` and `-v3`: they go when the last old Scroll goes.
 */
export type OlderScroll = ScrollDocument | ScrollDocumentV2 | ScrollDocumentV3;
export type StoredScroll = OlderScroll | Scroll;

/** The format a stored `document_version` names, or `undefined` for a Reel's and for one this code does not know. */
export function scrollFormatOf(documentVersion: string): ScrollFormat | undefined {
  return SCROLL_FORMATS.find((format) => format === documentVersion);
}

/** Every Scroll is a true story since v4, which has no word for it; the older formats say it in their framing. */
export function isFactual(scroll: StoredScroll): boolean {
  return scroll.schemaVersion === SCROLL_SCHEMA || scroll.framing.kind === 'factual';
}

/** The format a stored document says it has; `undefined` for a Reel and for one this code does not know. */
export function declaredFormat(stored: unknown): ScrollFormat | undefined {
  const named = (stored as { schemaVersion?: unknown } | null | undefined)?.schemaVersion;
  return typeof named === 'string' ? scrollFormatOf(named) : undefined;
}

/**
 * A stored document as the Scroll it is, by its shape only: it was proved before it was stored, and stored bytes do not change.
 * `undefined` for anything that is not a Scroll of a known format.
 */
export function readStoredScroll(stored: unknown): StoredScroll | undefined {
  const format = declaredFormat(stored);
  switch (format) {
    case undefined:
      return undefined;
    case SCROLL_SCHEMA: {
      const read = readScroll(stored);
      return read.kind === 'valid' ? read.scroll : undefined;
    }
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION: {
      const parsed = parseDocumentV3(stored);
      return parsed.kind === 'valid' ? parsed.document : undefined;
    }
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION: {
      const parsed = parseDocumentV2(stored);
      return parsed.kind === 'valid' ? parsed.document : undefined;
    }
    case SCROLL_DOCUMENT_SCHEMA_VERSION: {
      const parsed = parseDocument(stored);
      return parsed.kind === 'valid' ? parsed.document : undefined;
    }
  }
}

/** The row a Scroll revision is stored in, as far as it says what the document must be. */
export interface ScrollRow {
  readonly document: unknown;
  readonly document_sha256: string;
}

/**
 * The Scroll of an exact revision, for a place or a moment that will be kept: the document must be the one its row and the caller name.
 * The older formats are proved again whole, as they always were here.
 */
export function readExactScroll(
  row: ScrollRow,
  ref: { readonly assetId: string; readonly assetRevision: number },
): StoredScroll | undefined {
  const scroll = readProvedScroll(row.document);
  return scroll?.assetId.toLowerCase() === ref.assetId.toLowerCase() &&
    scroll.revision === ref.assetRevision &&
    scroll.integrity.sha256 === row.document_sha256
    ? scroll
    : undefined;
}

function readProvedScroll(stored: unknown): StoredScroll | undefined {
  switch (declaredFormat(stored)) {
    case undefined:
      return undefined;
    case SCROLL_SCHEMA:
      return readStoredScroll(stored);
    case SCROLL_DOCUMENT_V3_SCHEMA_VERSION: {
      const proved = validateDocumentV3(stored);
      return proved.kind === 'valid' ? proved.document : undefined;
    }
    case SCROLL_DOCUMENT_V2_SCHEMA_VERSION: {
      const proved = validateDocumentV2(stored);
      return proved.kind === 'valid' ? proved.document : undefined;
    }
    case SCROLL_DOCUMENT_SCHEMA_VERSION: {
      const proved = admitDocument(stored);
      return proved.kind === 'valid' ? proved.document : undefined;
    }
  }
}
