import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openTalkList } from './talk-list-fixture';

/** Talk's list (D-506): threads, people and rooms in one look, what stands above them, and what a chat does as it opens. */
const phone = { width: 390, height: 844 };
const small = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };

async function wears(page: Page, appearance: 'light' | 'dark') {
  await page.addInitScript(
    (value) => window.localStorage.setItem('ks.device.preferences', value),
    JSON.stringify({ appearance }),
  );
}
async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id: rule, nodes }) => ({ rule, targets: nodes.map((node) => node.target.join(' ')) }));
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Who the rows of People are with, from the top. */
const people = (page: Page) =>
  page
    .getByRole('list', { name: 'People' })
    .getByRole('link')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label')?.split(',')[0]));
/** Notes whether the friend’s face was ever on its way while the chat opened. */
const watchOpening = (page: Page) =>
  page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="flying-face"]') !== null) document.body.dataset['flew'] = 'yes';
    }).observe(document.body, { subtree: true, childList: true });
  });
const list = (page: Page) => page.getByRole('link', { name: /^Thread CI Moon and tides/ });

for (const [appearance, viewport] of [
  ['dark', phone],
  ['light', small],
] as const)
  test(`at ${String(viewport.width)} px the list keeps its headings while it loads, and then has everything (${appearance})`, async ({
    page,
  }) => {
    await wears(page, appearance);
    const talk = await openTalkList(page, viewport, { reads: 'held', invitedBy: true, matched: true });
    await expect(page.getByRole('progressbar', { name: 'Loading your chats' })).toBeVisible();
    for (const heading of ['Threads', 'People', 'Rooms'])
      await expect(page.getByText(heading, { exact: true })).toBeVisible();
    talk.answer();

    await expect(page.getByRole('link', { name: /^Thread CI Moon and tides, part 2 of 3, unread, / })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /^Ravi fixture, unread, Did you see the second part\?/ }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /^Private room CI the telescope club, .*3 mentions/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Room CI tidewatchers, .*notifications off/ })).toBeVisible();
    for (const heading of ['Threads', 'People', 'Rooms'])
      await expect(page.getByRole('heading', { level: 2, name: heading, exact: true })).toBeVisible();

    const thread = page.getByRole('region', { name: /CI the story of stars/ });
    await expect(thread.getByRole('button', { name: 'Join the thread' })).toBeVisible();
    await expect(thread.getByRole('button', { name: 'Not now' })).toBeVisible();
    const matched = page.getByTestId('match-invite');
    await expect(matched.getByText('Matched by KnowScroll · 4 readers')).toBeVisible();
    await expect(matched.getByRole('button', { name: 'Join the room' })).toBeVisible();

    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(await seriousViolations(page)).toEqual([]);
  });

test('somebody who writes goes to the top of the people', async ({ page }) => {
  // The list asks again every half minute, in case a live hint was lost. The test's clock goes there at once.
  await page.clock.install();
  const talk = await openTalkList(page, phone);
  await expect(list(page)).toBeVisible();
  expect(await people(page)).toEqual(['Ravi fixture', 'Kenji fixture', 'Meera fixture']);
  // Somebody is on Ravi's row with the keyboard. The row keeps the focus while Meera's goes past it.
  await page.getByRole('link', { name: /^Ravi fixture/ }).focus();
  talk.says('meera', 'look at this one');
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('link', { name: /^Meera fixture, unread, look at this one/ })).toBeVisible();
  await expect.poll(() => people(page)).toEqual(['Meera fixture', 'Ravi fixture', 'Kenji fixture']);
  await expect(page.getByRole('link', { name: /^Ravi fixture/ })).toBeFocused();
});

test('a list that didn’t load says so, and comes with Try again', async ({ page }) => {
  const talk = await openTalkList(page, phone, { reads: 'failed' });
  await expect(page.getByRole('heading', { name: 'Talk didn’t load' })).toBeVisible({ timeout: 20_000 });
  talk.answer();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(list(page)).toBeVisible();
});

