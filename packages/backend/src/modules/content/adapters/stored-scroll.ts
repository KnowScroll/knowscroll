import { canonicalSha256, readScroll, type Scroll } from '@knowscroll/scroll-model';

/**
 * A stored document as the Scroll it is, by its shape only: it was proved before it was stored, and stored bytes do not change.
 * `undefined` for anything else, a Scroll in a format of the past included (D-536).
 */
export function readStoredScroll(stored: unknown): Scroll | undefined {
  const read = readScroll(stored);
  return read.kind === 'valid' ? read.scroll : undefined;
}

/** The row a Scroll revision is stored in, as far as it says what the document must be. */
export interface ScrollRow {
  readonly document: unknown;
  readonly document_sha256: string;
}

/** Whether the stored bytes still are what was sealed. They are hashed as they were stored, before a default of today is filled in. */
const isSealed = ({ document, document_sha256 }: ScrollRow): boolean =>
  typeof document === 'object' && canonicalSha256({ ...document, integrity: undefined }) === document_sha256;

/** The Scroll of an exact revision, for a place or a moment that will be kept: the document must be the one its row and the caller name. */
export function readExactScroll(
  row: ScrollRow,
  ref: { readonly assetId: string; readonly assetRevision: number },
): Scroll | undefined {
  const scroll = readStoredScroll(row.document);
  return scroll?.assetId.toLowerCase() === ref.assetId.toLowerCase() &&
    scroll.revision === ref.assetRevision &&
    scroll.integrity.sha256 === row.document_sha256 &&
    isSealed(row)
    ? scroll
    : undefined;
}
