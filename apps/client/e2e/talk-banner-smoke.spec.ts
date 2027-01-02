import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import seasons from '@knowscroll/scroll-model/fixtures/seasons-stage-ci.json';
import { encounterFixture, readCover } from './encounter-fixture';
import { livePair } from './live-fixture';
import { openTalkList, serveTalkList } from './talk-list-fixture';
import { pairAddress } from './talk-pair-fixture';

/**
 * The banner for a message that comes while the person is elsewhere in the app (D-508), in the production export: Talk's
 * list over labelled fixtures, with a stand-in for the live connection that says when to read again.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const settings = '/account/notifications';
/** The app's first reads of these say what was waiting when it opened. */
const LISTS = ['/v1/social/conversations/inbox', '/v1/social/threads/inbox'];

const banner = (page: Page) => page.getByTestId('chat-banner');
async function wears(page: Page, preferences: Record<string, unknown>) {
  await page.addInitScript(
    (value) => window.localStorage.setItem('ks.device.preferences', value),
    JSON.stringify(preferences),
  );
}
/** The banner is in its place, and stays while the mouse is on it: a slow machine takes longer over a scan than it has. */
async function holds(page: Page) {
  await banner(page).hover();
  await expect.poll(async () => (await banner(page).boundingBox())?.y).toBe(12);
  await expect(banner(page).locator('..')).toHaveCSS('opacity', '1');
}
async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id: rule, nodes }) => ({ rule, targets: nodes.map((node) => node.target.join(' ')) }));
}

/** Asha has the app open at `address`, with its live connection. */
async function at(page: Page, address: string, viewport = phone) {
  const live = livePair();
  await live.join(page, 'asha');
  /** Opens a page whose app is connected and knows what was waiting already: only what comes after that is news. */
  const opens = async <T>(place: string, open: () => Promise<T>) => {
    // The page that is being left may still read and connect too: only what comes after it counts.
    let before: number | undefined;
    page.once('framenavigated', () => (before = live.joined('asha')));
    const lists = LISTS.map((list) =>
      page.waitForResponse((answer) => before !== undefined && answer.url().endsWith(list)),
    );
    const opened = await open();
    await Promise.all(lists.map(async (answer) => (await answer).finished()));
    // Talk's unread mark (Ravi's message waits from the start) is drawn from the same read of the chats as the banner.
    if (place === settings)
      await expect(page.getByTestId('destination-conversations')).toHaveAccessibleDescription('Unread messages');
    // A chat that is open on a phone has no such mark. That the page is idle after the answers is the nearest sign.
    else await page.evaluate(() => new Promise((idle) => requestIdleCallback(idle)));
    await expect.poll(() => live.joined('asha') > (before ?? Infinity)).toBe(true);
    return opened;
  };
  const talk = await opens(address, () => openTalkList(page, viewport, { address }));
  await expect(banner(page)).toHaveCount(0);
  return {
    opens: (place: string) => opens(place, () => page.goto(place)),
    /** Somebody writes, and her app hears that there is something to read. */
    hears: (who: 'ravi' | 'meera' | 'kenji', words: string) => {
      talk.says(who, words);
      live.refresh('asha');
    },
  };
}

