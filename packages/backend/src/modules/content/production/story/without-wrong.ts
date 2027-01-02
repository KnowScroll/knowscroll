import { SCROLL_SIZE } from '@knowscroll/scroll-model';
import type { Fault } from '@knowscroll/scroll-model/admission';
import { countWords } from '@knowscroll/scroll-model/producer';
import { splitSentences } from '../../domain/ask-support.js';
import type { Unproven } from './fact-check.js';
import { strongIn, type WrittenStory } from './story-writer.js';
import { paragraphOfFault } from './word-faults.js';

/** It points at somebody or something that was named before: when that is cut, it points at the wrong one. */
const POINTS_BACK = /\b(?:he|she|they|it|him|her|them|his|its|their|this|that|these|those|there|so)\b/iu;

/** What is left of a paragraph: also without the sentences that lean on one that is gone. */
export function withoutSentences(text: string, wrong: ReadonlySet<string>): string {
  let cut = false;
  const kept = splitSentences(text).filter((sentence) => {
    const goes = wrong.has(sentence) || (cut && POINTS_BACK.test(sentence));
    cut ||= goes;
    return !goes;
  });
  return kept.join(' ');
}

const QUESTION = /^questions\.(\d+)$/u;
/** The question a fault lies in, or null when it lies somewhere else. */
export const questionOfFault = ({ at }: Fault): number | null => {
  const found = QUESTION.exec(at)?.[1];
  return found === undefined ? null : Number(found);
};

/** A story of which only some paragraphs are left, and the places these had before. */
export interface Shorter {
  readonly story: WrittenStory;
  readonly kept: readonly number[];
}

/** A line that somebody understands who has read nothing yet: a whole thought of some length that leans on none before it. */
const LINE_WORDS = { least: 6, most: 18 } as const;
const LEANS_BACK =
  /^(?:and|but|or|yet|then|now|still|also|instead|by then|after that|soon|later|again|another|both|inside|here)\b|\bthe same\b/iu;
/** Names: words with a capital that do not begin a sentence. */
const namesIn = (text: string): readonly string[] => text.match(/(?<=[\p{L}\p{N},;] )\p{Lu}\p{L}+/gu) ?? [];
const standsAlone = (sentence: string): boolean => {
  const words = countWords(sentence);
  return (
    words >= LINE_WORDS.least &&
    words <= LINE_WORDS.most &&
    sentence.length <= SCROLL_SIZE.dekLetters &&
    !POINTS_BACK.test(sentence) &&
    !LEANS_BACK.test(sentence)
  );
};
/**
 * A line for under the title, from the story itself: its sentences are proven. Not the very first, which the reader meets next, and nothing
 * from the second half, which would tell how it ends. Rather one without anybody whom only an earlier line has introduced; but a name that is not
 * known yet is better than no story. Empty when none stands alone.
 */
function lineFrom({ title, paragraphs }: Pick<WrittenStory, 'title' | 'paragraphs'>): string {
  const early = paragraphs.slice(0, Math.floor(paragraphs.length / 2));
  const sentences = early.flatMap((paragraph) => ('quote' in paragraph ? [] : splitSentences(paragraph.text)));
  const isAboutStrangers = (sentence: string, at: number): boolean =>
    sentences
      .slice(0, at)
      .flatMap(namesIn)
      .some((name) => sentence.includes(name) && !title.includes(name));
  const lines = sentences.flatMap((sentence, at) =>
    at > 0 && standsAlone(sentence) ? [{ sentence, isPlain: !isAboutStrangers(sentence, at) }] : [],
  );
  return (lines.find(({ isPlain }) => isPlain) ?? lines[0])?.sentence ?? '';
}

/**
 * The last resort: takes out the unproven sentences and the paragraphs and questions that code found wrong. When nothing is left of the line
 * under the title, a line of the story stands there. Null when the title is wrong, or every question, because a story cannot do without them.
 */
export function withoutWrong(
  story: WrittenStory,
  unproven: readonly Unproven[],
  faults: readonly Fault[],
): Shorter | null {
  const asked = new Set(faults.map(questionOfFault));
  const questions = story.questions.filter((_, index) => !asked.has(index));
  const isDek = ({ at }: Fault): boolean => at === 'dek';
  const places = faults.filter((fault) => questionOfFault(fault) === null && !isDek(fault)).map(paragraphOfFault);
  const wrongAt = (at: number | 'title' | 'dek'): ReadonlySet<string> =>
    new Set(unproven.filter(({ sentence }) => sentence.at === at).map(({ sentence }) => sentence.text));
  if (places.includes(null) || wrongAt('title').size > 0 || questions.length === 0) return null;
  const left = story.paragraphs.map((paragraph, at) => {
    if (places.includes(at)) return null;
    const wrong = wrongAt(at);
    if (wrong.size === 0) return paragraph;
    if ('quote' in paragraph) return null;
    const text = withoutSentences(paragraph.text, wrong);
    return text === '' ? null : { ...paragraph, text, strong: strongIn(text, paragraph.strong) };
  });
  const paragraphs = left.flatMap((paragraph) => paragraph ?? []);
  const dek =
    (faults.some(isDek) ? '' : withoutSentences(story.dek, wrongAt('dek'))) ||
    lineFrom({ title: story.title, paragraphs });
  if (dek === '') return null;
  return {
    story: { ...story, dek, questions, paragraphs },
    kept: left.flatMap((paragraph, at) => (paragraph === null ? [] : [at])),
  };
}
