import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { openParty, partyAddress, partyWorld, type PartyWorld } from './thread-party-fixture';
import { isPlaying, nextPart, openThreadCard, partOpener, partSheet, playing, threadPanel } from './thread-screen-page';

/**
 * A part of a thread on its own (D-509, #1040) in the production export, over the labelled fixture of two people in one
 * series: its sheet, the thread's +, the Reel's player, what moves when a friend moves on, and the end of a part that is
 * read. Pictures are written only when `KS_PART_SHOTS` names a folder.
 */
const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function open(
  page: Page,
  world: PartyWorld,
  viewport = phone,
  appearance: 'light' | 'dark' = 'dark',
  textSize?: 'largest',
) {
  await page.addInitScript(
    (value) => window.localStorage.setItem('ks.device.preferences', value),
    JSON.stringify({ appearance, ...(textSize === undefined ? {} : { textSize }) }),
  );
  await page.route('**/media/talk-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await openParty(page, world, 'asha', viewport);
  await expect(page.getByTestId('chat-face')).toBeVisible();
}

async function shot(page: Page, name: string) {
  const folder = process.env['KS_PART_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

async function seriousViolations(page: Page) {
  // Contrast is judged on what is painted: nothing may still be sliding in.
  await page.waitForTimeout(700);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id: rule, nodes }) => ({ rule, at: nodes.slice(0, 3).map((node) => node.html.slice(0, 160)) }));
}

/** The thread reads again, as it does when the page comes back into view. */
const readsAgain = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
const plus = (page: Page) => page.getByRole('button', { name: 'Call it or share a moment' });
const opensOf = (world: PartyWorld) => world.calls.filter(({ path }) => path === '/v1/experience/open').length;

/** Asha finished Part 1 and Ravi is on Part 2. */
function started(options: Parameters<typeof partyWorld>[0] = {}) {
  const world = partyWorld(options);
  world.setPlace('asha', 1, 'finished');
  world.setPlace('ravi', 2, 'on');
  return world;
}

for (const look of ['dark', 'light'] as const)
  test(`a part’s row opens its sheet, which says who is there and reads it (${look})`, async ({ page }) => {
    const world = started({ scrolls: true, call: true });
    await open(page, world, phone, look);
    const card = await openThreadCard(page);
    await partOpener(card, 2).click();
    const sheet = partSheet(page, 2);
    await expect(sheet).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(sheet.getByText('Part 2 of 3 · Scroll')).toBeVisible();
    await expect(sheet.getByTestId('part-people')).toHaveText('Ravi fixture is on it');
    await expect(sheet.getByText('Open Part 2 and pick a bit to post.')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `part-390-${look}`);

    // Browser Back closes it and stays in the thread; nothing was opened.
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(new URL(partyAddress('asha'), 'http://x').pathname);
    expect(opensOf(world)).toBe(0);

    await partOpener(await openThreadCard(page), 2).click();
    await sheet.getByRole('link', { name: 'Read Part 2' }).click();
    await expect(page.getByTestId('folio-scroller')).toBeVisible();
    expect(opensOf(world)).toBe(1);
  });

test('beside the thread on a desktop a part opens the same sheet', async ({ page }) => {
  const world = started();
  await open(page, world, desktop, 'light');
  await partOpener(threadPanel(page), 3).click();
  const sheet = partSheet(page, 3);
  await expect(sheet.getByText('Part 3 of 3 · Reel')).toBeVisible();
  await expect(sheet.getByTestId('part-people')).toHaveText('Nobody yet');
  expect(await seriousViolations(page)).toEqual([]);
  await shot(page, 'part-1440-light');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(partOpener(threadPanel(page), 3)).toBeFocused();
});

for (const look of ['dark', 'light'] as const)
  test(`the + calls it before a part while that can be done, and shares a moment (${look})`, async ({ page }) => {
    const world = started({ call: true });
    await open(page, world, phone, look);
    await plus(page).click();
    const menu = page.getByRole('menu', { name: 'Call it or share a moment' });
    await expect(menu.getByRole('menuitem')).toHaveCount(2);
    await expect(menu.getByText('Open Part 2 and pick a bit to post')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `plus-390-${look}`);
    await menu.getByRole('menuitem', { name: 'Call it before Part 2' }).click();
    await expect(page.getByTestId('call-card')).toBeVisible();
    await page.getByTestId('call-option-0').click();
    await page.getByTestId('call-lock').click();
    await expect.poll(() => world.lockOf('asha')).toBe(0);
    await page.getByTestId('call-close').click();

    // Called: there is nothing left to call, and the moment is of the part that is open.
    await plus(page).click();
    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await nextPart(page).click();
    await playing(page);
    await plus(page).click();
    await menu.getByRole('menuitem', { name: 'Share a moment' }).click();
    await expect(page.getByRole('dialog', { name: 'Share a moment' })).toBeVisible();
    await expect.poll(() => isPlaying(page)).toBe(false);
    // Closing it gives the playing back.
    await page.keyboard.press('Escape');
    await playing(page);
    expect(opensOf(world)).toBe(1);
  });

