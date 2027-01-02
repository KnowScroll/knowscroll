import { readScroll, SCROLL_SCHEMA, type Scroll, type ScrollOutcome } from '@knowscroll/scroll-model';

/** Where a document is not the shape of a Scroll, and why. */
type ScrollFault = Extract<ScrollOutcome, { kind: 'invalid' }>['faults'][number];

export type ParsedScrollDocument =
  | { readonly kind: 'valid'; readonly document: Scroll }
  /** A format this build does not read. */
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'invalid'; readonly issues: readonly ScrollFault[] };

/**
 * The client's way into an exposure's document, and its trust boundary: structure, bounds and the cheap rules are checked, and what the
 * server proved when the Scroll was admitted is not repeated. A document that is not `valid` is not rendered. Never throws on hostile input.
 */
export function parseScrollDocument(input: unknown): ParsedScrollDocument {
  const named = (input as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof named === 'string' && named !== SCROLL_SCHEMA) return { kind: 'unsupported' };
  const read = readScroll(input);
  return read.kind === 'valid' ? { kind: 'valid', document: read.scroll } : { kind: 'invalid', issues: read.faults };
}
