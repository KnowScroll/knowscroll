import { describeStaging, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, NoVerdict, ROOM, type Ask, type QuestionsLeft } from './ask.js';
import { retold, type Book } from './book.js';
import { comparePictures } from './compare-pictures.js';
import { chosenFor, type StoryResearch, type ToldStory } from './make-story.js';
import { pagesOf, paragraphIds, type Page } from './pages.js';
import { arePublishable, badness, tooManyBy, withRepeats, type Verdict, type Verdicts } from './picture-check.js';
import { READERS } from './picture-readers.js';
import { cutAndReadAgain, mendUntilProven } from './prove-story.js';
import { doubtsAbout, doubtsOf, isInFrame, withOldWords } from './safe-words.js';
import { checkSketches } from './sketch/sketch-check.js';
import type { StagedPages } from './stage-story.js';
import type { StoryPlan } from './story-plan.js';
import { joined, STORY_LIMITS, type WrittenStory } from './story-writer.js';
import { wordFaults } from './word-faults.js';
import { askForFit, askToMendFit, readFit, type DrawnPage, type FitRound, type FitTask } from './words-to-pictures.js';

export interface FinishedStory {
  readonly told: ToldStory;
  /** A picture for every paragraph. */
  readonly staging: Staging;
  /** What the eye made of each picture: it goes with the Scroll to whoever reviews it. */
  readonly verdicts: Verdicts;
}

const wrongIn = (verdict: Verdict | undefined): string =>
  verdict === undefined || verdict.verdict === 'good' ? '' : `${verdict.verdict}: ${verdict.why}`;

/** The book in its new words, and the book as it was with what the checks have found out about its own words since. */
interface Fitted {
  readonly before: Book;
  readonly after: Book;
}

/** The pages that a story with too many bad pictures may lose, and how many of them have to go. Its first and its last page stay. */
function mayGoFrom(book: Book): Pick<FitTask, 'mayGo' | 'mustGo'> {
  const verdicts = verdictsOf(book);
  const between = book.pages.slice(1, -1).filter(({ id }) => wrongIn(verdicts[id]) !== '');
  const spare = book.pages.length - STORY_LIMITS.paragraphs.least;
  return {
    mayGo: new Set(between.map(({ id }) => id)),
    mustGo: Math.max(0, Math.min(tooManyBy(verdicts), between.length, spare)),
  };
}

/** What each round may change. */
function taskOf(round: FitRound, book: Book, wrong: ReadonlySet<string>): FitTask {
  const all = new Set(book.pages.map(({ id }) => id));
  switch (round) {
    case 'fit':
      return { round, may: all, mayGo: all, mustGo: 0 };
    case 'refit':
      return { round, may: wrong, mayGo: wrong, mustGo: 0 };
    case 'shorten':
      return { round, may: all, ...mayGoFrom(book) };
  }
}

/** The words of each round are proven under a name of their own. */
const PROVEN = { fit: 'fitted', refit: 'refitted', shorten: 'shortened' } as const;

/** Each page told as the moment its picture shows, and every sentence proven again; or twice the book as it was when that does not work out. */
async function fitted(
  ask: Ask,
  research: StoryResearch,
  plan: StoryPlan,
  book: Book,
  round: FitRound,
): Promise<Fitted> {
  const { story, pages, staging, seen } = book;
  const verdicts = verdictsOf(book);
  const shown = describeStaging(staging);
  const drawn = pages.map((page): DrawnPage => {
    const saw = seen[page.id];
    const built = saw === undefined ? '' : ` Somebody who does not know the story sees: ${saw.see}`;
    return { page, picture: `${shown[page.id] ?? ''}${built}`, wrong: wrongIn(verdicts[page.id]) };
  });
  const task = taskOf(round, book, new Set(drawn.flatMap(({ page, wrong }) => (wrong === '' ? [] : [page.id]))));
  const chosen = chosenFor(plan, research);
  const input = { ...chosen, story, drawn };
  const { answer, result } = await askOnce(ask, {
    name: round,
    request: askForFit(input, task),
    read: (reply) => readFit(reply, story, task, true),
    mend: (reply, faults) => askToMendFit(input, task, reply, faults),
  });
  const fit = result.ok ? result : readFit(answer, story, task, false);
  if (!fit.ok) return { before: book, after: book };
  const { left } = fit.value;
  const proven = await mendUntilProven(ask, fit.value.story, chosen, research.passages, PROVEN[round]);
  const safe = withOldWords(story, left, proven);
  // Old words beside new ones: what code can check is checked once more.
  const { truth } = wordFaults(safe.story, { ...chosen, passages: research.passages });
  const judged = { story: safe.story, unproven: safe.unproven.filter((each) => !isInFrame(each)), truth };
  const cut = await cutAndReadAgain(ask, judged, chosen, research.passages, PROVEN[round]);
  const ids = paragraphIds(safe.story);
  const whole = cut.ok ? retold(book, safe.story, left) : null;
  const kept = cut.ok ? cut.value.kept.map((at) => ids[at] ?? '') : [];
  const now = cut.ok && whole !== null ? retold(whole, cut.value.story, kept) : null;
  // The check read the old words too, wherever they had not changed. What it found there does not go away when the new ones are dropped.
  const before = { ...book, doubts: { ...book.doubts, ...doubtsAbout(story, left, proven.refused) } };
  if (now === null) return { before, after: before };
  return { before, after: { ...now, doubts: doubtsOf(safe.unproven.filter(isInFrame), paragraphIds(now.story)) } };
}

