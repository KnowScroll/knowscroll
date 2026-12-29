import type { Staging } from '@knowscroll/scroll-model/stage';
import { NoVerdict, ROOM, type Ask, type QuestionsLeft } from './ask.js';
import { withBetterWords } from './better-words.js';
import { retold, verdictsOf, type Book } from './book.js';
import { comparedAgain, isNewIn } from './compare-again.js';
import { fitted, mayGoFrom } from './fit-words.js';
import { chosenFor, type StoryResearch, type ToldStory } from './make-story.js';
import { pagesOf } from './pages.js';
import { arePublishable, badness, type Verdict, type Verdicts } from './picture-check.js';
import type { StagedPages } from './stage-story.js';
import type { StoryPlan } from './story-plan.js';
import { joined, STORY_LIMITS, type WrittenStory } from './story-writer.js';
import { wordFaults } from './word-faults.js';

export interface FinishedStory {
  readonly told: ToldStory;
  /** A picture for every paragraph. */
  readonly staging: Staging;
  /** What the eye made of each picture: it goes with the Scroll to whoever reviews it. */
  readonly verdicts: Verdicts;
}

/** The book before this step was proven and has its verdicts. A check that nobody can read is no reason to lose it. */
async function orAsBefore(book: Book, step: () => Promise<Book>): Promise<Book> {
  try {
    return await step();
  } catch (error) {
    if (error instanceof NoVerdict) return book;
    throw error;
  }
}

/** What every part of the last hand works with. `isRight` is what code can know of the truth of the words. */
interface Making {
  readonly ask: Ask;
  readonly research: StoryResearch;
  readonly plan: StoryPlan;
  readonly left: QuestionsLeft;
  readonly isRight: (story: WrittenStory) => boolean;
}

/** At most twice: a page that does not fit after the first time is worth one more try, or goes. */
async function fittedAndCompared({ ask, research, plan, left, isRight }: Making, drawn: Book): Promise<Book> {
  if (left() < ROOM.lastHand) return drawn;
  const once = await orAsBefore(drawn, async () => {
    const fit = await fitted(ask, research, plan, drawn, 'fit');
    return withBetterWords(fit, await comparedAgain(ask, plan, fit.after, 'fitted'), isRight);
  });
  if (arePublishable(verdictsOf(once)) || left() < ROOM.lastHand) return once;
  return orAsBefore(once, async () => {
    const { before, after } = await fitted(ask, research, plan, once, 'refit');
    const twice = await comparedAgain(ask, plan, after, 'refitted', isNewIn(before));
    return badness(verdictsOf(twice)) <= badness(verdictsOf(before)) ? twice : before;
  });
}

/** Eight pages that are right are a better story than eleven of which three are not: the ones it needs least go, and their neighbours are put right. */
async function shortened({ ask, research, plan, left, isRight }: Making, book: Book): Promise<Book> {
  if (mayGoFrom(book).mustGo === 0 || left() < ROOM.lastHand) return book;
  return orAsBefore(book, async () => {
    const fit = await fitted(ask, research, plan, book, 'shorten');
    const compared = await comparedAgain(ask, plan, fit.after, 'shortened', isNewIn(fit.before));
    const fewer = withBetterWords(fit, compared, isRight);
    return badness(verdictsOf(fewer)) < badness(verdictsOf(fit.before)) ? fewer : fit.before;
  });
}

const isWrong = ({ verdict }: Verdict): boolean => verdict === 'false' || verdict === 'unreadable';
/** What may stand under one picture when the other one was wrong. It is long for a page, and better than something false. */
const MOST_WORDS_OF_TWO = 70;

/**
 * A picture that is still wrong after everything is not shown, and one that shows nothing new is not worth a page: its words stand with the
 * ones before them, under a picture that is right. Where there is no room for them it stays, and the Scroll waits for a person.
 */
function withoutBadPictures(book: Book, isRight: (story: WrittenStory) => boolean): Book {
  // From the end, so that the ids of the pages before stay as they are.
  return book.pages.toReversed().reduce<Book>((left, { id }) => {
    const verdict = verdictsOf(left)[id];
    if (verdict === undefined || verdict.verdict === 'good') return left;
    if (left.pages.length <= STORY_LIMITS.paragraphs.least) return left;
    const at = left.pages.findIndex((page) => page.id === id);
    const [before, own] = [left.story.paragraphs[at - 1], left.story.paragraphs[at]];
    if (before === undefined || own === undefined) return left;
    // Words in doubt stay where the doubt is told.
    if (id in left.doubts) return left;
    const both = joined(before, own, isWrong(verdict) ? MOST_WORDS_OF_TWO : STORY_LIMITS.paragraphWords);
    if (both === null) return left;
    const paragraphs = [...left.story.paragraphs.slice(0, at - 1), both, ...left.story.paragraphs.slice(at + 1)];
    const others = left.pages.filter((page) => page.id !== id).map((page) => page.id);
    const story = { ...left.story, paragraphs };
    return isRight(story) ? (retold(left, story, others) ?? left) : left;
  }, book);
}

/** The last hand: the words follow the pictures, everything is proven and looked at once more, and what stays wrong is not shown. */
export async function finishStory(
  ask: Ask,
  research: StoryResearch,
  told: ToldStory,
  staged: StagedPages,
  left: QuestionsLeft,
): Promise<FinishedStory> {
  const drawn: Book = { story: told.story, pages: pagesOf(told.story), ...staged, doubts: {} };
  const input = { ...chosenFor(told.plan, research), passages: research.passages };
  const isRight = (story: WrittenStory): boolean => wordFaults(story, input).truth.length === 0;
  const making: Making = { ask, research, plan: told.plan, left, isRight };
  const whole = await shortened(making, await fittedAndCompared(making, drawn));
  const shorter = left() < ROOM.joined ? whole : withoutBadPictures(whole, isRight);
  const book = await orAsBefore(whole, async () => {
    const compared = await comparedAgain(ask, told.plan, shorter, 'joined', isNewIn(whole));
    return badness(verdictsOf(compared)) <= badness(verdictsOf(whole)) ? compared : whole;
  });
  return {
    told: { plan: told.plan, story: book.story },
    staging: book.staging,
    verdicts: verdictsOf(book),
  };
}
