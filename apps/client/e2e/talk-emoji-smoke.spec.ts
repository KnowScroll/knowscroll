import { AxeBuilder } from './axe';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { openPair, pairWorld, standsStill, type PairWorld, type Who } from './talk-pair-fixture';

/**
 * Emoji in Talk, in the production export (D-515): typing a code, the picker with a mouse, a keyboard and a finger, copying,
 * what the other one sees, that they move and stand still when asked to, reacting with any of them (D-516), and axe.
 * Labelled HTTP fixtures, no backend.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function person(
  browser: Browser,
  world: PairWorld,
  who: Who,
  { viewport = desktop, kept = {} }: { viewport?: typeof phone; kept?: Record<string, unknown> } = {},
) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 600 });
  await context.addInitScript((value) => {
    if (localStorage.getItem('ks.device.preferences') === null) localStorage.setItem('ks.device.preferences', value);
  }, JSON.stringify(kept));
  const page = await context.newPage();
  await openPair(page, world, who, viewport);
  // The first page of a slow machine takes a while.
  await expect(page.getByTestId('conversation-messages')).toBeVisible({ timeout: 20_000 });
  return { context, page };
}

const boxOf = (page: Page) => page.getByRole('textbox', { name: /^Message / });
const smiley = (page: Page) => page.getByRole('button', { name: 'Emoji', exact: true });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Emoji' });

/** How many different pictures a moving emoji shows within a second. */
async function pictures(emoji: Locator): Promise<number> {
  const seen = new Set<string>();
  for (let look = 0; look < 10; look += 1) {
    seen.add(await emoji.locator('canvas').evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL()));
    await emoji.page().waitForTimeout(100);
  }
  return seen.size;
}

