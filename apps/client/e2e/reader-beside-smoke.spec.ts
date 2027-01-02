import { expect, test, type Page } from '@playwright/test';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, id, readCover } from './encounter-fixture';
import { fingerDown, swipe } from './finger';
import {
  cover,
  coverIs,
  exploreCovers,
  exploreReels,
  intents,
  middle,
  opened,
  phone,
  reelIs,
  to,
  toTheVeryEnd,
  up,
} from './swipe-screens';

/**
 * The next one comes in under the finger (D-531), in the production export with real touches over labelled HTTP fixtures. When it is
 * asked for and where it stands are unit tests of `packages/ui/src/swipe`; here is what a person sees while the finger is down.
 */
test.use({ hasTouch: true });

const beside = (page: Page) => page.getByTestId('swipe-beside');
const title = (page: Page) => page.getByTestId('swipe-beside').getByTestId('story-title');
const topOfBox = async (target: ReturnType<typeof beside>) => (await target.boundingBox())?.y ?? Number.NaN;

/** Notes in every frame where the title of this cover is drawn, and how many pictures are on the screen. */
async function watchTitle(page: Page, words: string) {
  await page.evaluate((wanted) => {
    const seen: { top: number; covers: number }[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const titles = [...document.querySelectorAll('[data-testid="story-title"]')];
      const at = titles.find((each) => each.textContent?.replaceAll('\u00a0', ' ') === wanted);
      const covers = document.querySelectorAll('[data-testid="story-picture"][data-ready]').length;
      if (at !== undefined) seen.push({ top: at.getBoundingClientRect().top, covers });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, words);
  return () => page.evaluate(() => (window as unknown as { seen: { top: number; covers: number }[] }).seen);
}

/** The title only ever comes nearer to its place, and there is always a picture. */
function expectOneMovement(seen: readonly { top: number; covers: number }[]) {
  expect(seen.length).toBeGreaterThan(5);
  const back = seen.filter(({ top }, index) => index > 0 && top > (seen[index - 1]?.top ?? top) + 1);
  expect(back).toEqual([]);
  expect(seen.filter(({ covers }) => covers === 0)).toEqual([]);
}

test('the next cover comes in under the finger and is the one that stays: one movement, nothing drawn twice', async ({
  page,
}) => {
  const { commands } = await exploreCovers(page);
  await expect(beside(page)).toHaveCount(0);
  const seen = await watchTitle(page, 'CI encounter fixture 2');
  const finger = await fingerDown(page, middle);
  await finger.to({ x: middle.x, y: middle.y - 210 });
  await expect(title(page)).toHaveText('CI encounter fixture 2');
  expect(await topOfBox(beside(page))).toBeCloseTo(phone.height - 200 + 8, 0);
  // The same element, not another one that looks like it.
  await beside(page)
    .getByTestId('story-cover')
    .evaluate((node) => node.setAttribute('data-kept', 'yes'));
  await finger.up();
  await coverIs(page, 'CI encounter fixture 2');
  await expect(beside(page)).toHaveCount(0);
  await expect(cover(page)).toHaveAttribute('data-kept', 'yes');
  expectOneMovement(await seen());
  expect(await topOfBox(cover(page))).toBe(0);
  expect(opened(commands)).toBe(0);
});

test('a cover that is let go comes back, and the one beside it is gone', async ({ page }) => {
  await exploreCovers(page);
  await swipe(page, middle, up);
  await coverIs(page, 'CI encounter fixture 2');
  const finger = await fingerDown(page, middle);
  await finger.to({ x: middle.x, y: middle.y + 120 });
  await expect(beside(page)).toBeVisible();
  await finger.to({ x: middle.x, y: middle.y - 120 });
  await expect(title(page)).toHaveText('CI encounter fixture 3');
  await finger.to({ x: middle.x, y: middle.y - 40 }, 12);
  await finger.up();
  await expect(beside(page)).toHaveCount(0);
  await coverIs(page, 'CI encounter fixture 2');
});

test('at the end of a Scroll the cover that peeks comes up whole, and stays', async ({ page }) => {
  const { commands } = await exploreCovers(page);
  await readCover(page);
  await toTheVeryEnd(page);
  const peek = await topOfBox(page.getByTestId('story-next'));
  const seen = await watchTitle(page, 'CI encounter fixture 2');
  const finger = await fingerDown(page, { x: 180, y: 500 });
  await finger.to({ x: 180, y: 290 });
  await expect(title(page)).toHaveText('CI encounter fixture 2');
  expect(await topOfBox(beside(page))).toBeCloseTo(peek - 200, 0);
  await finger.up();
  await coverIs(page, 'CI encounter fixture 2');
  await expect(page.getByTestId('story-reader')).toHaveCount(0);
  expectOneMovement(await seen());
  expect(opened(commands)).toBe(1);
});

test('something new is asked for once the finger lets go, never before, and its place is kept while the server is slow', async ({
  page,
}) => {
  const { commands } = await exploreReels(page);
  let answer = (): void => undefined;
  const slow = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/v1/experience/navigate', async (route) => {
    await slow;
    await route.fallback();
  });
  const asked = page.waitForRequest('**/v1/experience/navigate');
  const finger = await fingerDown(page, middle);
  await finger.to({ x: middle.x, y: middle.y - 260 });
  await expect(beside(page)).toHaveText('Something new');
  expect(intents(commands)).toHaveLength(0);
  await finger.up();
  await asked;
  await expect.poll(() => topOfBox(beside(page))).toBe(0);
  // Longer than a picture waits for its follower when nothing is known.
  await page.waitForFunction((from) => performance.now() > from + 1200, await page.evaluate(() => performance.now()));
  expect(await topOfBox(beside(page))).toBe(0);
  answer();
  await reelIs(page, 2);
  await expect(beside(page)).toHaveCount(0);
  expect(opened(commands)).toBe(2);
  // The one before is known, and it is only looked at.
  const back = await fingerDown(page, middle);
  await back.to({ x: middle.x, y: middle.y + 60 });
  await expect(beside(page)).toHaveText(/CI encounter fixture\s1/);
  await back.to({ x: middle.x, y: middle.y + 12 }, 12);
  await back.up();
  await expect(beside(page)).toHaveCount(0);
  await reelIs(page, 2);
  expect(intents(commands)).toHaveLength(1);
});

