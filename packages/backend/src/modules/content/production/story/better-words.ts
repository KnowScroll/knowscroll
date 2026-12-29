import { retold, type Book } from './book.js';
import type { Fitted } from './fit-words.js';
import type { Page } from './pages.js';
import type { WrittenStory } from './story-writer.js';
import { sharedBy } from './word-faults.js';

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
  const back = new Map(
    judged.pages.flatMap(({ id, text }, at) => {
      const old = before.pages.find((page) => page.id === from[at]);
      const isWorse = (judged.verdicts[id]?.verdict ?? 'good') !== 'good';
      return old !== undefined && isWorse && old.text !== text && wasRight(before, old.id)
        ? [[id, old.id] as const]
        : [];
    }),
  );
  if (back.size === 0) return judged;
  const paragraphs = judged.pages.flatMap(({ id }, at) => {
    const old = back.get(id);
    const paragraph =
      old === undefined
        ? judged.story.paragraphs[at]
        : before.story.paragraphs[before.pages.findIndex((page) => page.id === old)];
    return paragraph === undefined ? [] : [paragraph];
  });
  const story = { ...judged.story, paragraphs };
  // From the pictures as they were: what an old line names on its picture may be gone from the ones of the new line.
  const book = isRight(story) ? retold(before, story, from) : null;
  if (book === null) return judged;
  const verdicts = Object.fromEntries(
    judged.pages.flatMap(({ id }) => {
      const verdict = back.has(id) ? book.verdicts[id] : judged.verdicts[id];
      return verdict === undefined ? [] : [[id, verdict]];
    }),
  );
  return { ...book, verdicts, doubts: judged.doubts };
}

/** So much of the old words has to be left in the new ones for a page to tell the same. */
const STILL_THE_SAME = 0.75;
/** Half a sentence more under a picture that was right does not make it wrong. Every other page with new words is compared again. */
export function needsAnotherLook({ before, after, from }: Fitted): (page: Page) => boolean {
  return ({ id, text }) => {
    const old = before.pages.find((page) => page.id === from[after.pages.findIndex((each) => each.id === id)]);
    if (old === undefined) return true;
    if (old.text === text) return false;
    return !wasRight(before, old.id) || sharedBy(old.text, text).share < STILL_THE_SAME;
  };
}
