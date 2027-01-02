import { showsNothing, wordsOfParagraph, type WrittenStory } from './story-writer.js';

/** A story is a picture book: each paragraph is a page with a picture of its own. Whoever makes the pictures works on pages. */
export interface Page {
  /** The id of the paragraph, and of its picture. */
  readonly id: string;
  readonly text: string;
  /** What somebody standing there has before their eyes. Empty when nobody has said it. */
  readonly see: string;
  /** The words of a quotation fill the screen. */
  readonly quote: boolean;
}

/** The ids of the paragraphs, in order. */
export const paragraphIds = ({ paragraphs }: WrittenStory): readonly string[] =>
  paragraphs.map((_, index) => `p${String(index + 1)}`);

export const pagesOf = ({ paragraphs }: WrittenStory): readonly Page[] =>
  paragraphs.map((paragraph, index) => ({
    id: `p${String(index + 1)}`,
    text: wordsOfParagraph(paragraph),
    see: showsNothing(paragraph) ? '' : paragraph.see,
    quote: 'quote' in paragraph,
  }));

/** The pages as every model that works on the pictures reads them. */
export const pageLines = (pages: readonly Page[]): string =>
  pages
    .map(
      ({ id, text, see, quote }) =>
        `${id}${quote ? ' (quotation)' : ''}: ${text}${quote || see === '' ? '' : `\n  [picture: ${see}]`}`,
    )
    .join('\n');
