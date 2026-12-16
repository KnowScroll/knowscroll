import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { sheetSettled } from './sheet-settled';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * Talk's + (D-506): everything that begins in Talk behind one button. A chat with a friend is made by its first message,
 * and a thread only by the last button of its sheet.
 */
const tides = { kind: 'scroll', title: 'CI why the Moon and Sun make tides', assetId: id(320) } as const;
const turning = { kind: 'reel', title: 'CI the day the tide turns', assetId: id(321) } as const;

const plus = (page: Page) => page.getByRole('button', { name: 'Start something' });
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
  test(`at ${String(viewport.width)} px a chat with a friend begins with its first message`, async ({ page }) => {
    await page.addInitScript(
      (value) => window.localStorage.setItem('ks.device.preferences', value),
      JSON.stringify({ appearance }),
    );
    const world = pairWorld();
    await openPair(page, world, 'asha', viewport, '/conversations');
    await expect(page.getByRole('heading', { name: 'No chats yet' })).toBeVisible();
    await plus(page).click();
    const start = sheet(page, 'Start something');
    await expect(start.getByRole('button', { name: /^Start a thread/ })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await start.getByRole('button', { name: /^Message a friend/ }).click();
    const friends = sheet(page, 'Message a friend');
    await expect(friends.getByRole('button', { name: 'Ravi fixture, @ci.ravi' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    await friends.getByRole('button', { name: 'Ravi fixture, @ci.ravi' }).click();

    await expect(page).toHaveURL(/\/conversations\/new\?to=/);
    await expect(page.getByText('Say hello to Ravi fixture. The chat starts with your first message.')).toBeVisible();
    expect(world.asked.chats).toBe(0);
    await page.getByLabel('Message Ravi fixture').fill('what did you read today?');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page).toHaveURL(new RegExp(`/conversations/${id(20)}`));
    await expect(page.getByTestId('conversation-messages').getByText('what did you read today?')).toBeVisible();
    await expect.poll(() => world.messages.length).toBe(1);
    expect(world.asked.chats).toBe(1);
    // The next one can be written at once.
    await expect(page.getByLabel('Message Ravi fixture')).toBeFocused();

    // Back leads to Talk, where the chat is now, and never to the page it began on.
    await page.goBack();
    await expect(page).toHaveURL(/\/conversations$/);
    await expect(page.getByTestId(`talk-row-${id(20)}`)).toBeVisible();
  });

test('a thread is started from the +: what it is about, who with, and only then is it made', async ({ page }) => {
  const world = pairWorld();
  world.say('ravi', 'hello');
  world.keeps('asha', [tides, turning]);
  await openPair(page, world, 'asha', { width: 1440, height: 900 }, '/conversations');
  await plus(page).focus();
  await page.keyboard.press('Enter');
  await sheet(page, 'Start something')
    .getByRole('button', { name: /^Start a thread/ })
    .click();
  const thread = sheet(page, 'Start a thread');
  await thread.getByRole('button', { name: `${tides.title}, Scroll` }).click();
  await thread.getByRole('checkbox', { name: 'Ravi fixture, @ci.ravi' }).click();
  expect(await seriousViolations(page)).toEqual([]);
  await thread.getByRole('button', { name: 'Next' }).click();
  await expect(thread.getByText('You and Ravi fixture. You can invite more people later.')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(world.asked.threads).toHaveLength(0);
  await thread.getByRole('button', { name: 'Start thread' }).click();
  await expect(thread.getByRole('button', { name: 'Open thread' })).toBeVisible();
  expect(world.asked.threads).toHaveLength(1);
  expect(world.asked.threads[0]).toMatchObject({ root: { assetId: tides.assetId } });
  await page.keyboard.press('Escape');
  await expect(thread).toHaveCount(0);
  await expect(plus(page)).toBeFocused();
});
