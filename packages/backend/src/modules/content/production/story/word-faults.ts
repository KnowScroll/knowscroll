import { countWords } from '@knowscroll/scroll-model/producer';
import type { Fault } from '@knowscroll/scroll-model/admission';
import { bannedNames } from '../banned-names.js';
import {
  staysWithPicture,
  STORY_LIMITS,
  wordsOfParagraph,
  type StoryWriterInput,
  type WrittenStory,
} from './story-writer.js';
import { pagesOf } from './pages.js';
import { quotationFault } from './quotation.js';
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
/** How much of the shorter text stands in the longer one too, and in how many words. */
function sharedBy(one: string, other: string): { readonly words: number; readonly share: number } {
  const [some, others] = [longWords(one), longWords(other)];
  const words = [...some].filter((word) => others.has(word)).length;
  return { words, share: words / Math.max(1, Math.min(some.size, others.size)) };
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

/** Too many pictures, or one that has to last too long. */
function pageFaults(story: WrittenStory): readonly Fault[] {
  const { most, paragraphsUnderOne } = STORY_LIMITS.pictures;
  const pages = pagesOf(story).filter(({ quote }) => !quote);
  const [first] = story.paragraphs;
  return [
    ...(pages.length > most
      ? [
          {
            at: 'paragraphs',
            problem: `${String(pages.length)} different pictures; at most ${String(most)}. Put what belongs to one moment under one picture ("see": "the same"), leave the weakest moments out, and send all paragraphs again`,
          },
        ]
      : []),
    ...(first !== undefined && staysWithPicture(first)
      ? [{ at: 'paragraphs.0', problem: 'there is no picture before it that it could stay with: say what it shows' }]
      : []),
    ...pages
      .filter(({ more }) => more.length >= paragraphsUnderOne)
      .map(({ more }) => ({
        at: `paragraphs.${String(Number(more.at(-1)?.id.slice(1)) - 1)}`,
        problem: `there are ${String(more.length + 1)} paragraphs under one picture; at most ${String(paragraphsUnderOne)}. Let us see something new here`,
      })),
  ];
}

/** The words that make a paragraph heavy, longest first; none when it reads as people talk. Names cannot be said more simply. */
export function heavyWords(text: string): readonly string[] {
  const words = (text.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => /^\p{Ll}/u.test(word));
  const letters = words.reduce((sum, word) => sum + word.length, 0);
  if (words.length < 6 || letters / words.length <= STORY_LIMITS.letters) return [];
  return [...new Set(words)].toSorted((one, other) => other.length - one.length).slice(0, 4);
}

/** What makes a text weaker and not wrong. */
function styleFaults(story: WrittenStory): Fault[] {
  const faults: Fault[] = [];
  const counts = story.paragraphs.map((paragraph) => countWords(wordsOfParagraph(paragraph)));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const [least, most] = STORY_LIMITS.words.allowed;
  if (total < least || total > most)
    faults.push({
      at: 'paragraphs',
      problem: `${String(total)} words in all; it must be ${STORY_LIMITS.words.asked.join(' to ')}`,
    });
  counts.forEach((count, index) => {
    const quote = 'quote' in (story.paragraphs[index] ?? {});
    const limit = quote ? STORY_LIMITS.quoteWords : STORY_LIMITS.paragraphWords;
    if (count > limit)
      faults.push({ at: `paragraphs.${String(index)}`, problem: `${String(count)} words; at most ${String(limit)}` });
  });
  const figures = story.paragraphs.flatMap(
    (paragraph) => wordsOfParagraph(paragraph).match(/\d[\d,.]*/gu) ?? [],
  ).length;
  if (figures > STORY_LIMITS.figures)
    faults.push({
      at: 'paragraphs',
      problem: `${String(figures)} numbers and dates; keep the ten that the story turns on, never more than ${String(STORY_LIMITS.figures)}`,
    });
  if (story.paragraphs.filter((paragraph) => 'quote' in paragraph).length > 2)
    faults.push({ at: 'paragraphs', problem: 'more than two quotations' });
  story.paragraphs.forEach((paragraph, index) => {
    const at = `paragraphs.${String(index)}`;
    const earlier = seenBefore(story.paragraphs, index);
    if (earlier >= 0)
      faults.push({
        at,
        problem: `it lets us see the same as paragraph ${String(earlier)} ("${paragraph.see}"). Tell what is different now and let us see that, or join the two and send all paragraphs again`,
      });
    if ('quote' in paragraph) return;
    const heavy = heavyWords(paragraph.text);
    if (heavy.length > 0)
      faults.push({
        at,
        problem: `it reads like an encyclopedia (${heavy.join(', ')}). Say what happens in short everyday words, or leave the paragraph out`,
      });
    const school = SCHOOL_WORDS.exec(paragraph.text);
    if (school !== null) faults.push({ at, problem: `"${school[0]}" sounds like school; say it another way` });
    if (paragraph.text.includes('?')) faults.push({ at, problem: 'no questions to the reader' });
    const aside = ABOUT_ITSELF.exec(paragraph.text);
    if (aside !== null) faults.push({ at, problem: `"${aside[0]}" talks about the telling; just tell` });
  });
  faults.push(...pageFaults(story));
  const counted = story.paragraphs.length;
  if (counted < STORY_LIMITS.paragraphs.min || counted > STORY_LIMITS.paragraphs.max)
    faults.push({
      at: 'paragraphs',
      problem: `${String(counted)} paragraphs; it must be ${String(STORY_LIMITS.paragraphs.min)} to ${String(STORY_LIMITS.paragraphs.max)}`,
    });
  if (TITLE_QUESTION.test(story.title) || /[:?]/u.test(story.title))
    faults.push({
      at: 'title',
      problem: 'a title is a thing or a moment: no question word, no colon, no question mark',
    });
  return faults;
}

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
  };
  check('title', story.title, all, false);
  check('dek', story.dek, all, false);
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
