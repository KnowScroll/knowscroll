import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * The chat's header and the card behind the friend's name (D-505): the face over the chat, the messages passing under it,
 * the card from the face, the keyboard's way in and out, and the panel beside a wide desktop chat.
 */
const tides = { kind: 'scroll', title: 'CI why the Moon and Sun make tides', assetId: id(320) } as const;
const turning = { kind: 'reel', title: 'CI the day the tide turns', assetId: id(321) } as const;

function chat() {
  const world = pairWorld();
  for (let n = 1; n <= 14; n += 1)
    world.say(n % 3 === 0 ? 'asha' : 'ravi', `message ${String(n)} of the chat`, { minutesAgo: 200 - n });
  world.say('ravi', 'this one explains part 2', { minutesAgo: 20, shared: tides });
  world.say('asha', '', { minutesAgo: 10, shared: turning });
  world.inThread('CI Moon & tides', tides, 2);
  world.shareUniverses();
  return world;
}
const name = (page: Page) => page.getByRole('button', { name: 'Open Ravi fixture’s card' });
const card = (page: Page) => page.getByRole('dialog', { name: 'Ravi fixture' });

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id: rule, nodes }) => ({ rule, targets: nodes.map((node) => node.target.join(' ')) }));
}

for (const [appearance, viewport] of [
  ['light', { width: 390, height: 844 }],
  ['dark', { width: 320, height: 568 }],
] as const)
  test(`at ${String(viewport.width)} px the chat passes under the header, and the card opens from the face and closes with Back`, async ({
    page,
  }) => {
    await page.addInitScript(
      (value) => window.localStorage.setItem('ks.device.preferences', value),
      JSON.stringify({ appearance }),
    );
    await openPair(page, chat(), 'asha', viewport);
    await expect(page.getByRole('heading', { level: 1, name: 'Ravi fixture' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to Talk, 1 chat waiting' })).toBeVisible();

    // All the way up, the first message stands clear of the header; a little down, messages are under it.
    const first = page.getByText('message 1 of the chat', { exact: true });
    await first.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, -4000);
    const header = (await name(page).boundingBox())!;
    await expect.poll(async () => (await first.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1);

    const address = page.url();
    await name(page).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByText('@ci.ravi')).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Visit Ravi fixture’s universe' })).toBeVisible();
    await expect(card(page).getByText('Thread · you and Ravi fixture')).toBeVisible();
    // The face has landed, so nothing is half faded in when axe reads the colours.
    await expect(page.getByTestId('travelling-face')).toHaveCount(0);
    expect(await seriousViolations(page)).toEqual([]);
    // Nothing on the card is cut off at the side.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.goBack();
    await expect(card(page)).toHaveCount(0);
    expect(page.url()).toBe(address);
    await expect(name(page)).toBeFocused();
  });

test('the card works by keyboard: it opens, asks before leaving, and Escape goes back to the name', async ({
  page,
}) => {
  await openPair(page, chat(), 'asha', { width: 1100, height: 800 });
  await name(page).focus();
  await page.keyboard.press('Enter');
  // The veil behind the card never has the focus: it has no name to read out.
  await expect(card(page).getByRole('button', { name: 'Close' })).toBeFocused();
  await card(page).getByRole('button', { name: 'Leave conversation' }).focus();
  await page.keyboard.press('Enter');
  await expect(card(page).getByText(/^Leave this conversation\?/)).toBeVisible();
  // The question has the focus, so the answers come next.
  await page.keyboard.press('Tab');
  await expect(card(page).getByRole('button', { name: 'Leave conversation' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(name(page)).toBeFocused();
});

test('the sheet that follows the card gives the focus back to the name too', async ({ page }) => {
  await openPair(page, chat(), 'asha', { width: 390, height: 844 });
  await name(page).click();
  await card(page).getByRole('button', { name: 'Start thread' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start a thread' });
  await expect(sheet).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(name(page)).toBeFocused();
});

test('a shared Scroll opens from the card, and the card has gone', async ({ page }) => {
  await openPair(page, chat(), 'asha', { width: 390, height: 844 });
  await name(page).click();
  await card(page)
    .getByRole('link', { name: /^CI why the Moon and Sun make tides/ })
    .click();
  await expect(page).toHaveURL(`/scroll/${tides.assetId}`);
  await expect(card(page)).toHaveCount(0);
});

test('a wide desktop has the same things beside the chat', async ({ page }) => {
  await openPair(page, chat(), 'asha', { width: 1440, height: 900 });
  const panel = page.getByRole('complementary', { name: 'In this chat' });
  await expect(panel.getByRole('button', { name: 'Visit Ravi fixture’s universe' })).toBeVisible();
  await expect(panel.getByRole('link')).toHaveCount(3);
  await expect(panel.getByRole('button', { name: 'Start a thread' })).toBeVisible();
  await panel.getByRole('button', { name: 'Block Ravi fixture' }).click();
  await expect(panel.getByText(/^Blocking stops new messages/)).toBeVisible();
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('button', { name: 'Report Ravi fixture' })).toBeVisible();
});
