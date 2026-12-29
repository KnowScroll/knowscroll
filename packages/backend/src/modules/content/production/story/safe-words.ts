import { sentencesOf, type Unproven } from './fact-check.js';
import { paragraphIds } from './pages.js';
import type { Judged } from './prove-story.js';
import type { WrittenStory } from './story-writer.js';
import { paragraphOfFault } from './word-faults.js';

/** The findings about sentences that this story really has, at the place where they were found. */
const stillIn = (story: WrittenStory, unproven: readonly Unproven[]): readonly Unproven[] => {
  const sentences = sentencesOf(story);
  return unproven.filter(({ sentence }) =>
    sentences.some(({ at, text }) => at === sentence.at && text === sentence.text),
  );
};

/**
 * Where a new sentence could not be proven, or code found something wrong, the page gets back the words it had: they were proven before.
 * When these hold the very sentence that is refused now, nothing is won by that, and the finding stays.
 */
export function withOldWords(old: WrittenStory, left: readonly string[], { story, unproven, truth }: Judged): Judged {
  const before = new Map(paragraphIds(old).map((id, at) => [id, old.paragraphs[at]]));
  const wrong = new Set([...unproven.map(({ sentence }) => sentence.at), ...truth.map(paragraphOfFault)]);
  const inFrame = (part: 'title' | 'dek'): string =>
    wrong.has(part) || truth.some(({ at }) => at === part) ? old[part] : story[part];
  const paragraphs = story.paragraphs.map((paragraph, at) =>
    wrong.has(at) ? (before.get(left[at] ?? '') ?? paragraph) : paragraph,
  );
  const safe = { ...story, title: inFrame('title'), dek: inFrame('dek'), paragraphs };
  return { story: safe, unproven: stillIn(safe, unproven), truth };
}

/** A title and the line under it cannot be cut out of a story. */
export const isInFrame = ({ sentence }: Unproven): boolean => typeof sentence.at !== 'number';

/** What is wrong and stays, by the page it stands on, for whoever reviews the story. The title and the line under it stand on the first. */
export const doubtsOf = (unproven: readonly Unproven[], ids: readonly string[]): Readonly<Record<string, string>> =>
  Object.fromEntries(
    unproven.map(({ sentence, words, problem }) => [
      (typeof sentence.at === 'number' ? ids[sentence.at] : ids[0]) ?? 'p1',
      `The words are in doubt, not the picture: "${words}": ${problem}`,
    ]),
  );

/** The findings about a changed story that hold for the story as it was before too, by the pages of that one. */
export function doubtsAbout(
  old: WrittenStory,
  left: readonly string[],
  unproven: readonly Unproven[],
): Readonly<Record<string, string>> {
  const ids = paragraphIds(old);
  const there = unproven.map((each) => {
    const { at } = each.sentence;
    return typeof at === 'number' ? { ...each, sentence: { ...each.sentence, at: ids.indexOf(left[at] ?? '') } } : each;
  });
  return doubtsOf(stillIn(old, there), ids);
}
