import type { Ask } from './ask.js';
import type { Book } from './book.js';
import { comparePictures } from './compare-pictures.js';
import type { Page } from './pages.js';
import { withRepeats, type Verdicts } from './picture-check.js';
import { READERS } from './picture-readers.js';
import { checkSketches } from './sketch/sketch-check.js';
import type { StoryPlan } from './story-plan.js';

/** The words are new, so every picture is compared with them again: what a program drew by its program, everything else by what stands in it. */
export async function comparedAgain(
  ask: Ask,
  plan: StoryPlan,
  book: Book,
  round: 'fitted' | 'refitted' | 'shortened' | 'joined',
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
export function isNewIn({ pages }: Book): (page: Page) => boolean {
  const known = new Set(pages.map(({ text }) => text));
  return ({ text }) => !known.has(text);
}
