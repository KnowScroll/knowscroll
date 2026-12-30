import { bothDoubts, retold, verdictsOf, type Book } from './book.js';
import type { Fitted } from './fit-words.js';
import { withPagesBack } from './mix-words.js';
import { badness, isHarder, type Verdict } from './picture-check.js';
import type { WrittenStory } from './story-writer.js';

/**
 * A page that kept its words was compared with its picture once more. What was found then holds for the book before too: only so can the two be
 * weighed against each other.
 */
export function readAgain({ before, after, from }: Fitted, judged: Book): Fitted {
  const textOf = new Map(before.pages.map(({ id, text }) => [id, text]));
  const same = judged.pages.flatMap(({ id, text }, at) => {
    const [old = '', verdict] = [from[at], judged.verdicts[id]];
    return verdict !== undefined && textOf.get(old) === text ? [[old, verdict] as const] : [];
  });
  return { before: { ...before, verdicts: { ...before.verdicts, ...Object.fromEntries(same) } }, after, from };
}

/** Whether the picture went better with the old words. Words in doubt do not come back. */
function wentBetter({ verdicts, doubts }: Book, id: string, now: Verdict | undefined): boolean {
  const old = verdicts[id];
  return old !== undefined && now !== undefined && !(id in doubts) && isHarder(now, old);
}

/**
 * A page keeps the words that went better with its picture. `judged` is the story in its new words, after
 * its pictures were compared with them.
 */
export function withBetterWords(
  { before, from }: Fitted,
  judged: Book,
  isRight: (story: WrittenStory) => boolean,
): Book {
  const worse = judged.pages.flatMap(({ id, text }, at) => {
    const old = before.pages.find((page) => page.id === from[at]);
    return old !== undefined && old.text !== text && wentBetter(before, old.id, judged.verdicts[id]) ? [old.id] : [];
  });
  if (worse.length === 0) return judged;
  const { paragraphs, left, back } = withPagesBack(before.story, { story: judged.story, left: from }, worse);
  const story = { ...judged.story, paragraphs };
  // From the pictures as they were: what an old line names on its picture may be gone from the ones of the new line.
  const book = isRight(story) ? retold(before, story, left) : null;
  if (book === null) return judged;
  /** What is known of each page in the words it has now. */
  const known = <Value>(kept: Readonly<Record<string, Value>>, now: Readonly<Record<string, Value>>) =>
    Object.fromEntries(
      book.pages.flatMap(({ id }, at) => {
        const old = left[at] ?? '';
        const value = back.has(old) ? kept[id] : now[judged.pages[from.indexOf(old)]?.id ?? ''];
        return value === undefined ? [] : [[id, value] as const];
      }),
    );
  // A doubt about the new title stands on the first page, whichever words that has.
  const doubts = bothDoubts(known(book.doubts, judged.doubts), judged.doubts);
  const mix = { ...book, verdicts: known(book.verdicts, judged.verdicts), doubts };
  return badness(verdictsOf(mix)) < badness(verdictsOf(judged)) ? mix : judged;
}
