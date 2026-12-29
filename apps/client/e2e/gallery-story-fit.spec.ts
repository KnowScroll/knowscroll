import { expect, test, type Page } from '@playwright/test';
import { story as measures } from '@knowscroll/design-tokens';
import { faultsNow, lastLineOf, outside, type Reading } from './story-fit';

/**
 * No two texts or controls of a Scroll touch, nothing is cut off, and no title ends with a word alone: every paragraph of every test
 * story, with its cover and its end, on seven screens and in the three text sizes. `longest` has the longest title, dek, paragraph and
 * word the format allows, and `shortest` the shortest. What is drawn inside the picture is checked where it is drawn
 * (`packages/scroll-stage`).
 */
const STORIES = ['manchester', 'homepage', 'watch', 'longest', 'shortest'] as const;
const SCREENS = [
  { width: 360, height: 692 },
  { width: 390, height: 844 },
  { width: 412, height: 798 },
  { width: 768, height: 1024 },
  { width: 1280, height: 820 },
  // A phone on its side: whole, and with the rail and the side column of the app.
  { width: 844, height: 390 },
  { width: 556, height: 390 },
] as const;
/** The longest paragraph in the largest letters on the smallest screen takes three steps. */
const MOST_STEPS = 4;
const SCALES = [1, 1.5, 2] as const;

const address = (story: string, scale: number, more = '') =>
  `/gallery-story?story=${story}&motion=reduce&scale=${String(scale)}${more}`;

/** What `/gallery-story` keeps for the checks. */
interface GalleryPage {
  readonly __ksStory: { readonly jump: (to: string) => void; readonly stops: (string | undefined)[] };
}
const lastStop = (page: Page) => page.evaluate(() => (globalThis as unknown as GalleryPage).__ksStory.stops.at(-1));

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId('story-picture').first()).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => document.fonts.ready);
}

for (const screen of SCREENS)
  for (const scale of SCALES)
    test(`everything has its room at ${String(screen.width)}x${String(screen.height)}, text size ${String(scale)}`, async ({
      page,
    }) => {
      await page.setViewportSize(screen);
      const faults: string[] = [];
      const look = async (where: string, reading?: Reading) => {
        for (const fault of await page.evaluate(faultsNow, reading)) faults.push(`${where}: ${fault}`);
      };
      /** Above the words the picture reaches down to its ground; it stands beside them on a wide screen. */
      const pictureTo = (kind: string | null) => {
        const { ground } = measures.page;
        const share = kind === 'last' || kind === 'quote' ? ground[kind] : ground.reading;
        return screen.width >= measures.wide.from || screen.height <= measures.wide.low.height
          ? 0
          : share * screen.height;
      };
      /** At the end the controls are there, and the top row has its own ground. */
      const topRowTo = measures.controls.inset + measures.controls.height + measures.controls.gap;
      const lookAtTitle = async (where: string, testId: string) => {
        const { lines, words, wordsOnLast } = await page.getByTestId(testId).evaluate(lastLineOf);
        if (lines > 1 && words > 2 && wordsOnLast < 2) faults.push(`${where}: a word alone on the last line`);
      };
      for (const story of STORIES) {
        await open(page, address(story, scale, '&view=cover'));
        await look(`${story}, cover in the feed`);
        await lookAtTitle(`${story}, cover in the feed`, 'story-title');

        await open(page, address(story, scale));
        await look(`${story}, cover`);
        const ids = await page
          .locator('[data-ks-stop]')
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-ks-stop') ?? ''));
        for (const id of ids) {
          await page.evaluate((stop) => (globalThis as unknown as GalleryPage).__ksStory.jump(stop), id);
          const words = page.locator(`[data-ks-stop="${id}"]`);
          const kind = await words.getAttribute('data-ks-words');
          const reading = { id, pictureTo: pictureTo(kind) };
          await look(`${story}, ${id}`, reading);
          const { above } = await words.evaluate(outside);
          if (above > 0) faults.push(`${story}, ${id}: begins ${String(above)} px above the screen`);
          // Words that are taller than their room begin at its top, and the arrow key shows the rest of the same paragraph.
          for (let step = 0; step < MOST_STEPS && (await words.evaluate(outside)).below > 0; step += 1) {
            await page.getByTestId('scroll-reader').press('ArrowDown');
            await look(`${story}, the rest of ${id}`, reading);
          }
          const { below } = await words.evaluate(outside);
          if (below > 0) faults.push(`${story}, ${id}: ends ${String(below)} px below the screen`);
          if ((await lastStop(page)) !== id) faults.push(`${story}, ${id}: its end belongs to another paragraph`);
        }
        await page.getByTestId('scroll-reader').press('End');
        await look(`${story}, the end`, { id: ids.at(-1) ?? '', pictureTo: pictureTo('last') || topRowTo });
        await lookAtTitle(`${story}, next cover`, 'story-next-title');
      }
      expect(faults).toEqual([]);
    });
