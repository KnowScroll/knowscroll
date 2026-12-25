import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { sheetSettled } from './sheet-settled';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * The + beside the message box of a direct chat (D-505): its menu, sharing something that was kept, and starting a
 * thread about what was shared. Nothing is sent or made until the last button says so.
 */
const tides = { kind: 'scroll', title: 'CI why the Moon and Sun make tides', assetId: id(320) } as const;
const turning = { kind: 'reel', title: 'CI the day the tide turns', assetId: id(321) } as const;

const plus = (page: Page) => page.getByRole('button', { name: 'Share or start' });
const menu = (page: Page) => page.getByRole('menu', { name: 'Share or start' });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

async function seriousViolations(page: Page) {
  await sheetSettled(page);
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id: rule, nodes }) => ({ rule, targets: nodes.map((node) => node.target.join(' ')) }));
}

for (const [appearance, viewport] of [
  ['light', { width: 390, height: 844 }],
  ['dark', { width: 320, height: 568 }],
] as const)
  test(`at ${String(viewport.width)} px a kept Scroll is shared with a note, and the friend reads it`, async ({
    page,
    context,
  }) => {
    await page.addInitScript(
      (value) => window.localStorage.setItem('ks.device.preferences', value),
      JSON.stringify({ appearance }),
    );
    const world = pairWorld();
    world.say('ravi', 'what did you read today?');
    world.keeps('asha', [tides, turning]);
    await openPair(page, world, 'asha', viewport);
    const address = page.url();
    await plus(page).click();
    await expect(menu(page)).toBeVisible();
    // The menu stands over the button it came from, and inside the window.
    const box = (await menu(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(await seriousViolations(page)).toEqual([]);
    await page.getByRole('menuitem', { name: 'Share a Reel or Scroll' }).click();
    const share = sheet(page, 'Share a Reel or Scroll');
    await share.getByRole('button', { name: `${tides.title}, Scroll` }).click();
    expect(world.messages).toHaveLength(1);
    await share.getByLabel('Add a note (optional)').fill('this one explains part 2');
    expect(await seriousViolations(page)).toEqual([]);
    await share.getByRole('button', { name: 'Share with Ravi fixture' }).click();
    await expect(share).toHaveCount(0);
    await expect(page.getByText('this one explains part 2')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Scroll' })).toBeVisible();
    expect(world.messages).toHaveLength(2);
    expect(page.url()).toBe(address);
    await expect(plus(page)).toBeFocused();

    const friend = await context.newPage();
    await openPair(friend, world, 'ravi', viewport);
    await expect(friend.getByText(tides.title)).toBeVisible();
    await expect(friend.getByRole('button', { name: 'Read together' })).toBeVisible();
  });

test('Back closes the menu and each sheet, one at a time, and stays in the chat', async ({ page }) => {
  const world = pairWorld();
  world.say('ravi', 'hello');
  await openPair(page, world, 'asha', { width: 390, height: 844 });
  const address = page.url();
  await plus(page).click();
  await expect(menu(page)).toBeVisible();
  await page.goBack();
  await expect(menu(page)).toHaveCount(0);
  await expect(plus(page)).toBeFocused();
  await plus(page).click();
  await page.getByRole('menuitem', { name: 'Start a thread' }).click();
  // Nothing is shared yet, so the way on is to share something; that sheet takes the place of this one.
  await sheet(page, 'Start a thread').getByRole('button', { name: 'Share a Reel or Scroll' }).click();
  await expect(sheet(page, 'Start a thread')).toHaveCount(0);
  await expect(sheet(page, 'Share a Reel or Scroll')).toBeVisible();
  await page.goBack();
  await expect(sheet(page, 'Share a Reel or Scroll')).toHaveCount(0);
  expect(page.url()).toBe(address);
  await expect(page.getByText('hello')).toBeVisible();
});

test('the menu works by keyboard, and a thread is about the one that was chosen', async ({ page }) => {
  const world = pairWorld();
  world.say('ravi', '', { shared: tides, minutesAgo: 9 });
  world.say('asha', '', { shared: turning, minutesAgo: 5 });
  await openPair(page, world, 'asha', { width: 1440, height: 900 });
  await plus(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Share a Reel or Scroll' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Start a thread' })).toBeFocused();
  await page.keyboard.press('Space');
  const start = sheet(page, 'Start a thread');
  await expect(start.getByText(turning.title)).toBeVisible();
  await start.getByRole('button', { name: 'Choose another' }).click();
  await start.getByRole('button', { name: `${tides.title}, Scroll` }).click();
  await expect(start.getByText(tides.title)).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(start).toHaveCount(0);
  await expect(plus(page)).toBeFocused();
});
