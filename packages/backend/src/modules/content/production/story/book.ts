import type { Staging } from '@knowscroll/scroll-model/stage';
import { sentencesOf } from './fact-check.js';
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

/** What the checks of the facts found wrong in one sentence. */
export interface Doubt {
  readonly sentence: string;
  readonly found: string;
}
/** The doubts that nobody could take out, by the page they stand on. One page can have several. */
export type Doubts = Readonly<Record<string, readonly Doubt[]>>;
const eachOnce = (doubts: readonly Doubt[]): readonly Doubt[] => [
  ...new Map(doubts.map((doubt) => [JSON.stringify([doubt.sentence, doubt.found]), doubt])).values(),
];
export const bothDoubts = (one: Doubts, other: Doubts): Doubts =>
  Object.fromEntries(
    [...new Set([...Object.keys(one), ...Object.keys(other)])].map((id) => [
      id,
      eachOnce([...(one[id] ?? []), ...(other[id] ?? [])]),
    ]),
  );

/** The doubts whose sentence is still told, each on the page where it stands now. That one more check lets such a sentence pass proves nothing. */
export function stillTold(story: WrittenStory, pages: readonly Page[], doubts: Doubts): Doubts {
  const sentences = sentencesOf(story);
  const all = eachOnce(Object.values(doubts).flat());
  return Object.fromEntries(
    pages.flatMap(({ id }, page) => {
      // The title and the line under it stand on the first page.
      const told = sentences.flatMap(({ at, text }) => ((typeof at === 'number' ? at : 0) === page ? [text] : []));
      const here = all.filter(({ sentence }) => told.includes(sentence));
      return here.length === 0 ? [] : [[id, here] as const];
    }),
  );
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
    doubts: stillTold(story, pages, book.doubts),
  };
}

/** Whoever releases the story reads so much about one page, and no more. */
const WHY_LETTERS = 2_000;
/** What is wrong with the picture stands before what is wrong with the words. */
function inDoubt(picture: Verdict | undefined, doubts: readonly Doubt[]): Verdict {
  const found = doubts.map((doubt) => doubt.found).join(' ');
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
