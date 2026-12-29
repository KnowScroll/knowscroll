import { describeStaging, STAGE_LIMITS, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from './ask.js';
import { comparePictures } from './compare-pictures.js';
import { followWords } from './follow-words.js';
import { chosenFor, type StoryResearch, type ToldStory } from './make-story.js';
import { pagesLeft, pagesOf, paragraphIds, paragraphsOf, underEveryParagraph, type Page } from './pages.js';
import { arePublishable, badness, withRepeats, type Seen, type Verdict, type Verdicts } from './picture-check.js';
import { READERS } from './picture-readers.js';
import { cutToProven, mendUntilProven, type Proven } from './prove-story.js';
import { checkSketches, type SketchedPages } from './sketch/sketch-check.js';
import type { StagedPages } from './stage-story.js';
import type { StoryPlan } from './story-plan.js';
import type { WrittenStory } from './story-writer.js';
import { paragraphOfFault, wordFaults } from './word-faults.js';
import { askForFit, askToMendFit, readFit, type DrawnPage, type FitRound } from './words-to-pictures.js';

/** A story with its pictures, page by page. */
interface Book {
  readonly story: WrittenStory;
  readonly pages: readonly Page[];
  readonly staging: Staging;
  readonly seen: Seen;
  readonly verdicts: Verdicts;
  readonly sketched: SketchedPages;
}
export interface FinishedStory {
  readonly told: ToldStory;
  /** A picture for every paragraph. */
  readonly staging: Staging;
  /** What the eye made of each picture, under the first paragraph it belongs to: it goes with the Scroll to whoever reviews it. */
  readonly verdicts: Verdicts;
}

/** The same book in other words. `left` names the pages it still has by their old ids. Null when its pictures cannot follow. */
function retold(book: Book, story: WrittenStory, left: readonly string[]): Book | null {
  const pages = pagesOf(story);
  const staging = pages.length === left.length ? followWords(book.staging, left, { title: story.title, pages }) : null;
  if (staging === null) return null;
  const moved = <Value>(all: Readonly<Record<string, Value>>): Readonly<Record<string, Value>> =>
    Object.fromEntries(
      left.flatMap((id, index) => {
        const [value, now] = [all[id], pages[index]?.id];
        return value === undefined || now === undefined ? [] : [[now, value]];
      }),
    );
  return {
    story,
    pages,
    staging,
    seen: moved(book.seen),
    verdicts: moved(book.verdicts),
    sketched: moved(book.sketched),
  };
}

/** Where a new sentence could not be proven, or code found something wrong, the page gets back the words it had: they were proven before. */
function withOldWords(old: WrittenStory, left: readonly string[], { story, unproven, truth }: Proven): WrittenStory {
  const oldPages = new Map(pagesOf(old).map((page) => [page.id, page]));
  const wrong = new Set([...unproven.map(({ sentence }) => sentence.at), ...truth.map(paragraphOfFault)]);
  const inFrame = (part: 'title' | 'dek'): string =>
    wrong.has(part) || truth.some(({ at }) => at === part) ? old[part] : story[part];
  const ids = paragraphIds(story);
  const paragraphs = pagesOf(story).flatMap((page, index) => {
    const before = oldPages.get(left[index] ?? '');
    const places = [page.id, ...page.more.map(({ id }) => id)].map((id) => ids.indexOf(id));
    return before !== undefined && places.some((place) => wrong.has(place))
      ? paragraphsOf(old, before)
      : paragraphsOf(story, page);
  });
  return { ...story, title: inFrame('title'), dek: inFrame('dek'), paragraphs };
}

const wrongIn = (verdict: Verdict | undefined): string =>
  verdict === undefined || verdict.verdict === 'good' ? '' : `${verdict.verdict}: ${verdict.why}`;

/** Each page told as the moment its picture shows, and every sentence proven again; or the book as it was when that does not work out. */
async function fitted(ask: Ask, research: StoryResearch, plan: StoryPlan, book: Book, round: FitRound): Promise<Book> {
  const { story, pages, staging, seen, verdicts } = book;
  const shown = describeStaging(staging);
  const drawn = pages.map((page): DrawnPage => {
    const saw = seen[page.id];
    const built = saw === undefined ? '' : ` Somebody who does not know the story sees: ${saw.see}`;
    return { page, picture: `${shown[page.id] ?? ''}${built}`, wrong: wrongIn(verdicts[page.id]) };
  });
  const may = new Set(drawn.flatMap(({ page, wrong }) => (round === 'fit' || wrong !== '' ? [page.id] : [])));
  const chosen = chosenFor(plan, research);
  const input = { ...chosen, story, drawn };
  const { answer, result } = await askOnce(ask, {
    name: round,
    request: askForFit(input, round),
    read: (reply) => readFit(reply, story, { strictly: true, may }),
    mend: (reply, faults) => askToMendFit(input, round, reply, faults),
  });
  const fit = result.ok ? result : readFit(answer, story, { strictly: false, may });
  if (!fit.ok) return book;
  const proven = await mendUntilProven(ask, fit.value.story, chosen, research.passages, `${round}ted`);
  const safe = withOldWords(story, fit.value.left, proven);
  // Old words beside new ones: what code can check is checked once more. No model has to say again that they are true.
  const { truth } = wordFaults(safe, { ...chosen, passages: research.passages });
  const cut = cutToProven({ story: safe, unproven: [], truth });
  const now = retold(book, safe, fit.value.left);
  if (!cut.ok || now === null) return book;
  return retold(now, cut.value.story, pagesLeft(safe, cut.value.kept)) ?? book;
}

/** The words are new, so every picture is compared with them again: what a program drew by its program, everything else by what stands in it. */
async function comparedAgain(ask: Ask, plan: StoryPlan, book: Book, round: 'fitted' | 'refitted'): Promise<Book> {
  // What was asked of a picture is past. Only what the words say now counts.
  const pages = book.pages.map((page) => ({ ...page, see: '' }));
  const input = { title: book.story.title, pages, thread: plan.thread };
  const asked = pages.filter(({ id, quote }) => !quote && !(id in book.sketched)).map(({ id }) => id);
  const [compared, checked] = await Promise.all([
    comparePictures(ask, `right-${round}`, { input, staging: book.staging, asked, seen: book.seen }, READERS),
    checkSketches(ask, `right-sketch-${round}`, input, book.sketched),
  ]);
  return { ...book, verdicts: withRepeats(book.staging, { ...compared, ...checked }) };
}

/** At most twice: a page that does not fit after the first time is worth one more try, or goes. */
async function fittedAndCompared(ask: Ask, research: StoryResearch, plan: StoryPlan, drawn: Book): Promise<Book> {
  const once = await comparedAgain(ask, plan, await fitted(ask, research, plan, drawn, 'fit'), 'fitted');
  if (arePublishable(once.verdicts)) return once;
  const again = await fitted(ask, research, plan, once, 'refit');
  if (again === once) return once;
  const twice = await comparedAgain(ask, plan, again, 'refitted');
  return badness(twice.verdicts) <= badness(once.verdicts) ? twice : once;
}

/** The page goes on under the picture before it. Null when there is none, or when that one stays too long already. */
function underThePictureBefore(book: Book, id: string): Book | null {
  const at = book.pages.findIndex((page) => page.id === id);
  const [before, page] = [book.pages[at - 1], book.pages[at]];
  if (before === undefined || page === undefined || before.quote) return null;
  if (before.more.length + 1 + page.more.length > STAGE_LIMITS.holdsInARow) return null;
  const place = Number(id.slice(1)) - 1;
  const paragraphs = book.story.paragraphs.map((each, index) =>
    index === place ? { ...each, see: 'the same' } : each,
  );
  return retold(
    book,
    { ...book.story, paragraphs },
    book.pages.filter((each) => each !== page).map((each) => each.id),
  );
}

const isWrong = (verdict: Verdict | undefined): boolean =>
  verdict?.verdict === 'false' || verdict?.verdict === 'unreadable';

/** A picture that is still wrong after everything is not shown. The one before it stays, which says less and nothing false. */
function withoutWrongPictures(book: Book): Book {
  // From the end, so that the ids of the pages before stay as they are.
  return book.pages.toReversed().reduce<Book>((left, { id }) => {
    if (!isWrong(left.verdicts[id])) return left;
    return underThePictureBefore(left, id) ?? left;
  }, book);
}

/** The last hand: the words follow the pictures, everything is proven and looked at once more, and what stays wrong is not shown. */
export async function finishStory(
  ask: Ask,
  research: StoryResearch,
  told: ToldStory,
  staged: StagedPages,
): Promise<FinishedStory> {
  const drawn: Book = { story: told.story, pages: pagesOf(told.story), ...staged };
  const book = withoutWrongPictures(await fittedAndCompared(ask, research, told.plan, drawn));
  return {
    told: { plan: told.plan, story: book.story },
    staging: underEveryParagraph(book.staging, book.pages),
    verdicts: book.verdicts,
  };
}
