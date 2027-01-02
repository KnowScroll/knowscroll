import { expect, test } from '@playwright/test';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, id, readCover } from './encounter-fixture';
import { fingerDown, middleOf, pinchOut, swipe, type Point } from './finger';
import {
  cover,
  coverIs,
  down,
  exploreCovers,
  exploreReels,
  intents,
  left,
  middle,
  opened,
  phone,
  reelIs,
  right,
  serveReel,
  stage,
  to,
  topOf,
  toTheVeryEnd,
  up,
} from './swipe-screens';

/**
 * Swipes by finger (D-531) in the production export over labelled HTTP fixtures: Reels in Explore and at their address, covers, and
 * the page of a Scroll. The whole table and the distances are unit tests of `packages/ui/src/swipe`; here is what only a browser can
 * say: who gets the finger, the page or the browser.
 */
test.use({ hasTouch: true });

test('a swipe that starts on the play button turns the Reel once and does not press the button (#1106)', async ({
  page,
}) => {
  const { commands } = await exploreReels(page, {}, 'plays');
  const button = page.locator('[data-ks-playback-toggle]');
  await expect(button).toBeVisible();
  const at = await middleOf(button);
  const isTheButton = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-ks-playback-toggle]') !== null,
    at,
  );
  expect(isTheButton).toBe(true);
  await swipe(page, at, up);
  await expect.poll(() => intents(commands)).toEqual([{ mode: 'vertical', direction: 'next', format: 'reel' }]);
  await reelIs(page, 2);
  await expect.poll(() => opened(commands)).toBe(2);
});

test('on a Reel up is something new, down the one before, left and right the parts, each one opened once', async ({
  page,
}) => {
  const { commands } = await exploreReels(page, { series: true });
  const swipeStage = (by: Partial<Point>) => swipe(page, middle, by);
  const partTab = (name: RegExp) => page.getByRole('button', { name });
  await expect(partTab(/CI series part 2/)).toBeVisible();
  await swipeStage(left);
  await reelIs(page, 2);
  await expect.poll(() => opened(commands)).toBe(2);
  await expect(partTab(/CI series part 1/)).toBeVisible();
  await swipeStage(right);
  await expect.poll(() => intents(commands).length).toBe(2);
  expect(intents(commands)).toMatchObject([
    { mode: 'series', direction: 'next' },
    { mode: 'series', direction: 'previous' },
  ]);
  await reelIs(page, 1);
  await expect.poll(() => opened(commands)).toBe(3);
  await swipeStage(up);
  await reelIs(page, 2);
  await expect.poll(() => opened(commands)).toBe(4);
  // The one before is the Reel as it was left: nothing is asked of the server and nothing is opened again.
  await swipeStage(down);
  await reelIs(page, 1);
  expect(intents(commands)).toHaveLength(3);
  expect(opened(commands)).toBe(4);
});

test('a short drag, a drag from Share, a drag at the edge of the screen and a pinch turn nothing', async ({ page }) => {
  const { commands } = await exploreReels(page);
  const at = await middleOf(stage(page));
  const slow = await fingerDown(page, at);
  await slow.to({ x: at.x, y: at.y - 200 });
  await slow.to({ x: at.x, y: at.y - 10 }, 12);
  await slow.up();
  await swipe(page, await middleOf(page.getByRole('button', { name: 'Share', exact: true })), { y: -200 });
  await swipe(page, { x: 12, y: at.y }, right);
  await swipe(page, { x: phone.width - 12, y: at.y }, left);
  await pinchOut(page, at);
  await expect.poll(() => page.evaluate(() => window.visualViewport?.scale ?? 1)).toBeGreaterThan(1.2);
  // Someone who looks closer moves about in the picture with one finger, and that turns nothing either.
  await swipe(page, at, up);
  // A key is the marker: whatever the fingers asked for would have been asked before it.
  await stage(page).press('ArrowDown');
  await expect.poll(() => intents(commands)).toHaveLength(1);
  await reelIs(page, 2);
  expect(intents(commands)).toHaveLength(1);
});

test('a Reel held away from its place is not a long press: no menu opens', async ({ page }) => {
  await exploreReels(page);
  const finger = await fingerDown(page, middle);
  // The frame takes the finger at the very step at which a long press would still allow it.
  await finger.to({ x: middle.x - 10, y: middle.y }, 2);
  await finger.to({ x: middle.x - 40, y: middle.y });
  await page.waitForFunction((from) => performance.now() > from + 900, await page.evaluate(() => performance.now()));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await finger.up();
});