async function seriousProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html.slice(0, 120)).join(' | ')}`);
}

test('the empty box is one line on the narrowest phone, with the smiley at its end', async ({ browser }) => {
  const { context, page } = await person(browser, pairWorld(), 'asha', { viewport: { width: 320, height: 568 } });
  await expect(smiley(page)).toBeInViewport({ ratio: 1 });
  // A long name is cut before the smiley, not drawn under it.
  const hint = page.getByTestId('composer-hint');
  await expect(hint).toHaveText('Message Ravi fixture');
  const room = await hint.evaluate((words) => {
    const { paddingRight } = getComputedStyle(words);
    return {
      end: words.getBoundingClientRect().right - parseFloat(paddingRight),
      cut: getComputedStyle(words).textOverflow,
    };
  });
  expect(room.cut).toBe('ellipsis');
  expect(room.end).toBeLessThanOrEqual((await smiley(page).boundingBox())?.x ?? 0);
  const height = () => boxOf(page).evaluate((box) => Math.round(box.getBoundingClientRect().height));
  const empty = await height();
  await boxOf(page).fill('a');
  await expect(hint).toHaveCount(0);
  expect(await height()).toBe(empty);
  expect(empty).toBeLessThan(50);
  await context.close();
});

test('a code becomes an emoji, and the friend sees it move', async ({ browser }) => {
  const world = pairWorld();
  const { context, page } = await person(browser, world, 'asha');
  const box = boxOf(page);
  await box.click();
  await box.pressSequentially('We did it :par');
  const list = page.getByRole('menu', { name: 'Emoji that fit' });
  await expect(list.getByRole('menuitem').first()).toHaveText(':party-parrot:');
  await box.press('Enter');
  await expect(list).toBeHidden();
  // Enter chose an emoji and sent nothing.
  await expect(page.getByTestId('conversation-messages').getByText('We did it')).toHaveCount(0);
  await box.pressSequentially(' :tada:');
  await box.press('Enter');
  await expect(box).toHaveValue('');
  await expect(page.getByTestId('conversation-messages').getByText('We did it')).toBeVisible();

  const ravi = await person(browser, world, 'ravi');
  const bubble = ravi.page.getByTestId(/^bubble-/).last();
  await expect(bubble.getByTestId('party-party-parrot')).toBeVisible();
  await expect(bubble).not.toContainText(':party-parrot:');
  const party = bubble.getByTestId('moving-emoji');
  await expect(party.locator('canvas')).toBeVisible();
  await expect.poll(() => pictures(party), { timeout: 20_000 }).toBeGreaterThan(3);
  await ravi.context.close();
  await context.close();
});

test('copying and pasting keeps a party emoji', async ({ browser }) => {
  const { context, page } = await person(browser, pairWorld(), 'asha');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const box = boxOf(page);
  await box.click();
  await box.pressSequentially('so :blob-cheer: good');
  await expect(page.getByTestId('party-blob-cheer')).toBeVisible();
  await box.press('ControlOrMeta+a');
  await box.press('ControlOrMeta+x');
  await expect(box).toHaveValue('');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('so :blob-cheer: good');
  await box.press('ControlOrMeta+v');
  await expect(page.getByTestId('party-blob-cheer')).toBeVisible();
  // One step back over the emoji takes it away as one letter.
  for (let step = 0; step < ' good'.length; step += 1) await box.press('ArrowLeft');
  await box.press('Backspace');
  await expect(page.getByTestId('party-blob-cheer')).toBeHidden();
  await expect(box).toHaveValue('so  good');
  await context.close();
});

test('the picker on a computer: mouse, search, keys, skin tone, and it closes', async ({ browser }) => {
  const { context, page } = await person(browser, pairWorld(), 'asha');
  const box = boxOf(page);
  await smiley(page).click();
  const search = page.getByRole('combobox', { name: 'Search emoji' });
  await expect(search).toBeFocused();
  const cells = picker(page).getByRole('gridcell');
  await expect(cells.first()).toHaveAccessibleName('party parrot');
  // While it fades in its words are faint.
  await expect(picker(page).locator('..')).toHaveCSS('opacity', '1');
  expect(await seriousProblems(page)).toEqual([]);

  await picker(page).getByRole('gridcell', { name: 'cheering blob' }).click();
  await expect(box).toBeFocused();
  await expect(picker(page)).toBeVisible();

  await picker(page).getByRole('button', { name: 'Skin tone: yellow' }).click();
  await picker(page).getByRole('radio', { name: 'Skin tone: medium', exact: true }).click();
  await search.fill('thumbs up');
  await expect(cells.first()).toHaveAccessibleName('thumbs up');
  await search.press('Enter');
  await expect(box).toHaveValue(/👍🏽$/u);

  // With Tab the keys go into the emoji themselves.
  await search.fill('octopus');
  await expect(cells).toHaveCount(1);
  await search.press('Tab');
  await page.keyboard.press('Tab');
  await expect(picker(page).getByRole('grid')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(box).toHaveValue(/🐙$/u);

  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
  await box.press('Enter');
  const sent = page.getByTestId('big-emoji').last();
  await expect(sent.getByTestId('party-blob-cheer')).toBeVisible();

  await smiley(page).click();
  await expect(picker(page).getByText('LAST USED')).toBeVisible();
  await page.mouse.click(400, 300);
  await expect(picker(page)).toBeHidden();
  await context.close();
});

test('the picker on a phone stands where the keyboard was and stays for several', async ({ browser }) => {
  const { context, page } = await person(browser, pairWorld(), 'asha', { viewport: phone });
  await smiley(page).tap();
  await expect(picker(page)).toBeVisible();
  await expect(boxOf(page)).not.toBeFocused();
  for (const name of ['cheering blob', 'green parrot'])
    await picker(page).getByRole('gridcell', { name, exact: true }).first().tap();
  const [under, over] = [await picker(page).boundingBox(), await boxOf(page).boundingBox()];
  if (under === null || over === null) throw new Error('Both can be measured');
  expect(under.y).toBeGreaterThanOrEqual(over.y + over.height);
  expect(under.x + under.width).toBeLessThanOrEqual(phone.width);
  await expect(picker(page).locator('..')).toHaveCSS('opacity', '1');
  expect(await seriousProblems(page)).toEqual([]);
  await page.getByRole('button', { name: 'Send message' }).tap();
  await expect(picker(page)).toBeHidden();
  await expect(
    page
      .getByTestId('big-emoji')
      .last()
      .getByTestId(/^party-/),
  ).toHaveCount(2);
  await context.close();
});

test('reacting with any emoji: from the keys to the + and back, and the friend joins it from who reacted', async ({
  browser,
}) => {
  const world = pairWorld();
  const won = world.say('ravi', 'we won the quiz', { minutesAgo: 2 });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  const menu = page.getByRole('dialog', { name: 'Message options' });
  await page.getByRole('button', { name: /^Options for Ravi/ }).focus();
  await page.keyboard.press('e');
  await menu.getByRole('button', { name: 'More emoji' }).focus();
  await page.keyboard.press('Enter');
  await expect(picker(page)).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveCount(0);
  // The whole picker is in the window, under the message it is for.
  const held = page.getByTestId('held-message');
  await expect(picker(page).locator('..')).toHaveCSS('opacity', '1');
  await page.waitForTimeout(400);
  const [over, under] = [await held.boundingBox(), await picker(page).boundingBox()];
  if (over === null || under === null) throw new Error('Both can be measured');
  expect(under.y).toBeGreaterThanOrEqual(over.y + over.height - 2);
  expect(under.y + under.height).toBeLessThanOrEqual(desktop.height);
  expect(await seriousProblems(page)).toEqual([]);

  const search = picker(page).getByRole('combobox', { name: 'Search emoji' });
  await expect(search).toBeFocused();
  await search.fill('party parrot');
  await expect(picker(page).getByRole('gridcell').first()).toHaveAccessibleName('party parrot');
  await search.press('Enter');
  await expect(menu).toBeHidden();
  await expect.poll(() => world.reactionsOn(won)).toEqual(['asha::party-parrot:']);
  const chip = page.getByRole('button', { name: 'party parrot, 1 person, including you' });
  await expect(chip.getByTestId('party-party-parrot')).toBeVisible();

  const ravi = await person(browser, world, 'ravi', { viewport: phone });
  await ravi.page.getByRole('button', { name: 'party parrot, 1 person' }).tap();
  await ravi.page.getByRole('button', { name: 'Add your party parrot' }).tap();
  await expect.poll(() => world.reactionsOn(won)).toEqual(['asha::party-parrot:', 'ravi::party-parrot:']);
  await ravi.page.keyboard.press('Escape');
  await expect(ravi.page.getByRole('button', { name: 'party parrot, 2 people, including you' })).toBeVisible();

  await chip
    .or(page.getByRole('button', { name: /^party parrot, 2 people/ }))
    .first()
    .click();
  await expect.poll(() => world.reactionsOn(won)).toEqual(['ravi::party-parrot:']);
  await ravi.context.close();
  await asha.context.close();
});

for (const viewport of [phone, { width: 320, height: 568 }])
  test(`on a phone of ${String(viewport.width)} px the + and all emoji are within reach`, async ({ browser }) => {
    const world = pairWorld();
    const won = world.say('ravi', 'we won the quiz', { minutesAgo: 2 });
    const { context, page } = await person(browser, world, 'asha', { viewport });
    await page
      .getByTestId(`message-hover-${String(won)}`)
      .getByRole('button')
      .focus();
    await page.keyboard.press('e');
    const more = page.getByRole('button', { name: 'More emoji' });
    await expect(more).toBeInViewport({ ratio: 1 });
    await standsStill(more);
    const target = await more.boundingBox();
    expect(Math.min(target?.width ?? 0, target?.height ?? 0)).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(picker(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('held-message')).toBeInViewport();
    await expect(picker(page).locator('xpath=ancestor::*[@data-testid="hold-emoji"]')).toHaveCSS('opacity', '1');
    expect(await seriousProblems(page)).toEqual([]);
    await picker(page).getByRole('gridcell', { name: 'cheering blob' }).first().click();
    await expect.poll(() => world.reactionsOn(won)).toEqual(['asha::blob-cheer:']);
    await context.close();
  });

test('with moving emoji off they stand still, and nothing of them is fetched', async ({ browser }) => {
  const world = pairWorld();
  world.say('ravi', '🎉 :party-parrot:', { minutesAgo: 1 });
  const { context, page } = await person(browser, world, 'asha', { kept: { movingEmoji: false } });
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.reload();
  const big = page.getByTestId('big-emoji').last();
  await expect(big.getByTestId('party-party-parrot')).toBeVisible();
  await expect(big.getByTestId('moving-emoji')).toHaveCount(0);
  expect(asked.filter((url) => /google-1|lottie|\.gif/u.test(url))).toEqual([]);
  await context.close();
});
