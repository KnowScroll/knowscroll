import { describeStaging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from './ask.js';
import { retold, verdictsOf, type Book } from './book.js';
import { chosenFor, type StoryResearch } from './make-story.js';
import { paragraphIds } from './pages.js';
import { tooManyBy, type Verdict } from './picture-check.js';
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

/** The pages that a story with too many bad pictures may lose, and how many of them have to go. Its first and its last page stay. */
export function mayGoFrom(book: Book): Pick<FitTask, 'mayGo' | 'mustGo'> {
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
      return { round, may: all, mayGo: wrong, mustGo: 0 };
    case 'refit':
      return { round, may: wrong, mayGo: wrong, mustGo: 0 };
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
  const { answer, result } = await askOnce(ask, {
    name: round,
    request: askForFit(input, task),
    read: (reply) => readFit(reply, story, task, true),
    mend: (reply, faults) => askToMendFit(input, task, reply, faults),
  });
  const fit = result.ok ? result : readFit(answer, story, task, false);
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
  const whole = cut.ok ? retold(book, safe.story, left) : null;
  const kept = cut.ok ? cut.value.kept.map((at) => ids[at] ?? '') : [];
  const now = cut.ok && whole !== null ? retold(whole, cut.value.story, kept) : null;
  // The check read the old words too, wherever they had not changed. What it found there does not go away when the new ones are dropped.
  const before = { ...book, doubts: { ...book.doubts, ...doubtsAbout(story, offered, proven.refused) } };
  if (now === null) return unchanged(before);
  const after = { ...now, doubts: doubtsOf(safe.unproven.filter(isInFrame), paragraphIds(now.story)) };
  return { before, after, from: kept.map((id) => left[ids.indexOf(id)] ?? '') };
}