test('at its own address a Reel has the same swipes: the parts beside it, back, and something new', async ({
  page,
}) => {
  const { commands } = await serveReel(page, { direct: { parts: 3 } }, 'plays');
  await page.goto(`/reel/${id(301)}`);
  const title = (n: number) => page.getByRole('heading', { level: 1, name: `CI encounter fixture ${String(n)}` });
  await expect(title(2)).toBeVisible();
  const partTab = (n: number) => page.getByRole('button', { name: new RegExp(`CI encounter fixture ${String(n)}`) });
  await expect(partTab(3)).toBeVisible();
  await swipe(page, middle, left);
  await expect(page).toHaveURL(new RegExp(`/reel/${id(302)}$`));
  await expect(title(3)).toBeVisible();
  await expect.poll(() => opened(commands)).toBe(2);
  await swipe(page, middle, down);
  await expect(page).toHaveURL(new RegExp(`/reel/${id(301)}$`));
  await expect(title(2)).toBeVisible();
  await expect(partTab(1)).toBeVisible();
  await swipe(page, middle, right);
  await expect(page).toHaveURL(new RegExp(`/reel/${id(300)}$`));
  await expect(title(1)).toBeVisible();
  await swipe(page, middle, up);
  await expect(page).toHaveURL(/\/explore$/);
});

for (const [name, height] of [
  ['a phone', 692],
  ['a short phone', 560],
] as const)
  for (const place of ['Explore', 'its address'] as const)
    test(`the tabs of the Parts beside a Reel cover neither its title nor its progress, in ${place} on ${name}`, async ({
      page,
    }) => {
      const viewport = { width: 360, height };
      if (place === 'Explore') {
        await exploreReels(page, { series: true });
        await page.setViewportSize(viewport);
        await swipe(page, { x: 180, y: 250 }, left);
        await reelIs(page, 2);
      } else {
        await serveReel(page, { direct: { parts: 3 } }, 'plays');
        await page.setViewportSize(viewport);
        await page.goto(`/reel/${id(301)}`);
      }
      const tabs = page.getByTestId('encounter-continuation-edges').getByRole('button');
      await expect(tabs.first()).toBeVisible();
      const over = () =>
        page.evaluate(() => {
          const boxOf = (node: Element) => node.getBoundingClientRect();
          const edges = [
            ...document.querySelectorAll(
              '[data-testid="encounter-continuation-edges"] [role="button"], [data-testid="encounter-continuation-edges"] button',
            ),
          ].map(boxOf);
          const beside = [
            ...document.querySelectorAll(
              '[data-testid="encounter-reel-caption"], [data-testid="reel-title"], [aria-label="Reel progress"]',
            ),
          ].map(boxOf);
          const touch = (one: DOMRect, two: DOMRect) =>
            Math.min(one.right, two.right) - Math.max(one.left, two.left) > 1 &&
            Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 1;
          return {
            tabs: edges.length,
            beside: beside.length,
            over: edges.filter((tab) => beside.some((box) => touch(tab, box))).length,
          };
        });
      await expect.poll(over).toEqual({ tabs: place === 'Explore' ? expect.any(Number) : 2, beside: 2, over: 0 });
    });

test('with reduced motion nothing slides, and the word of a swipe up stands clear of the tab bar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await exploreReels(page);
  const finger = await fingerDown(page, middle);
  await finger.to({ x: middle.x, y: middle.y - 130 });
  const word = page.getByTestId('swipe-word');
  await expect(word).toHaveText('Something new');
  await expect(page.getByTestId('swipe-beside')).toHaveCount(0);
  const wordBox = await word.boundingBox();
  const barBox = await page.getByRole('navigation').getByRole('link', { name: 'Universe' }).boundingBox();
  if (wordBox === null || barBox === null) throw new Error('the word and the tab bar are on the page');
  expect(wordBox.y + wordBox.height).toBeLessThan(barBox.y);
  await finger.up();
});

