import { story } from '@knowscroll/design-tokens';
import type { Scroll, ScrollParagraph } from '@knowscroll/scroll-model';

/** How a paragraph is set. */
export type RowKind = 'told' | 'short' | 'last' | 'quote';

const wordCount = (text: string): number => text.trim().split(/\s+/u).length;

export function rowKindOf(paragraph: ScrollParagraph, isLast: boolean): RowKind {
  if (paragraph.kind === 'quote') return 'quote';
  if (isLast) return 'last';
  return wordCount(paragraph.text) <= story.shortWords ? 'short' : 'told';
}

export const rowKindsOf = ({ paragraphs }: Pick<Scroll, 'paragraphs'>): readonly RowKind[] =>
  paragraphs.map((paragraph, index) => rowKindOf(paragraph, index === paragraphs.length - 1));

export interface Run {
  readonly text: string;
  readonly strong: boolean;
}

/** Cuts a text into plain and strong runs. Strong words stand in the text as they are written; each is found once, from left to right. */
export function runsOf(text: string, strong: readonly string[]): readonly Run[] {
  const runs: Run[] = [];
  let from = 0;
  for (const words of [...strong].sort((one, other) => text.indexOf(one) - text.indexOf(other))) {
    const at = text.indexOf(words, from);
    if (at < 0) continue;
    if (at > from) runs.push({ text: text.slice(from, at), strong: false });
    runs.push({ text: words, strong: true });
    from = at + words.length;
  }
  if (from < text.length) runs.push({ text: text.slice(from), strong: false });
  return runs;
}

/** The words of a quotation, with its marks, each with the space after it. */
export function quotedWords(text: string): readonly string[] {
  const words = `“${text}”`.split(' ');
  return words.map((word, index) => (index < words.length - 1 ? `${word} ` : word));
}
