import type { ReviewShow } from '@knowscroll/contracts';
import type { Scroll } from '@knowscroll/scroll-model';

/** A passage a part cites, word for word, and the title of the page it comes from. */
export interface SourcedPassage {
  readonly quote: string;
  readonly source: string;
}

/** One part of the Scroll with what it cites and a name an operator can find it by. */
export interface SourcedPart {
  readonly partId: string;
  readonly label: string;
  readonly passages: readonly SourcedPassage[];
}

/** Where the cited passages go on the page: under the paragraph they belong to, and the rest at the end. */
export interface SourcesIndex {
  readonly under: (paragraphId: string) => readonly SourcedPart[];
  /** The parts that no paragraph is, in the order the provenance gave them. */
  readonly rest: readonly SourcedPart[];
}

/** The first words of a text, for naming a paragraph. */
function openingWords(text: string, count = 6): string {
  const words = text.trim().split(/\s+/u);
  return words.length <= count ? words.join(' ') : `${words.slice(0, count).join(' ')}…`;
}

/** Sorts the passages each part cites onto the page. Pure. */
export function sourcesIndexOf({ paragraphs }: Scroll, parts: ReviewShow['parts']): SourcesIndex {
  const names = new Map(
    paragraphs.map(({ id, text }, index) => [id, `Paragraph ${String(index + 1)}: ${openingWords(text)}`]),
  );
  const sourced = parts.map((part): SourcedPart => ({ ...part, label: names.get(part.partId) ?? part.partId }));
  return {
    under: (paragraphId) => sourced.filter(({ partId }) => partId === paragraphId && names.has(partId)),
    rest: sourced.filter(({ partId }) => !names.has(partId)),
  };
}
