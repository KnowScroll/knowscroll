import { splitSentences } from '../../domain/ask-support.js';
import { bothDoubts, type Doubts } from './book.js';
import { sentencesOf, type Unproven } from './fact-check.js';
import { paragraphIds } from './pages.js';
import { withPagesBack } from './mix-words.js';
import type { Judged } from './prove-story.js';
import { wordsOfParagraph, type WrittenStory } from './story-writer.js';
import { withoutSentences } from './without-wrong.js';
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

/** Words with a capital in a row: a full name, and now and then only the first word of a sentence before another name. */
const FULL_NAME = /\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)+/gu;
/** Of "Lee's" only "Lee", and "O'Brien" whole. */
const WORD = /\p{L}[\p{L}-]*(?:['’](?!s\b)\p{L}+)*/gu;

/** Whether these sentences are the only ones that give somebody's full name, and the rest goes on with a part of it, such as "Lee". */
function aloneNameSomebody(sentences: string, rest: string): boolean {
  const words = new Set(rest.match(WORD));
  return (sentences.match(FULL_NAME) ?? []).some((found) => {
    // A word that the story also writes small is no name.
    const name = found.split(' ').filter((part) => !words.has(part.toLowerCase()));
    return name.length > 1 && !rest.includes(name.join(' ')) && name.some((part) => words.has(part));
  });
}

/**
 * The findings that stay as doubts, because a cut would do more harm: nobody can cut a title or the line under it, and without the sentence that
 * says who Lee Sedol is no reader knows who "Lee" is. Here a check refuses words that passed every check before, so it may well be the one that is wrong.
 */
export function notToCut(story: WrittenStory, unproven: readonly Unproven[]): ReadonlySet<Unproven> {
  const saysWho = ({ sentence: { at } }: Unproven): boolean => {
    const own = story.paragraphs[Number(at)];
    if (own === undefined || 'quote' in own) return false;
    const wrong = new Set(unproven.filter(({ sentence }) => sentence.at === at).map(({ sentence }) => sentence.text));
    const kept = withoutSentences(own.text, wrong);
    const others = story.paragraphs.filter((paragraph) => paragraph !== own).map(wordsOfParagraph);
    const gone = splitSentences(own.text).filter((sentence) => !kept.includes(sentence));
    return aloneNameSomebody(gone.join(' '), [kept, ...others].join(' '));
  };
  return new Set(unproven.filter((each) => typeof each.sentence.at !== 'number' || saysWho(each)));
}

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