test('a cover turns up and down under a finger, from its words and from its button, and none is opened by it', async ({
  page,
}) => {
  const { commands } = await exploreCovers(page);
  const first = (await cover(page).getByRole('heading', { level: 1 }).textContent()) ?? '';
  await swipe(page, await middleOf(cover(page).getByRole('heading', { level: 1 })), { y: -200 });
  await coverIs(page, 'CI encounter fixture 2');
  await swipe(page, await middleOf(page.getByTestId('story-cover-read')), { y: -200 });
  await coverIs(page, 'CI encounter fixture 3');
  await swipe(page, middle, { y: 200 });
  await coverIs(page, 'CI encounter fixture 2');
  await swipe(page, middle, { y: 200 });
  await coverIs(page, first);
  // Its parts are inside: sideways there is only a word.
  await swipe(page, middle, { x: -140 });
  await expect(page.getByTestId('swipe-word')).toHaveText('Open it first');
  await swipe(page, middle, { y: 200 });
  await expect(page.getByTestId('swipe-word')).toHaveText('You started here');
  await coverIs(page, first);
  expect(opened(commands)).toBe(0);
  expect(to(commands, 'open')).toHaveLength(1);
  await page.touchscreen.tap(180, 200);
  await expect(page.getByTestId('story-reader')).toBeVisible();
  await expect.poll(() => opened(commands)).toBe(1);
});

test('inside a Scroll the page scrolls by itself, and only a pull past its end goes on', async ({ page }) => {
  const { commands } = await exploreCovers(page);
  await readCover(page);
  await expect(page.getByTestId('story-reader')).toBeVisible();
  await page.getByTestId('scroll-reader').last().press('Home');
  await expect.poll(() => topOf(page)).toBe(0);
  await swipe(page, { x: 180, y: 560 }, { y: -300 });
  await expect.poll(() => topOf(page)).toBeGreaterThan(150);
  await toTheVeryEnd(page);
  await expect(cover(page)).toHaveCount(0);
  await swipe(page, { x: 180, y: 500 }, up);
  await coverIs(page, 'CI encounter fixture 2');
  expect(opened(commands)).toBe(1);
});

test('a pull down past the top of a Scroll goes back to its cover; the page is not loaded again', async ({ page }) => {
  const { commands } = await exploreCovers(page);
  await readCover(page);
  await expect(page.getByTestId('story-reader')).toBeVisible();
  await page.getByTestId('scroll-reader').last().press('Home');
  await expect.poll(() => topOf(page)).toBe(0);
  await swipe(page, { x: 180, y: 200 }, down);
  await expect(cover(page)).toBeVisible();
  expect(opened(commands)).toBe(1);
  expect(to(commands, 'open')).toHaveLength(1);
});

test('in the middle of a Scroll left and right are its parts, and a slant is reading', async ({ page }) => {
  const { commands } = await encounterFixture(page, 'scroll', {
    viewport: phone,
    scrollDocument: manchester,
    direct: { parts: 2 },
  });
  await page.goto(`/scroll/${id(300)}`);
  await expect(page.getByTestId('story-reader')).toBeVisible();
  const before = await topOf(page);
  await swipe(page, { x: 250, y: 560 }, { x: -120, y: -200 });
  await expect.poll(() => topOf(page)).toBeGreaterThan(before + 100);
  await expect(page).toHaveURL(new RegExp(id(300)));
  await swipe(page, middle, right);
  await expect(page.getByTestId('swipe-word')).toHaveText('This is where it starts');
  await swipe(page, { x: 280, y: 346 }, left);
  await expect(page).toHaveURL(new RegExp(id(301)));
  await expect.poll(() => opened(commands)).toBe(2);
});

test('a finger on a link: a tap follows it, a swipe moves on and does not', async ({ page }) => {
  await exploreCovers(page);
  await readCover(page);
  await toTheVeryEnd(page);
  const next = page.getByTestId('story-next');
  await expect(next).toHaveAccessibleName('Next. CI encounter fixture 2');
  await swipe(page, { x: 180, y: 640 }, { y: -40 });
  await expect(page.getByTestId('story-reader')).toBeVisible();
  await swipe(page, { x: 180, y: 640 }, { x: -120 });
  await expect(page.getByTestId('swipe-word')).toHaveText('Just the one part');
  await expect(page.getByTestId('story-reader')).toBeVisible();
  const at = await middleOf(next);
  await page.touchscreen.tap(at.x, Math.min(at.y, 670));
  await coverIs(page, 'CI encounter fixture 2');
});
