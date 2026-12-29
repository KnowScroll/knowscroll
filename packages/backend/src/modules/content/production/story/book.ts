import type { Staging } from '@knowscroll/scroll-model/stage';
import { followWords } from './follow-words.js';
import { pagesOf, type Page } from './pages.js';
import { withRepeats, type Seen, type Verdicts } from './picture-check.js';
import type { SketchedPages } from './sketch/sketch-check.js';
import type { WrittenStory } from './story-writer.js';

/** A story with its pictures, page by page. */
export interface Book {
  readonly story: WrittenStory;
  readonly pages: readonly Page[];
  readonly staging: Staging;
  readonly seen: Seen;
  /** What the readers said of each picture by itself. That it comes twice depends on the pages that are left, so it is counted when it is asked. */
  readonly verdicts: Verdicts;
  readonly sketched: SketchedPages;
  /** What the last check of the facts found wrong and nobody could take out, by the page it stands on. */
  readonly doubts: Readonly<Record<string, string>>;
}

/** The same book in other words. `left` names the pages it still has by their old ids. Null when its pictures cannot follow. */
export function retold(book: Book, story: WrittenStory, left: readonly string[]): Book | null {
  const pages = pagesOf(story);
  const staging = pages.length === left.length ? followWords(book.staging, left, { title: story.title, pages }) : null;
  if (staging === null) return null;
  const moved = <Value>(all: Readonly<Record<string, Value>>): Readonly<Record<string, Value>> =>
    Object.fromEntries(
      left.flatMap((id, index) => {
        const [value, now] = [all[id], pages[index]?.id];
        return value === undefined || now === undefined ? [] : [[now, value]];
      }),
    );
  return {
    story,
    pages,
    staging,
    seen: moved(book.seen),
    verdicts: moved(book.verdicts),
    sketched: moved(book.sketched),
    doubts: moved(book.doubts),
  };
}

/** The verdicts with the repeats and the doubts among them: whoever reviews the story, and the rule it is released by, hear of all in the same way. */
export const verdictsOf = ({ staging, verdicts, doubts }: Book): Verdicts => ({
  ...withRepeats(staging, verdicts),
  ...Object.fromEntries(Object.entries(doubts).map(([id, why]) => [id, { verdict: 'false' as const, why, do: '' }])),
});
