import { countWords } from '@knowscroll/scroll-model/producer';
import { mentionsWebAddress, type Fault } from '@knowscroll/scroll-model/admission';
import { bannedNames } from '../banned-names.js';
import {
  showsNothing,
  STORY_LIMITS,
  wordsOfParagraph,
  type StoryWriterInput,
  type WrittenStory,
} from './story-writer.js';
import { INSIDE_PAGES, insideOnes } from './inside-pages.js';
import { quotationFault } from './quotation.js';
import { datesIn, listedByDate, MOST_DATES, MOST_DATES_ON_A_PAGE } from './story-dates.js';
import { copiedFrom, wrongFigures } from './words-check.js';

/** What code can know about the words, without asking a model. Whether a sentence is true is the question of `fact-check.ts`. */
export interface WordFaults {
  /** Wrong figures, copies, quotations nobody said, a thing told twice. What stays wrong after the repairs is cut out. */
  readonly truth: readonly Fault[];
  /** Lengths, tone, heavy words, too many numbers. The repair is told of them; what stays is for the review to weigh. */
  readonly style: readonly Fault[];
}

const SCHOOL_WORDS =
  /\b(in short|this shows|this means that|notice (?:how|that)|imagine|it turns out|little did|in conclusion|lesson|learn(?:ed|t)? (?:how|that|about)|understand(?:ing)?|explore|fascinating|remarkabl[ey]|crucial|pivotal|testament)\b/iu;
const ABOUT_ITSELF =
  /\b(you could draw|look (?:again|once more|closely)|read (?:the|that|this|it) [\w ,]*(?:again|once more|slowly)|(?:part|rest|end|beginning) of (?:the|this|our) story|(?:this|our) story|in this (?:scene|picture|drawing)|the reader|the (?:sources?|passages?|records?) (?:do|does|did|say|says)|(?:is|are|was) not (?:given|recorded in the sources?))\b/iu;
const TITLE_QUESTION = /^(why|how|when|what|who|where|which)\b/iu;

const longWords = (text: string): ReadonlySet<string> => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
/** In how many words two texts are the same, and how much that is of the shorter and of the longer one. */
export function sharedBy(one: string, other: string): Readonly<Record<'words' | 'share' | 'ofLonger', number>> {
  const [some, others] = [longWords(one), longWords(other)];
  const words = [...some].filter((word) => others.has(word)).length;
  const [shorter, longer] = [Math.min(some.size, others.size), Math.max(some.size, others.size)];
  return { words, share: words / Math.max(1, shorter), ofLonger: words / Math.max(1, longer) };
}
const SAME = { anywhere: 0.75, neighbours: 0.5, sight: 0.8, words: 4 };
/** Two paragraphs that share most of their words tell the reader one thing twice. Side by side it takes fewer to notice. */
function sayTheSame(paragraphs: WrittenStory['paragraphs'], before: number, index: number): boolean {
  const [one, other] = [paragraphs[before], paragraphs[index]];
  if (one === undefined || other === undefined) return false;
  const { words, share } = sharedBy(wordsOfParagraph(one), wordsOfParagraph(other));
  return words >= SAME.words && share >= (index - before === 1 ? SAME.neighbours : SAME.anywhere);
}
/** An earlier paragraph that lets the reader see the very same thing. The last one may: a story often ends on the thing it began with. */
function seenBefore(paragraphs: WrittenStory['paragraphs'], index: number): number {
  const see = paragraphs[index]?.see ?? '';
  return paragraphs.findIndex((paragraph, before) => {
    if (before >= index || index === paragraphs.length - 1) return false;
    const { words, share } = sharedBy(paragraph.see, see);
    return words >= SAME.words && share >= SAME.sight;
  });
}

/** Paragraphs that say of themselves that there is nothing new to see, and are too long to stand under the picture before. The words of a quotation are its picture. */
const heldFaults = (story: WrittenStory): readonly Fault[] =>
  story.paragraphs.flatMap((paragraph, index) =>
    !('quote' in paragraph) && showsNothing(paragraph)
      ? [
          {
            at: `paragraphs.${String(index)}`,
            problem:
              'every paragraph has a picture of its own: tell something that we can see here and say it in "see", or put the one thing that counts into the paragraph before, and send all paragraphs again',
          },
        ]
      : [],
  );

