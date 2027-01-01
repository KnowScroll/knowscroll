import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * Searching Talk (D-511) over labelled HTTP fixtures: names and messages, a message from long ago in its place in the chat,
 * the way back to the newest one, the messages that are missing in between, and Talk's column on a desktop.
 */
const phone = { width: 390, height: 844 };
const small = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };
const tides = { kind: 'scroll', title: 'CI why the Moon and Sun make tides', assetId: id(320) } as const;

/** Three hundred messages; two of them have the word, one long ago and one not. */
function longChat() {
  const world = pairWorld();
  for (let n = 1; n <= 300; n += 1)
    world.say(
      n % 3 === 0 ? 'asha' : 'ravi',
      n === 20
        ? 'the tide was so low that we walked to the island'
        : n === 290
          ? 'high tide is at six'
          : `message ${String(n)}`,
      { minutesAgo: (301 - n) * 60 },
    );
  world.inThread('CI Moon and tides', tides);
  return world;
}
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
/** The page under this one stays in the document, so only what can be seen counts. */
const hit = (page: Page, n: number) => page.getByTestId(`found-${id(1000 + n)}`).filter({ visible: true });
const chat = (page: Page) => page.getByTestId('conversation-messages').filter({ visible: true });
const inChat = (page: Page, words: string) => chat(page).getByText(words, { exact: true });
const toLatest = (page: Page) => page.getByRole('button', { name: 'Back to latest' });
/** How far the middle of a message is from the middle of what the header leaves of the chat. */
const offMiddle = (page: Page, words: string) =>
  inChat(page, words).evaluate((node) => {
    const list = node.closest('[data-testid="conversation-messages"]')!.getBoundingClientRect();
    const box = node.closest('[role="listitem"]')!.getBoundingClientRect();
    return Math.abs((box.top + box.bottom) / 2 - (list.top + 110 + list.bottom) / 2);
  });