test('a friend writes while you are elsewhere: the banner says who and what, and a tap opens the chat', async ({
  page,
}) => {
  await wears(page, { appearance: 'light' });
  const talk = await at(page, settings);
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="flying-face"]') !== null) document.body.dataset['flew'] = 'yes';
    }).observe(document.body, { subtree: true, childList: true });
  });
  talk.hears('ravi', 'The Sun bit is wild.');
  await expect(banner(page)).toContainText('Ravi fixture');
  await expect(banner(page)).toContainText('The Sun bit is wild.');
  // It reads itself out without taking the focus, and lies inside the window.
  await expect(page.locator('[aria-live="polite"]').filter({ has: banner(page) })).toHaveCount(1);
  await holds(page);
  expect(await banner(page).boundingBox()).toMatchObject({ x: 10, width: 370 });
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'Ravi fixture: The Sun bit is wild. Open the chat' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ravi fixture' })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-flew', 'yes');
  await expect(page.getByTestId('conversation-messages').getByText('The Sun bit is wild.')).toBeInViewport();
  await expect(banner(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${settings}$`));
});

test('in a chat, only the others have a banner; it goes by itself, by its button and by a flick up', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: phone, hasTouch: true });
  const page = await context.newPage();
  const read: unknown[] = [];
  page.on('request', (request) => {
    if (request.url().includes('mark-read')) read.push(request.postDataJSON());
  });
  const talk = await at(page, pairAddress('asha'));
  talk.hears('ravi', 'in this very chat');
  await expect(page.getByTestId('conversation-messages').getByText('in this very chat')).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  const before = read.length;

  talk.hears('meera', 'one');
  await expect(banner(page)).toContainText('one');
  talk.hears('meera', 'two');
  await expect(banner(page)).toContainText('two');
  await expect(banner(page)).toHaveCount(1);
  await expect(banner(page)).toHaveCount(0, { timeout: 6_000 });

  talk.hears('meera', 'three');
  await banner(page).getByRole('button', { name: 'Close' }).click();
  await expect(banner(page)).toHaveCount(0, { timeout: 1_000 });

  talk.hears('kenji', 'four');
  await expect.poll(async () => (await banner(page).boundingBox())?.y).toBe(12);
  const finger = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
    finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 160, y }] });
  await touch('touchStart', 70);
  for (const y of [60, 45, 30, 18]) await touch('touchMove', y);
  await touch('touchEnd', 18);
  await expect(banner(page)).toHaveCount(0, { timeout: 1_000 });
  // Putting it away opens nothing and reads nothing.
  await expect(page.getByRole('heading', { level: 1, name: 'Ravi fixture' })).toBeVisible();
  expect(read.length).toBe(before);
});

test('over a Scroll that is being read, several chats are one banner, and it opens Talk', async ({ page }) => {
  await wears(page, { appearance: 'dark' });
  const live = livePair();
  await live.join(page, 'asha');
  await encounterFixture(page, 'scroll', {
    series: true,
    viewport: phone,
    scrollDocument: seasons as unknown as Record<string, unknown>,
  });
  const talk = await serveTalkList(page);
  await page.goto('/explore');
  await readCover(page);
  await expect(page.getByTestId('folio-scroller')).toBeVisible();
  await expect.poll(() => live.connected('asha')).toBe(true);
  await page.waitForTimeout(500);
  talk.says('meera', 'Just finished Part 2.');
  talk.says('kenji', 'Saving it for the train');
  live.refresh('asha');
  await expect(banner(page)).toContainText('2 new messages');
  // They wrote in the same moment, so either can be named first.
  await expect(banner(page)).toContainText(/(Meera fixture and Kenji|Kenji fixture and Meera) fixture/);
  await holds(page);
  // The banner is as dark in Light, so its round mark is cream in both: the page's own paper turns dark in Dark.
  await expect(page.getByTestId('banner-mark')).toHaveCSS('background-color', 'rgb(255, 251, 240)');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: /^2 new messages: .*Open Talk$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Talk' })).toBeVisible();
});

test('on a desktop the list beside a chat tells it, and elsewhere the banner stands in the middle', async ({
  page,
}) => {
  const talk = await at(page, pairAddress('asha'), desktop);
  talk.hears('meera', 'look at this one');
  await expect(page.getByRole('link', { name: /^Meera fixture, unread, look at this one/ })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await talk.opens(settings);
  talk.hears('kenji', 'and this one');
  await expect(banner(page)).toContainText('and this one');
  const { x, width } = (await banner(page).boundingBox())!;
  expect(x + width / 2).toBeCloseTo(desktop.width / 2, 0);
  expect(width).toBeLessThanOrEqual(680);
});

test('with Chat banners off there is none, and who had Room mentions off has it off', async ({ page }) => {
  await wears(page, { appearance: 'dark', mentionBanners: false });
  const talk = await at(page, settings);
  const choice = page.getByRole('switch', { name: 'Chat banners' });
  await expect(choice).not.toBeChecked();
  talk.hears('meera', 'quiet');
  await page.waitForTimeout(800);
  await expect(banner(page)).toHaveCount(0);
  await choice.click();
  await page.waitForTimeout(300);
  await expect(banner(page)).toHaveCount(0);
  talk.hears('kenji', 'and now');
  await expect(banner(page)).toContainText('and now');
});