/** The words that make a paragraph heavy, longest first; none when it reads as people talk. Names cannot be said more simply. */
export function heavyWords(text: string): readonly string[] {
  const words = (text.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => /^\p{Ll}/u.test(word));
  const letters = words.reduce((sum, word) => sum + word.length, 0);
  if (words.length < 6 || letters / words.length <= STORY_LIMITS.letters) return [];
  return [...new Set(words)].toSorted((one, other) => other.length - one.length).slice(0, 4);
}

/** What is wrong with the length and the number of things in the whole. */
function measureFaults({ paragraphs }: WrittenStory): readonly Fault[] {
  const total = paragraphs.reduce((sum, paragraph) => sum + countWords(wordsOfParagraph(paragraph)), 0);
  const figures = paragraphs.flatMap((paragraph) => wordsOfParagraph(paragraph).match(/\d[\d,.]*/gu) ?? []).length;
  const quotations = paragraphs.filter((paragraph) => 'quote' in paragraph).length;
  const dates = paragraphs.flatMap((paragraph) => datesIn(wordsOfParagraph(paragraph))).length;
  const inside = insideOnes(paragraphs);
  const { words, paragraphs: pages } = STORY_LIMITS;
  const wrong = [
    total < words.allowed[0] || total > words.allowed[1]
      ? `${String(total)} words in all; it must be ${words.asked.join(' to ')}`
      : null,
    figures > STORY_LIMITS.figures
      ? `${String(figures)} numbers and dates; keep the ten that the story turns on, never more than ${String(STORY_LIMITS.figures)}`
      : null,
    dates > MOST_DATES
      ? `${String(dates)} dates, and it reads like a list of them; keep the five that the story turns on, and leave out what happened on the other days`
      : null,
    quotations > 2 ? 'more than two quotations' : null,
    inside.length > INSIDE_PAGES.paragraphs
      ? `${String(inside.length)} of them (${inside.join(', ')}) play inside a thing; at most ${String(INSIDE_PAGES.paragraphs)} may. Keep the steps that the story turns on, tell what people did out in the world instead of the others, and send all paragraphs again`
      : null,
    paragraphs.length < pages.min || paragraphs.length > pages.max
      ? `${String(paragraphs.length)} paragraphs; it must be ${String(pages.min)} to ${String(pages.max)}`
      : null,
  ];
  return wrong.flatMap((problem) => (problem === null ? [] : [{ at: 'paragraphs', problem }]));
}

/** What is wrong with the length, the sight and the sound of one paragraph. */
function paragraphFaults(paragraphs: WrittenStory['paragraphs'], index: number): readonly string[] {
  const paragraph = paragraphs[index];
  if (paragraph === undefined) return [];
  const isQuote = 'quote' in paragraph;
  const text = wordsOfParagraph(paragraph);
  const [count, most] = [countWords(text), isQuote ? STORY_LIMITS.quoteWords : STORY_LIMITS.paragraphWords];
  const earlier = seenBefore(paragraphs, index);
  const always = [
    count > most ? `${String(count)} words; at most ${String(most)}` : null,
    earlier >= 0
      ? `it lets us see the same as paragraph ${String(earlier)} ("${paragraph.see}"). Tell what is different now and let us see that, or join the two and send all paragraphs again`
      : null,
  ];
  const heavy = heavyWords(text);
  const [school, aside] = [SCHOOL_WORDS.exec(text), ABOUT_ITSELF.exec(text)];
  const told = [
    heavy.length > 0
      ? `it reads like an encyclopedia (${heavy.join(', ')}). Say what happens in short everyday words, or leave the paragraph out`
      : null,
    school === null ? null : `"${school[0]}" sounds like school; say it another way`,
    text.includes('?') ? 'no questions to the reader' : null,
    aside === null ? null : `"${aside[0]}" talks about the telling; just tell`,
    datesIn(text).length > MOST_DATES_ON_A_PAGE
      ? 'it tells of three days, and a page is one moment: keep the one that we see and leave the others out'
      : null,
  ];
  // Nobody can be asked to say it better who said it long ago.
  return [...always, ...(isQuote ? [] : told)].filter((problem) => problem !== null);
}

