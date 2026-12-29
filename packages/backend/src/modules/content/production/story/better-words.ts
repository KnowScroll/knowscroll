import { retold, verdictsOf, type Book } from './book.js';
import type { Fitted } from './fit-words.js';
import { withPagesBack } from './mix-words.js';
import { badness } from './picture-check.js';
import type { WrittenStory } from './story-writer.js';

const wasRight = ({ verdicts, doubts }: Book, id: string): boolean =>
  verdicts[id]?.verdict === 'good' && !(id in doubts);

/**
 * A page keeps the words that its picture was right with when the new ones fit it less well. `judged` is the story in its new words, after
 * its pictures were compared with them.
 */
export function withBetterWords(
  { before, from }: Fitted,
  judged: Book,
  isRight: (story: WrittenStory) => boolean,
): Book {
  const worse = judged.pages.flatMap(({ id, text }, at) => {
    const old = before.pages.find((page) => page.id === from[at]);
    const isWorse = (judged.verdicts[id]?.verdict ?? 'good') !== 'good';
    return old !== undefined && isWorse && old.text !== text && wasRight(before, old.id) ? [old.id] : [];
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
  const doubts = { ...known(book.doubts, judged.doubts), ...judged.doubts };
  const mix = { ...book, verdicts: known(book.verdicts, judged.verdicts), doubts };
  return badness(verdictsOf(mix)) < badness(verdictsOf(judged)) ? mix : judged;
}