test('on a phone a chat opens from its row, and its header ends up with the face', async ({ page }) => {
  await openTalkList(page, phone);
  await watchOpening(page);
  await page.getByRole('link', { name: /^Ravi fixture/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ravi fixture' })).toBeVisible();
  await expect(page.getByTestId('flying-face')).toHaveCount(0);
  await expect(page.locator('body')).toHaveAttribute('data-flew', 'yes');
  await expect(page.getByTestId('chat-face')).toHaveCSS('opacity', '1');
  // The list is still there behind the chat, with the same words.
  await expect(page.getByTestId('conversation-messages').getByText('Did you see the second part?')).toBeInViewport();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: /^Back to Talk/ }).click();
  await expect(list(page)).toBeVisible();
});

test('on a desktop the list is a column of 360 px that stays where it is while a chat opens beside it', async ({
  page,
}) => {
  await openTalkList(page, desktop);
  await expect(page.getByRole('heading', { level: 1, name: 'Talk' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick a conversation' })).toBeVisible();
  const before = await list(page).boundingBox();
  await page.getByRole('link', { name: /^Ravi fixture/ }).click();
  const column = page.getByRole('complementary', { name: 'Conversations' });
  await expect(column.getByRole('link', { name: /^Ravi fixture/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1, name: 'Ravi fixture' })).toBeVisible();
  expect((await column.boundingBox())!.width).toBe(360);
  expect(await column.getByRole('link', { name: /^Thread CI Moon and tides/ }).boundingBox()).toEqual(before);
  expect(await seriousViolations(page)).toEqual([]);
});

test('on a desktop the list beside a chat can be put away, and stays away until it is brought back (#1055)', async ({
  page,
}) => {
  await openTalkList(page, desktop);
  await page.getByRole('link', { name: /^Ravi fixture/ }).click();
  const column = page.getByRole('complementary', { name: 'Conversations' }).filter({ visible: true });
  const hide = page.getByRole('button', { name: 'Hide the chat list' }).filter({ visible: true });
  const show = page.getByRole('button', { name: /^Show the chat list/ }).filter({ visible: true });
  const messages = page.getByTestId('conversation-messages').filter({ visible: true });
  const across = async () => Math.round((await messages.boundingBox())!.width);
  await expect(hide).toBeVisible();
  const beside = await across();

  await hide.click();
  await expect(column).toHaveCount(0);
  // The chat has the room, and the keyboard goes on from the button that brings the list back.
  await expect.poll(across).toBe(beside + 360);
  await expect(show).toBeFocused();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await seriousViolations(page)).toEqual([]);

  await page.reload();
  await expect(show).toBeVisible();
  await expect(column).toHaveCount(0);

  await show.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await column.boundingBox())?.width).toBe(360);
  await expect.poll(across).toBe(beside);
  await expect(hide).toBeFocused();
  await expect(show).toHaveCount(0);

  // A search stands in the list, so it brings the list back too.
  await hide.click();
  await expect(column).toHaveCount(0);
  await page.getByRole('button', { name: 'Search this chat' }).filter({ visible: true }).click();
  await expect(page.getByRole('textbox', { name: 'Search in Ravi fixture' })).toBeFocused();
});

test('putting the list away takes the keyboard along once, and never again by itself (#1055)', async ({ page }) => {
  await openTalkList(page, desktop);
  await page.getByRole('link', { name: /^Ravi fixture/ }).click();
  const hide = page.getByRole('button', { name: 'Hide the chat list' }).filter({ visible: true });
  const show = page.getByRole('button', { name: /^Show the chat list/ }).filter({ visible: true });
  const box = page.getByRole('textbox', { name: 'Message Ravi fixture' }).filter({ visible: true });
  // Put away and brought back before it has gone.
  await hide.click();
  await page.keyboard.press('Enter');
  await expect(hide).toBeFocused();

  // The window gets too narrow for the list and wide again while the person writes.
  const narrowAndBack = async () => {
    await box.focus();
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(page.getByRole('button', { name: /^Back to Talk/ }).filter({ visible: true })).toBeVisible();
    await page.setViewportSize(desktop);
  };
  await narrowAndBack();
  await expect(hide).toBeVisible();
  await expect(box).toBeFocused();
  await hide.click();
  await expect(show).toBeFocused();
  await narrowAndBack();
  await expect(show).toBeVisible();
  await expect(box).toBeFocused();
});
