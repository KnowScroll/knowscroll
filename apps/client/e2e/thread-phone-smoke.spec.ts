import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { talkFixture, thread } from './talk-fixture';
import { isPlaying, nextPart, openPart, openThreadCard, partOpener, playing, threadPanel } from './thread-screen-page';

const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));

/**
 * A thread on a phone (#481, D-509): over labelled HTTP fixtures the messages keep nearly the whole screen under the worlds
 * and the name, the card behind them closes with Back before the thread is left, a Reel plays under the header, and the
 * messages are dated and timed. No backend.
 */
const threadAddress = `/threads/${thread.threadId}?m=${thread.membershipId}&r=1`;
const PHONE = { width: 390, height: 844 };

async function box(page: Page, locator: ReturnType<Page['locator']>) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('The part is measurable');
  return found;
}

test('on a phone the messages keep the screen: they run from the top of it to the message box', async ({ page }) => {
  await talkFixture(page, PHONE);
  await page.goto(threadAddress);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  const header = await box(page, page.getByTestId('chat-name'));
  const messages = await box(page, page.getByTestId('thread-messages'));
  expect(messages.y).toBeLessThanOrEqual(1);
  expect(messages.height / PHONE.height).toBeGreaterThanOrEqual(0.8);
  // The worlds and the name stand over them, in the middle and within the header's room.
  expect(header.y + header.height).toBeLessThanOrEqual(110);
  expect(Math.abs(header.x + header.width / 2 - PHONE.width / 2)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: process.env['KS_SHOTS'] ? `${process.env['KS_SHOTS']}/thread-390.png` : undefined });
});

test('the thread card closes with Back before the thread is left, gives the name its focus again, and a part closes it', async ({
  page,
}) => {
  await talkFixture(page, PHONE);
  await page.goto(threadAddress);
  const name = page.getByRole('button', { name: 'Open the thread card' });
  const card = await openThreadCard(page);
  await expect(partOpener(card, 1)).toHaveAccessibleName(/^Part 1 · CI part 1\. /);
  await expect(partOpener(card, 3)).toBeAttached();

  // Browser Back closes the card and leaves the thread where it was.
  await page.goBack();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/threads/${thread.threadId}`);

  // Esc does the same, and the name has the focus again.
  await openThreadCard(page);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(name).toBeFocused();

  await openPart(page, await openThreadCard(page), 2);
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('thread-player')).toContainText('CI part 2');
});

test('a window that grows to a desktop with the card open closes it, and the player plays', async ({ page }) => {
  await talkFixture(page, PHONE);
  await page.route('**/media/talk-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await page.goto(threadAddress);
  await openThreadCard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(threadPanel(page)).toBeVisible();
  await nextPart(page).click();
  await playing(page);
});

test('a Reel plays under the header once Watch was pressed; it folds, opens again and is put away', async ({
  page,
}) => {
  const { calls } = await talkFixture(page, PHONE);
  await page.route('**/media/talk-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await page.goto(threadAddress);
  const opened = () => calls.filter((call) => call.path === '/v1/experience/open').length;
  const player = page.getByTestId('thread-player');
  await expect(nextPart(page)).toBeVisible();
  await expect(player).toHaveCount(0);
  expect(opened()).toBe(0);
  await nextPart(page).focus();
  await page.keyboard.press('Enter');
  // The round button is for the Reel now, and the focus is on what it opened. It plays by itself.
  await expect(player).toBeFocused();
  await expect(nextPart(page)).toHaveCount(0);
  await playing(page);
  const time = () => page.locator('video').evaluate((node) => (node as HTMLVideoElement).currentTime);

  // Folded it is one bar with a small round picture, and it plays on.
  await player.getByRole('button', { name: 'Fold the player' }).click();
  await expect.poll(async () => (await box(page, player)).height).toBeLessThanOrEqual(60);
  await expect.poll(async () => (await box(page, page.getByTestId('player-picture'))).width).toBe(34);
  const folded = await time();
  await expect.poll(time).toBeGreaterThan(folded + 0.5);
  expect(await isPlaying(page)).toBe(true);

  // Both buttons do the same: the one in the bar, and the round one.
  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => isPlaying(page)).toBe(false);
  await page.getByRole('button', { name: 'Play Part 2', exact: true }).click();
  await playing(page);
  await player.getByRole('button', { name: 'Open the player' }).click();
  await expect.poll(async () => (await box(page, page.getByTestId('player-picture'))).height).toBeGreaterThan(150);
  await player.getByRole('button', { name: 'Put the player away' }).click();
  await expect(player).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Conversation' })).toBeFocused();
  await expect(nextPart(page)).toBeVisible();
  expect(opened()).toBe(1);
});

test('messages are dated by day and timed by run, and nobody is shown watching or on a part', async ({ page }) => {
  await talkFixture(page, PHONE);
  await page.goto(threadAddress);
  await expect(page.getByText('That last part surprised me.')).toBeVisible();
  const times = page.getByTestId('message-time');
  await expect(times).toHaveCount(3);
  for (const time of await times.allTextContents()) expect(time).toMatch(/\d{1,2}:\d{2}/);
  // One capsule for the day, in words with the weekday (T3: "Sat 24 Oct"; the fixture's messages are all of one October day, long past).
  await expect(page.getByRole('heading', { name: /^[A-Za-z]{3},? \d{1,2} Oct( 2026)?$/ })).toHaveCount(1);
  // Nobody in this fixture shares a place: neither the page nor the card says where anyone is.
  const nobodyPlaced = /watching|(?:is|are) on part/i;
  expect(await page.locator('body').innerText()).not.toMatch(nobodyPlaced);
  const card = await openThreadCard(page);
  expect(await card.innerText()).not.toMatch(nobodyPlaced);
});

test('on a desktop the card lies beside the conversation with the parts and the people', async ({ page }) => {
  await talkFixture(page, { width: 1440, height: 900 });
  await page.goto(threadAddress);
  const panel = threadPanel(page);
  const talk = page.getByRole('region', { name: 'Conversation' });
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  await expect(partOpener(panel, 1)).toBeVisible();
  await expect(partOpener(panel, 3)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Watch Part 2', exact: true })).toBeVisible();
  await expect(panel.getByText('Ravi fixture')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open the thread card' })).toHaveCount(0);
  const left = await box(page, talk);
  const right = await box(page, panel);
  expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
  expect(right.width).toBeGreaterThanOrEqual(380);
  expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
  if (process.env['KS_SHOTS']) await page.screenshot({ path: `${process.env['KS_SHOTS']}/thread-1440.png` });
});
