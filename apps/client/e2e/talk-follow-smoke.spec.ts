import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { livePair } from './live-fixture';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * Whom a chat follows to its newest message, in the production export: a person who reads the latest, and not one who has
 * gone up, by whatever way. Two people over labelled fixtures, with a stand-in for the live connection. The message
 * comes when the list stands still again. One that comes at the same moment as a gesture, and content that grows before
 * the app has heard of it, are in `use-follow-end.test.ts`, where their order is certain.
 */
const phone = { width: 390, height: 844 };
const list = (page: Page) => page.getByTestId('conversation-messages');
const atEnd = (page: Page) =>
  list(page).evaluate((node) => node.scrollTop + node.clientHeight >= node.scrollHeight - 1);
const place = (page: Page) => list(page).evaluate((node) => node.scrollTop);

/** The list has stopped: it stands in the same place for some drawn frames. */
const rests = (page: Page) =>
  list(page).evaluate(async (node) => {
    for (let still = 0, before = node.scrollTop; still < 10; before = node.scrollTop) {
      await new Promise((drawn) => requestAnimationFrame(drawn));
      still = node.scrollTop === before ? still + 1 : 0;
    }
  });

/** A finger that moves in steps of 50 px. The list must have followed each before the next: nothing takes it back meanwhile. */
async function drag(page: Page, session: CDPSession, by: number) {
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 195, y }] });
  const [from, step] = by < 0 ? [200, 50] : [650, -50];
  let seen = await place(page);
  await touch('touchStart', from);
  for (let gone = step; Math.abs(gone) <= Math.abs(by) && !(by > 0 && (await atEnd(page))); gone += step) {
    await touch('touchMove', from + gone);
    await expect.poll(async () => Math.sign((await place(page)) - seen)).toBe(Math.sign(by));
    seen = await place(page);
  }
  await touch('touchEnd');
}

const ways: Record<string, (page: Page, by: number) => Promise<void>> = {
  'the wheel': async (page, by) => {
    await list(page).hover();
    await page.mouse.wheel(0, by);
  },
  'the keys': async (page, by) => {
    await page
      .getByRole('button', { name: /^Options for/ })
      .last()
      .focus();
    await page.keyboard.press(by < 0 ? 'PageUp' : 'End');
  },
  'a finger': async (page, by) => {
    const session = await page.context().newCDPSession(page);
    if (by < 0) return drag(page, session, by);
    while (!(await atEnd(page))) await drag(page, session, 400);
  },
};

for (const [way, goes] of Object.entries(ways))
  test(`a chat leaves you alone when you have gone up with ${way} and messages come, and follows you again at its end`, async ({
    browser,
  }) => {
    const world = pairWorld();
    for (let n = 30; n > 0; n -= 1)
      world.say(n % 2 === 0 ? 'ravi' : 'asha', `line ${String(n)} of a chat that is longer than a phone`, {
        minutesAgo: n * 2,
      });
    const live = livePair();
    const context = await browser.newContext({ viewport: phone, hasTouch: true });
    const page = await context.newPage();
    await live.join(page, 'asha');
    await openPair(page, world, 'asha', phone);
    await expect.poll(() => live.connected('asha')).toBe(true);
    await expect(page.getByText('line 1 of a chat')).toBeInViewport({ ratio: 1 });
    const hears = (words: string) => {
      world.say('ravi', words);
      live.refresh('asha');
    };

    const end = await place(page);
    await goes(page, -400);
    await expect.poll(() => place(page)).toBeLessThan(end - 200);
    await rests(page);
    const read = await place(page);
    hears('and this one while you read');
    await expect(page.getByText('and this one while you read')).toBeAttached();
    await rests(page);
    expect(await place(page)).toBe(read);
    await expect(page.getByText('and this one while you read')).not.toBeInViewport();

    await goes(page, 4000);
    await expect(page.getByText('and this one while you read')).toBeInViewport({ ratio: 1 });
    await rests(page);
    hears('now you are at the end');
    await expect(page.getByText('now you are at the end')).toBeInViewport({ ratio: 1 });
    await context.close();
  });
