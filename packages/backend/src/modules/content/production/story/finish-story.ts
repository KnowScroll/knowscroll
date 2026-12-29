import { describeStaging, STAGE_LIMITS, type Staging } from '@knowscroll/scroll-model/stage';
import { askOnce, type Ask } from './ask.js';
import { followWords } from './follow-words.js';
import { chosenFor, type StoryResearch, type ToldStory } from './make-story.js';
import { pagesLeft, pagesOf, underEveryParagraph, type Page } from './pages.js';
import { askWhetherRight, readVerdicts, type Seen, type Verdict, type Verdicts } from './picture-check.js';
import { proveStory } from './prove-story.js';
import type { StagedPages } from './stage-story.js';
import type { WrittenStory } from './story-writer.js';
import { askForFit, askToMendFit, readFit, type DrawnPage } from './words-to-pictures.js';

/** A story with its pictures, page by page. */
interface Book {
  readonly story: WrittenStory;
  readonly pages: readonly Page[];
  readonly staging: Staging;
  readonly seen: Seen;
  readonly verdicts: Verdicts;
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
  return { story, pages, staging, seen: moved(book.seen), verdicts: moved(book.verdicts) };
}

const wrongIn = (verdict: Verdict | undefined): string =>
  verdict === undefined || verdict.verdict === 'good' ? '' : `${verdict.verdict}: ${verdict.why}`;

/** Each page told as the moment its picture shows, and every sentence proven again; or the book as it was when that does not work out. */
async function fitted(ask: Ask, research: StoryResearch, { plan }: ToldStory, book: Book): Promise<Book> {
  const shown = describeStaging(book.staging);
  const drawn = book.pages.map((page): DrawnPage => {
    const saw = book.seen[page.id];
    const built = saw === undefined ? '' : ` Somebody who does not know the story sees: ${saw.see}`;
    return { page, picture: `${shown[page.id] ?? ''}${built}`, wrong: wrongIn(book.verdicts[page.id]) };
  });
  const chosen = chosenFor(plan, research);
  const input = { ...chosen, story: book.story, drawn };
  const { result } = await askOnce(ask, {
    name: 'fit',
    request: askForFit(input),
    read: (reply) => readFit(reply, book.story),
    mend: (reply, faults) => askToMendFit(input, reply, faults),
  });
  const now = result.ok ? retold(book, result.value.story, result.value.left) : null;
  if (now === null) return book;
  const proven = await proveStory(ask, now.story, chosen, research.passages, 'fitted');
  if (!proven.ok) return book;
  return retold(now, proven.value.story, pagesLeft(now.story, proven.value.kept)) ?? book;
}

/** The last look: the words are new, so every picture is compared with them again. */
async function comparedAgain(ask: Ask, plan: ToldStory['plan'], book: Book): Promise<Book> {
  // What was asked of a picture is past. Only what the words say now counts.
  const pages = book.pages.map((page) => ({ ...page, see: '' }));
  const input = { title: book.story.title, pages, thread: plan.thread };
  const asked = pages.filter(({ quote }) => !quote).map(({ id }) => id);
  const { result } = await askOnce(ask, {
    name: 'right-last',
    request: askWhetherRight(input, book.staging, asked, book.seen),
    read: (reply) => readVerdicts(reply, asked),
    mend: () => askWhetherRight(input, book.staging, asked, book.seen),
  });
  if (!result.ok) throw new Error('the model that compares pictures with the text gave no last verdict');
  return { ...book, verdicts: result.value };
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
  const book = withoutWrongPictures(await comparedAgain(ask, told.plan, await fitted(ask, research, told, drawn)));
  return {
    told: { plan: told.plan, story: book.story },
    staging: underEveryParagraph(book.staging, book.pages),
    verdicts: book.verdicts,
  };
}