/** What makes a text weaker and not wrong. */
const styleFaults = (story: WrittenStory): readonly Fault[] => [
  ...measureFaults(story),
  ...story.paragraphs.flatMap((_, index) =>
    paragraphFaults(story.paragraphs, index).map((problem) => ({ at: `paragraphs.${String(index)}`, problem })),
  ),
  ...heldFaults(story),
  ...listedByDate(story.paragraphs.map(wordsOfParagraph)).map((index) => ({
    at: `paragraphs.${String(index)}`,
    problem: 'the third paragraph in a row that begins with a date: begin with somebody who does something',
  })),
  ...(TITLE_QUESTION.test(story.title) || /[:?]/u.test(story.title)
    ? [{ at: 'title', problem: 'a title is a thing or a moment: no question word, no colon, no question mark' }]
    : []),
];

/** What may never reach a reader. */
function truthFaults(story: WrittenStory, input: StoryWriterInput): Fault[] {
  const passages = new Map(input.passages.map((passage) => [passage.handle, passage.text]));
  const all = [...passages.values()];
  const names = bannedNames({ sources: input.pages });
  const faults: Fault[] = [];
  const check = (at: string, text: string, quotes: readonly string[], isQuote: boolean): void => {
    const figures = wrongFigures(text, quotes);
    if (figures.length > 0)
      faults.push({ at, problem: `the cited passages do not write these figures so: ${figures.join(', ')}` });
    if (!isQuote)
      for (const run of copiedFrom(text, all, STORY_LIMITS.copyRun))
        faults.push({ at, problem: `copied from a passage: "${run}". Say it in your own words` });
    for (const name of names) if (name.pattern.test(text)) faults.push({ at, problem: name.hint });
    if (mentionsWebAddress(text))
      faults.push({
        at,
        problem: 'it holds a web address, and no Scroll may. Call the page by its name, without the ending',
      });
  };
  check('title', story.title, all, false);
  check('dek', story.dek, all, false);
  story.questions.forEach((question, index) => {
    check(`questions.${String(index)}`, question, all, false);
  });
  story.paragraphs.forEach((paragraph, index) => {
    const at = `paragraphs.${String(index)}`;
    const missing = paragraph.cites.filter((handle) => !passages.has(handle));
    if (missing.length > 0) faults.push({ at: `${at}.cites`, problem: `there is no passage ${missing.join(', ')}` });
    const quotes = paragraph.cites.flatMap((handle) => passages.get(handle) ?? []);
    check(at, wordsOfParagraph(paragraph), quotes, 'quote' in paragraph);
    const twin = story.paragraphs.findIndex(
      (_, before) => before < index && sayTheSame(story.paragraphs, before, index),
    );
    if (twin >= 0)
      faults.push({
        at,
        problem: `it says the same as paragraph ${String(twin)}; send all paragraphs again without it`,
      });
    const misquoted = 'quote' in paragraph ? quotationFault(paragraph, quotes) : null;
    if (misquoted !== null) faults.push({ at, problem: misquoted });
  });
  return faults;
}

export const wordFaults = (story: WrittenStory, input: StoryWriterInput): WordFaults => ({
  truth: truthFaults(story, input),
  style: styleFaults(story),
});

const PARAGRAPH = /^paragraphs\.(\d+)/u;
/** The paragraph a fault lies in, or null when it lies in the title or in the whole. */
export const paragraphOfFault = ({ at }: Fault): number | null => {
  const found = PARAGRAPH.exec(at)?.[1];
  return found === undefined ? null : Number(found);
};

/** Whether enough is left of a story after lines were cut. */
export function isWhole(story: WrittenStory): boolean {
  const words = story.paragraphs.reduce((sum, paragraph) => sum + countWords(wordsOfParagraph(paragraph)), 0);
  return words >= STORY_LIMITS.words.least && story.paragraphs.length >= STORY_LIMITS.paragraphs.least;
}
