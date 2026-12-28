import { canonicalSha256, canonicalSize } from '../canonical.js';
import { INTEGRITY_METHOD } from '../document.js';
import { checkStaging, type StagedParagraph } from '../stage/check/index.js';
import { SCROLL_SIZE, type Paragraph, type Scroll, type ScrollParts } from './document.js';
import { readScroll, type ScrollOutcome } from './read.js';

const invalid = (at: string, problem: string): ScrollOutcome => ({ kind: 'invalid', faults: [{ at, problem }] });

const hashOf = (scroll: ScrollParts): string => canonicalSha256({ ...scroll, integrity: undefined });

/** Closes a Scroll with the hash of its content. */
export const sealScroll = (parts: ScrollParts): Scroll => ({
  ...parts,
  integrity: { method: INTEGRITY_METHOD, sha256: hashOf(parts) },
});

export const stagedParagraphs = (paragraphs: readonly Paragraph[]): readonly StagedParagraph[] =>
  paragraphs.map(({ id, text, kind }) => ({ id, text, quote: kind === 'quote' }));

/** Everything code can know about a Scroll, asked before it is stored: its size, its shape, its ids, its pictures and its hash. */
export function checkScroll(input: unknown): ScrollOutcome {
  try {
    if (canonicalSize(input) > SCROLL_SIZE.bytes) return invalid('', 'the document is too large');
  } catch {
    return invalid('', 'this is not a document');
  }
  const read = readScroll(input);
  if (read.kind === 'invalid') return read;
  const { scroll } = read;
  const ids = scroll.paragraphs.map((paragraph) => paragraph.id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice !== undefined) return invalid('paragraphs', `two paragraphs have the id ${twice}`);
  const astray = scroll.paragraphs.findIndex(
    (paragraph) => paragraph.kind === 'told' && paragraph.strong.some((words) => !paragraph.text.includes(words)),
  );
  if (astray >= 0) return invalid(`paragraphs.${String(astray)}.strong`, 'these words are not in the text');
  const staged = checkStaging(scroll.staging, scroll.title, stagedParagraphs(scroll.paragraphs));
  if (!staged.ok)
    return { kind: 'invalid', faults: staged.faults.map((fault) => ({ ...fault, at: `staging.${fault.at}` })) };
  return scroll.integrity.sha256 === hashOf(scroll) ? read : invalid('integrity', 'the hash does not fit the content');
}
