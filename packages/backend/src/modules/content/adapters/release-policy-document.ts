import { SCROLL_SCHEMA, type Scroll } from '@knowscroll/scroll-model';
import { describeStaging } from '@knowscroll/scroll-model/stage';
import { readStoredScroll } from './stored-scroll.js';

/** The words of a Scroll, what its pictures show included: a name in a picture is read like one in the text. */
const wordsOf = ({ title, dek, paragraphs, questions, staging }: Scroll): string =>
  [
    title,
    dek,
    ...paragraphs.flatMap((paragraph) => (paragraph.kind === 'quote' ? [paragraph.text, paragraph.by] : paragraph.text)),
    ...questions,
    ...Object.values(describeStaging(staging)),
  ].join('\n');

/** What the release policy reads of a stored Scroll (D-418): every word a reader would read in it, or `undefined` when it cannot be read. */
export function policyWordsOf(stored: unknown): string | undefined {
  const scroll = readStoredScroll(stored);
  return scroll?.schemaVersion === SCROLL_SCHEMA ? wordsOf(scroll) : undefined;
}
