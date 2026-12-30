import { bothDoubts, type Doubts } from './book.js';
import { sentencesOf, type Unproven } from './fact-check.js';
import { paragraphIds } from './pages.js';
import { withPagesBack } from './mix-words.js';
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

/** The findings about the pages of `from`, at the places these have among the ones of `to`. */
const movedTo = (to: readonly string[], from: readonly string[], unproven: readonly Unproven[]): readonly Unproven[] =>
  unproven.map((each) => {
    const { at } = each.sentence;
    return typeof at === 'number' ? { ...each, sentence: { ...each.sentence, at: to.indexOf(from[at] ?? '') } } : each;
  });

/**
 * Where a new sentence could not be proven, or code found something wrong, the page gets back the words it had: they were proven before.
 * When these hold the very sentence that is refused now, nothing is won by that, and the finding stays. `left` names the pages of the story by
 * their old ids: a page that went can come back.
 */
export function withOldWords(
  old: WrittenStory,
  left: readonly string[],
  { story, unproven, truth }: Judged,
): Omit<Judged, 'truth'> & { readonly left: readonly string[] } {
  const wrong = new Set([...unproven.map(({ sentence }) => sentence.at), ...truth.map(paragraphOfFault)]);
  const inFrame = (part: 'title' | 'dek'): string =>
    wrong.has(part) || truth.some(({ at }) => at === part) ? old[part] : story[part];
  const mix = withPagesBack(
    old,
    { story, left },
    left.filter((_, at) => wrong.has(at)),
  );
  const safe = { ...story, title: inFrame('title'), dek: inFrame('dek'), paragraphs: mix.paragraphs };
  return { story: safe, unproven: stillIn(safe, movedTo(mix.left, left, unproven)), left: mix.left };
}

/** A title and the line under it cannot be cut out of a story. */
export const isInFrame = ({ sentence }: Unproven): boolean => typeof sentence.at !== 'number';

/** What is wrong and stays, by the page it stands on, for whoever reviews the story. The title and the line under it stand on the first. */
export const doubtsOf = (unproven: readonly Unproven[], ids: readonly string[]): Doubts =>
  unproven
    .map(({ sentence, words, problem }): Doubts => {
      const page = typeof sentence.at === 'number' ? ids[sentence.at] : ids[0];
      return { [page ?? 'p1']: [{ sentence: sentence.text, found: `"${words}": ${problem}` }] };
    })
    .reduce(bothDoubts, {});

/** The findings about a changed story that hold for the story as it was before too, by the pages of that one. */
export function doubtsAbout(old: WrittenStory, left: readonly string[], unproven: readonly Unproven[]): Doubts {
  const ids = paragraphIds(old);
  return doubtsOf(stillIn(old, movedTo(ids, left, unproven)), ids);
}