/** The words are new, so every picture is compared with them again: what a program drew by its program, everything else by what stands in it. */
async function comparedAgain(
  ask: Ask,
  plan: StoryPlan,
  book: Book,
  round: (typeof PROVEN)[FitRound] | 'joined',
  isNew: (page: Page) => boolean = () => true,
): Promise<Book> {
  // What was asked of a picture is past. Only what the words say now counts.
  const pages = book.pages.map((page) => ({ ...page, see: '' }));
  const input = { title: book.story.title, pages, thread: plan.thread };
  const fresh = pages.filter((page) => !page.quote && isNew(page)).map(({ id }) => id);
  const asked = fresh.filter((id) => !(id in book.sketched));
  const sketched = Object.fromEntries(Object.entries(book.sketched).filter(([id]) => fresh.includes(id)));
  const [compared, checked] = await Promise.all([
    comparePictures(ask, `right-${round}`, { input, staging: book.staging, asked, seen: book.seen }, READERS),
    checkSketches(ask, `right-sketch-${round}`, input, sketched),
  ]);
  const known = Object.fromEntries(Object.entries(book.verdicts).filter(([id]) => !fresh.includes(id)));
  const all: Verdicts = { ...known, ...compared, ...checked };
  // In the order of the pages: they go to a person who reads them beside the story.
  const inOrder = Object.fromEntries(
    pages.flatMap(({ id }) => (all[id] === undefined ? [] : [[id, all[id]] as const])),
  );
  return { ...book, verdicts: withRepeats(book.staging, inOrder) };
}

/** A page whose words are not in the other book was never compared with its picture. */
function isNewIn({ pages }: Book): (page: Page) => boolean {
  const known = new Set(pages.map(({ text }) => text));
  return ({ text }) => !known.has(text);
}

/** The verdicts with the doubts among them: whoever reviews the story, and the rule it is released by, hear of both in the same way. */
const verdictsOf = ({ verdicts, doubts }: Book): Verdicts => ({
  ...verdicts,
  ...Object.fromEntries(Object.entries(doubts).map(([id, why]) => [id, { verdict: 'false' as const, why, do: '' }])),
});

/** The book before this step was proven and has its verdicts. A check that nobody can read is no reason to lose it. */
async function orAsBefore(book: Book, step: () => Promise<Book>): Promise<Book> {
  try {
    return await step();
  } catch (error) {
    if (error instanceof NoVerdict) return book;
    throw error;
  }
}

/** At most twice: a page that does not fit after the first time is worth one more try, or goes. */
async function fittedAndCompared(
  ask: Ask,
  research: StoryResearch,
  plan: StoryPlan,
  drawn: Book,
  left: QuestionsLeft,
): Promise<Book> {
  if (left() < ROOM.lastHand) return drawn;
  const once = await orAsBefore(drawn, async () => {
    const { after } = await fitted(ask, research, plan, drawn, 'fit');
    return comparedAgain(ask, plan, after, 'fitted');
  });
  if (arePublishable(verdictsOf(once)) || left() < ROOM.lastHand) return once;
  return orAsBefore(once, async () => {
    const { before, after } = await fitted(ask, research, plan, once, 'refit');
    const twice = await comparedAgain(ask, plan, after, 'refitted');
    return badness(verdictsOf(twice)) <= badness(verdictsOf(before)) ? twice : before;
  });
}

/** Eight pages that are right are a better story than eleven of which three are not: the ones it needs least go, and their neighbours are put right. */
async function shortened(
  ask: Ask,
  research: StoryResearch,
  plan: StoryPlan,
  book: Book,
  left: QuestionsLeft,
): Promise<Book> {
  if (mayGoFrom(book).mustGo === 0 || left() < ROOM.lastHand) return book;
  return orAsBefore(book, async () => {
    const { before, after } = await fitted(ask, research, plan, book, 'shorten');
    const fewer = await comparedAgain(ask, plan, after, 'shortened', isNewIn(before));
    return badness(verdictsOf(fewer)) < badness(verdictsOf(before)) ? fewer : before;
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
    const verdict = left.verdicts[id];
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
  const fits = await fittedAndCompared(ask, research, told.plan, drawn, left);
  const whole = await shortened(ask, research, told.plan, fits, left);
  const input = { ...chosenFor(told.plan, research), passages: research.passages };
  const shorter =
    left() < ROOM.joined ? whole : withoutBadPictures(whole, (story) => wordFaults(story, input).truth.length === 0);
  const book = await orAsBefore(whole, () => comparedAgain(ask, told.plan, shorter, 'joined', isNewIn(whole)));
  return {
    told: { plan: told.plan, story: book.story },
    staging: book.staging,
    verdicts: verdictsOf(book),
  };
}
