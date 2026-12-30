import { describeStaging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from './ask.js';
import { bothDoubts, retold, verdictsOf, type Book } from './book.js';
import { chosenFor, type StoryResearch } from './make-story.js';
import { paragraphIds } from './pages.js';
import { isWeak, isWrong, weakBeyond, type Verdict } from './picture-check.js';
import { cutAndReadAgain, mendUntilProven } from './prove-story.js';
import { doubtsAbout, doubtsOf, isInFrame, withOldWords } from './safe-words.js';
import type { StoryPlan } from './story-plan.js';
import { STORY_LIMITS } from './story-writer.js';
import { wordFaults } from './word-faults.js';
import { askForFit, askToMendFit, readFit, type DrawnPage, type FitRound, type FitTask } from './words-to-pictures.js';

const wrongIn = (verdict: Verdict | undefined): string =>
  verdict === undefined || verdict.verdict === 'good' ? '' : `${verdict.verdict}: ${verdict.why}`;

/** The book in its new words, and the book as it was with what the checks have found out about its own words since. */
export interface Fitted {
  readonly before: Book;
  readonly after: Book;
  /** For each page of `after`, the id it had before. */
  readonly from: readonly string[];
}

type Going = Pick<FitTask, 'mayGo' | 'mustGo' | 'leastGone'>;
const NONE: ReadonlySet<string> = new Set();

/**
 * The pages that a story with too many bad pictures may lose, and which of them have to go: every one whose picture is wrong, and as many weak
 * ones as it has too many. Its first and its last page stay.
 */
export function mayGoFrom(book: Book): Going {
  const verdicts = verdictsOf(book);
  const between = new Set(book.pages.slice(1, -1).map(({ id }) => id));
  const pagesThatAre = (is: (verdict: Verdict) => boolean): string[] =>
    Object.entries(verdicts).flatMap(([id, verdict]) => (is(verdict) ? [id] : []));
  const [wrong, weak] = [pagesThatAre(isWrong), pagesThatAre(isWeak).filter((id) => between.has(id))];
  const tooWeak = weakBeyond(verdicts);
  const leastGone = wrong.length + tooWeak;
  const spare = book.pages.length - STORY_LIMITS.paragraphs.least;
  // A page that goes and leaves the story unfit to be released all the same is only lost.
  const isCure = wrong.every((id) => between.has(id)) && tooWeak <= weak.length && leastGone <= spare;
  if (!isCure) return { mayGo: NONE, mustGo: NONE, leastGone: 0 };
  return { mayGo: new Set([...wrong, ...(tooWeak === 0 ? [] : weak)]), mustGo: new Set(wrong), leastGone };
}

/** What each round may change. */
function taskOf(round: FitRound, book: Book, wrong: ReadonlySet<string>): FitTask {
  const all = new Set(book.pages.map(({ id }) => id));
  switch (round) {
    case 'fit':
      return { round, may: all, mayGo: wrong, mustGo: NONE, leastGone: 0 };
    case 'refit':
      return { round, may: wrong, mayGo: wrong, mustGo: NONE, leastGone: 0 };
    case 'shorten':
      return { round, may: all, ...mayGoFrom(book) };
  }
}

/** The words of each round are proven under a name of their own. */
export const PROVEN = { fit: 'fitted', refit: 'refitted', shorten: 'shortened' } as const;

const unchanged = (book: Book): Fitted => ({ before: book, after: book, from: book.pages.map(({ id }) => id) });

/** Each page told as the moment its picture shows, and every sentence proven again; or twice the book as it was when that does not work out. */
export async function fitted(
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
  const { result: fit } = await askOnce(ask, {
    name: round,
    request: askForFit(input, task),
    read: (reply) => readFit(reply, story, task, true),
    settle: (reply) => readFit(reply, story, task, false),
    mend: (reply, faults) => askToMendFit(input, task, reply, faults),
  });
  if (!fit.ok) return unchanged(book);
  const { left: offered } = fit.value;
  const proven = await mendUntilProven(ask, fit.value.story, chosen, research.passages, PROVEN[round]);
  const safe = withOldWords(story, offered, proven);
  const { left } = safe;
  // Old words beside new ones: what code can check is checked once more.
  const { truth } = wordFaults(safe.story, { ...chosen, passages: research.passages });
  const judged = { story: safe.story, unproven: safe.unproven.filter((each) => !isInFrame(each)), truth };
  const cut = await cutAndReadAgain(ask, judged, chosen, research.passages, PROVEN[round]);
  const ids = paragraphIds(safe.story);
  const { result: shorter, refused } = cut;
  const whole = shorter.ok ? retold(book, safe.story, left) : null;
  const kept = shorter.ok ? shorter.value.kept.map((at) => ids[at] ?? '') : [];
  const now = shorter.ok && whole !== null ? retold(whole, shorter.value.story, kept) : null;
  // The checks read the old words too, wherever they had not changed. What they found there does not go away when the new ones are dropped.
  const found = [doubtsAbout(story, offered, proven.refused), doubtsAbout(story, left, refused)];
  const before = { ...book, doubts: found.reduce(bothDoubts, book.doubts) };
  if (now === null) return unchanged(before);
  const inFrame = doubtsOf(safe.unproven.filter(isInFrame), paragraphIds(now.story));
  const after = { ...now, doubts: bothDoubts(now.doubts, inFrame) };
  return { before, after, from: kept.map((id) => left[ids.indexOf(id)] ?? '') };
}