for (const look of ['dark', 'light'] as const)
  test(`the player has its picture, folds to one bar and plays on, and goes with a flick up (${look})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: phone, hasTouch: true });
    const page = await context.newPage();
    const world = started();
    await open(page, world, phone, look);
    await nextPart(page).click();
    await playing(page);
    const player = page.getByTestId('thread-player');
    await expect(player).toContainText('Part 2 · Reel · 0:03');
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `player-390-${look}`);
    await player.getByRole('button', { name: 'Fold the player' }).click();
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `player-folded-390-${look}`);
    await expect(page.locator('video')).toHaveCount(1);
    expect(await isPlaying(page)).toBe(true);

    const bar = await page.getByTestId('player-bar').boundingBox();
    if (bar === null) throw new Error('The bar is drawn');
    const finger = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
      finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 160, y }] });
    const from = bar.y + 30;
    await touch('touchStart', from);
    for (const up of [10, 25, 45]) await touch('touchMove', from - up);
    await touch('touchEnd', from - 45);
    await expect(player).toHaveCount(0);
    await expect(nextPart(page)).toBeVisible();
    expect(opensOf(world)).toBe(1);
    await context.close();
  });

test('a playing Reel stays silent while the card makes way for a part’s sheet, and plays on after it', async ({
  page,
}) => {
  await open(page, started());
  await nextPart(page).click();
  await playing(page);
  const card = await openThreadCard(page);
  await expect.poll(() => isPlaying(page)).toBe(false);
  const starts = await page.locator('video').evaluateHandle((node) => {
    const seen = { times: 0 };
    node.addEventListener('play', () => (seen.times += 1));
    return seen;
  });
  await partOpener(card, 1).click();
  await expect(partSheet(page, 1)).toBeVisible();
  await page.waitForTimeout(700);
  expect(await starts.evaluate((seen) => seen.times)).toBe(0);
  await page.keyboard.press('Escape');
  await playing(page);
  expect(await starts.evaluate((seen) => seen.times)).toBe(1);
});

test('the player makes room for bigger letters, and for the words when a Reel could not be opened', async ({
  page,
}) => {
  await open(page, started(), { width: 320, height: 700 }, 'light', 'largest');
  await nextPart(page).click();
  await playing(page);
  const box = async (testID: string) => {
    const found = await page.getByTestId(testID).boundingBox();
    if (found === null) throw new Error(`${testID} is drawn`);
    return found;
  };
  const words = page.getByRole('button', { name: 'Fold the player' });
  const inner = await words.evaluate((node) => ({ needs: node.scrollHeight, has: node.clientHeight }));
  expect(inner.needs).toBeLessThanOrEqual(inner.has);
  const bar = await box('player-bar');
  expect((await box('player-picture')).y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  await shot(page, 'player-320-largest');
  await page.getByRole('button', { name: 'Put the player away' }).click();

  await page.route('**/v1/experience/open', (route) => route.abort());
  await nextPart(page).click();
  await expect(page.getByRole('alert')).toContainText('This Reel isn’t available.');
  await page.waitForTimeout(700);
  const [foot, player] = [await box('player-foot'), await box('thread-player')];
  expect(foot.y + foot.height).toBeLessThanOrEqual(player.y + player.height);
  expect(await seriousViolations(page)).toEqual([]);
  await shot(page, 'player-failed-320-largest');
});

test('the worlds are drawn once it is known where you are, and not moved there from a guess', async ({ page }) => {
  const world = started();
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await openParty(page, world, 'asha', phone);
  await page.route('**/v1/social/threads/places/read', async (route) => {
    await asked;
    await route.fallback();
  });
  await page.reload();
  // The thread is there, and where its people are is still being read.
  await expect(page.getByText('Starting it tonight.')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('world-cluster')).toHaveCount(0);
  await expect(nextPart(page)).toHaveCount(0);
  answer();
  const cluster = page.getByTestId('chat-face');
  await expect(cluster.getByTestId('world-middle').getByTestId(`face-${id(11)}`)).toBeAttached();
  await expect(cluster.getByTestId('world-before').getByTestId('world-done')).toBeAttached();
});

test('a friend who moves on is said for a moment while their face goes there, and it is nowhere later', async ({
  page,
}) => {
  const world = started();
  await open(page, world);
  const face = (place: 'middle' | 'after') =>
    page
      .getByTestId('chat-face')
      .getByTestId(`world-${place}`)
      .getByTestId(`face-${id(11)}`);
  await expect(face('middle')).toBeAttached();
  const line = page.getByTestId('live-line');
  await expect(line).toHaveText('');
  world.setPlace('ravi', 3, 'on');
  await readsAgain(page);
  await expect(line).toContainText('Ravi fixture moved on to Part 3');
  await shot(page, 'moves-390-hop');
  await expect(face('after')).toBeAttached();
  await shot(page, 'moves-390');
  await expect(line).toHaveText('', { timeout: 6_000 });
  await expect(page.getByTestId('thread-messages')).not.toContainText('moved on');

  // What is there when the thread opens is no news.
  await page.reload();
  await expect(face('after')).toBeAttached();
  await expect(line).toHaveText('');
});

for (const look of ['dark', 'light'] as const)
  test(`the end of a part says you finished it and leads on (${look})`, async ({ page }) => {
    const world = started({ scrolls: true, reels: [3] });
    await open(page, world, phone, look);
    await nextPart(page).click();
    await expect(page.getByTestId('folio-scroller')).toBeVisible();
    await page.getByRole('group', { name: 'Scroll reader' }).focus();
    await page.keyboard.press('End');
    const end = page.getByTestId('part-end');
    await expect(end).toBeInViewport();
    await expect(end.getByText('Finished Part 2?')).toBeVisible();
    await shot(page, `end-asks-390-${look}`);
    await end.getByRole('button', { name: 'I’ve finished this part' }).click();
    await expect(end).toContainText('Ravi fixture is here too. The thread can see you finished Part 2.');
    await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 2, state: 'finished' });
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `end-390-${look}`);

    // The next part is a Reel: it plays in the thread, which is the screen under this one.
    await end.getByRole('button', { name: 'Watch Part 3' }).click();
    await expect(page.getByTestId('thread-player')).toContainText('CI part 3');
    await playing(page);
    await expect(page.getByRole('button', { name: 'Pause Part 3', exact: true })).toBeVisible();
  });

test('the end of a part says when the thread could not be told, and tells it on another try', async ({ page }) => {
  const world = started({ scrolls: true });
  await open(page, world);
  await nextPart(page).click();
  await expect(page.getByTestId('folio-scroller')).toBeVisible();
  await page.getByRole('group', { name: 'Scroll reader' }).focus();
  await page.keyboard.press('End');
  const end = page.getByTestId('part-end');
  await expect(end).toBeInViewport();
  const told = '**/v1/social/threads/places/set';
  await page.route(told, (route) => route.abort());
  await end.getByRole('button', { name: 'I’ve finished this part' }).click();
  await expect(end).toContainText('The thread couldn’t be told. Check your connection, then try again.');
  await expect(end).not.toContainText('can see');
  await shot(page, 'end-untold-390');
  await page.unroute(told);
  await end.getByRole('button', { name: 'Try again' }).click();
  await expect(end).toContainText('The thread can see you finished Part 2.');
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 2, state: 'finished' });
});

test('the next Scroll takes the place of this one, so Back goes to the thread', async ({ page }) => {
  const world = started({ scrolls: true });
  await open(page, world);
  await nextPart(page).click();
  await expect(page.getByTestId('folio-scroller')).toBeVisible();
  await page.getByRole('group', { name: 'Scroll reader' }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'I’ve finished this part' }).click();
  await page.getByRole('link', { name: 'Read Part 3' }).click();
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 3, state: 'on' });
  await expect(page.getByText('CI part 3').first()).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('chat-face')).toBeVisible();
  // Your part is the third now: the second has its check.
  await expect(page.getByTestId('chat-face').getByTestId('world-before').getByTestId('world-done')).toBeAttached();
});