for (const [appearance, viewport] of [
  ['dark', phone],
  ['light', small],
] as const)
  test(`at ${String(viewport.width)} px a message from long ago is found and stands in the middle of its chat (${appearance})`, async ({
    page,
  }) => {
    await wears(page, appearance);
    const world = longChat();
    await openPair(page, world, 'asha', viewport, '/conversations');
    await page.getByRole('button', { name: 'Search Talk' }).click();
    const field = page.getByRole('textbox', { name: 'Search names and messages' }).filter({ visible: true });
    await expect(field).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Search Talk' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);

    await field.pressSequentially('tide');
    await expect(page.getByRole('heading', { level: 2, name: 'Chats, threads and rooms' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Thread CI Moon and tides/ })).toBeVisible();
    await expect(hit(page, 290)).toBeVisible();
    await expect(hit(page, 20)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
    expect(page.url()).not.toContain('tide');

    await hit(page, 20).click();
    const words = 'the tide was so low that we walked to the island';
    await expect(inChat(page, words)).toBeInViewport({ ratio: 1 });
    expect(await offMiddle(page, words)).toBeLessThan(3);
    // A screen reader goes on from the message.
    await expect(chat(page).getByRole('listitem').filter({ hasText: words })).toBeFocused();
    await expect(chat(page).getByTestId('found-words')).toHaveText('tide');
    expect(page.url()).not.toContain('tide');
    // The light goes first, and then there is a way back.
    await expect(toLatest(page)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    // Nobody can be told that the newest messages were read.
    expect(world.readThrough('asha')).toBe(0);

    await toLatest(page).click();
    await expect(inChat(page, 'message 300')).toBeInViewport({ ratio: 1 });
    await expect(toLatest(page)).toHaveCount(0);
    await expect.poll(() => world.readThrough('asha')).toBe(300);

    await page.goBack();
    await expect(field).toHaveValue('tide');
    await expect(hit(page, 20)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Search Talk' })).toBeVisible();
  });

test('the messages in between are read on a press, and what the reader looks at stays where it is', async ({
  page,
}) => {
  await openPair(page, longChat(), 'asha', phone, '/conversations');
  await page.getByRole('button', { name: 'Search Talk' }).click();
  await page.getByRole('textbox', { name: 'Search names and messages' }).pressSequentially('island');
  await hit(page, 20).click();
  await expect(toLatest(page)).toBeVisible();
  const between = page.getByRole('button', { name: 'Show the messages in between' });
  await between.scrollIntoViewIfNeeded();
  // The last message of the part from long ago.
  const above = inChat(page, 'message 44');
  const before = (await above.boundingBox())!.y;
  await between.click();
  await expect(inChat(page, 'message 60')).toBeAttached();
  expect(Math.abs((await above.boundingBox())!.y - before)).toBeLessThan(2);
  for (let pages = 0; pages < 8 && (await between.count()) > 0; pages += 1) {
    await between.click();
    await expect(page.getByRole('button', { name: 'Loading' })).toHaveCount(0);
  }
  await expect(between).toHaveCount(0);
  await expect(inChat(page, 'message 150')).toBeAttached();
});

test('one chat is searched from the card behind the name', async ({ page }) => {
  const world = longChat();
  await openPair(page, world, 'asha', phone);
  await page.getByRole('button', { name: 'Open Ravi fixture’s card' }).click();
  await page.getByRole('button', { name: 'Search this chat' }).click();
  const field = page.getByRole('textbox', { name: 'Search in Ravi fixture' });
  await expect(page.getByTestId('name-card')).toHaveCount(0);
  await expect(field).toBeFocused();
  await field.pressSequentially('zebra');
  await expect(page.getByRole('heading', { level: 1, name: 'Nothing for “zebra”' })).toBeVisible();
  await field.fill('six');
  await expect(hit(page, 290)).toBeVisible();
  expect(world.asked.searches.at(-1)).toMatchObject({ words: 'six', within: id(20) });
  await hit(page, 290).click();
  await expect(inChat(page, 'high tide is at six')).toBeInViewport({ ratio: 1 });
});

for (const appearance of ['dark', 'light'] as const)
  test(`a desktop has the results in Talk’s column, beside the chats they open (${appearance})`, async ({ page }) => {
    await wears(page, appearance);
    await openPair(page, longChat(), 'asha', desktop, '/conversations');
    const open = page.getByRole('button', { name: 'Search Talk' });
    await open.click();
    const field = page.getByRole('textbox', { name: 'Search names and messages' }).filter({ visible: true });
    await expect(field).toBeFocused();
    await field.pressSequentially('tide');
    await hit(page, 20).click();
    const words = 'the tide was so low that we walked to the island';
    await expect(inChat(page, words)).toBeInViewport({ ratio: 1 });
    expect(await offMiddle(page, words)).toBeLessThan(3);
    // The results stay, with the one that is open marked, and the next one moves the same chat.
    await expect(field).toHaveValue('tide');
    await expect(hit(page, 20)).toHaveAttribute('aria-current', 'page');
    // It comes after the light on the message has gone: axe must not begin before it.
    await expect(toLatest(page)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await hit(page, 290).click();
    await expect(inChat(page, 'high tide is at six')).toBeInViewport({ ratio: 1 });
    // The focus stays in the results, so a screen reader is told.
    await expect(page.getByText('The chat is at that message now.')).toBeAttached();
    await expect(hit(page, 290)).toBeFocused();
    await expect(hit(page, 20)).not.toHaveAttribute('aria-current', 'page');

    // From the panel beside the chat the same column searches only this one.
    await page.getByRole('button', { name: 'Search this chat' }).filter({ visible: true }).click();
    const one = page.getByRole('textbox', { name: 'Search in Ravi fixture' }).filter({ visible: true });
    await expect(one).toBeFocused();
    await one.pressSequentially('six');
    await hit(page, 290).focus();
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect(page.getByRole('link', { name: /^Thread CI Moon and tides/ })).toBeVisible();
  });