test('a part beside a Reel says its name', async ({ page }) => {
  await exploreReels(page, { series: true });
  const finger = await fingerDown(page, middle);
  await finger.to({ x: middle.x - 120, y: middle.y });
  await expect(beside(page)).toHaveText(/Part 2CI series part\s2/);
  await finger.up();
  await reelIs(page, 2);
});

test('a part beside a Scroll says its name, and its page takes the same place', async ({ page }) => {
  const { commands } = await encounterFixture(page, 'scroll', {
    viewport: phone,
    scrollDocument: manchester,
    direct: { parts: 2 },
  });
  await page.goto(`/scroll/${id(300)}`);
  await expect(page.getByTestId('reader-swipe')).toBeVisible();
  const finger = await fingerDown(page, { x: 280, y: 346 });
  await finger.to({ x: 150, y: 346 });
  await expect(beside(page)).toHaveText(/Part 2/);
  await finger.up();
  await expect(page).toHaveURL(new RegExp(id(301)));
  await expect.poll(() => to(commands, 'activate').length).toBe(2);
});

const lean = (page: Page) =>
  page.getByTestId('reel-swipe').evaluate((frame) => {
    const { transform } = getComputedStyle(frame.firstElementChild ?? frame);
    return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
  });

/** How far the Reel leaned in the two seconds after it was there. */
async function leansFor(page: Page) {
  await reelIs(page, 1);
  await expect(page.getByRole('button', { name: /CI series part 2/ })).toBeVisible();
  const from = await page.evaluate(() => performance.now());
  let most = 0;
  await expect
    .poll(
      async () => {
        most = Math.min(most, await lean(page));
        return page.evaluate((since) => performance.now() - since > 2000, from);
      },
      { intervals: [50] },
    )
    .toBe(true);
  return Math.round(most);
}

test('a Reel with parts leans to the next one the first time, once for this person', async ({ page }) => {
  await exploreReels(page, { series: true });
  // The finger on "Got it" was busy, so the hint waits for another time.
  await page.reload();
  expect(await leansFor(page)).toBe(-32);
  await expect.poll(() => lean(page)).toBe(0);
  await expect(beside(page)).toHaveCount(0);
  await page.reload();
  expect(await leansFor(page)).toBe(0);
});

test('no Reel leans for a person who wants no motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await exploreReels(page, { series: true });
  await page.reload();
  expect(await leansFor(page)).toBe(0);
});
