import type { Staging } from '@knowscroll/scroll-model/stage';
import { followWords } from './follow-words.js';
import { pagesOf, type Page } from './pages.js';
import { withRepeats, type Seen, type Verdict, type Verdicts } from './picture-check.js';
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
  readonly doubts: Doubts;
}

/** What the checks of the facts found wrong and nobody could take out, by the page it stands on. One page can have several. */
export type Doubts = Readonly<Record<string, readonly string[]>>;
export const bothDoubts = (one: Doubts, other: Doubts): Doubts =>
  Object.fromEntries(
    [...new Set([...Object.keys(one), ...Object.keys(other)])].map((id) => [
      id,
      [...new Set([...(one[id] ?? []), ...(other[id] ?? [])])],
    ]),
  );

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

/** Whoever releases the story reads so much about one page, and no more. */
const WHY_LETTERS = 2_000;
/** What is wrong with the picture stands before what is wrong with the words. */
function inDoubt(picture: Verdict | undefined, doubts: readonly string[]): Verdict {
  const found = doubts.join(' ');
  const why =
    picture === undefined || picture.verdict === 'good'
      ? `The words are in doubt, not the picture: ${found}`
      : `${picture.why} The words are in doubt too: ${found}`;
  return { verdict: 'false', why: why.slice(0, WHY_LETTERS), do: picture?.do ?? '' };
}

/** The verdicts with the repeats and the doubts among them: whoever reviews the story, and the rule it is released by, hear of all in the same way. */
export function verdictsOf({ staging, verdicts, doubts }: Book): Verdicts {
  const pictures = withRepeats(staging, verdicts);
  const doubted = Object.entries(doubts).map(([id, found]) => [id, inDoubt(pictures[id], found)] as const);
  return { ...pictures, ...Object.fromEntries(doubted) };
}
