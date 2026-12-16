import { expect, type Locator, type Page } from '@playwright/test';
import { id } from './encounter-fixture';

/** What a person presses on an open thread (D-509), for the tests that use one. The fixtures' thread is "CI series". */
export const threadName = 'CI series';

/** The thread card: a sheet on a phone. */
export async function openThreadCard(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Open the thread card' }).click();
  const card = page.getByRole('dialog', { name: threadName });
  await expect(card).toBeVisible();
  // The card slides in: contrast and places are judged once it has settled.
  await page.waitForTimeout(700);
  return card;
}

/** The same card, lying beside the thread on a desktop. */
export const threadPanel = (page: Page): Locator => page.getByRole('complementary', { name: 'In this thread' });

export const partRow = (card: Locator, part: number): Locator => card.getByTestId(`part-row-${id(300 + part)}`);

/** What opens a part from its row: a link for a Scroll, a button for a Reel. */
export const partOpener = (card: Locator, part: number): Locator =>
  partRow(card, part).locator('a, [role="link"], [role="button"], button').first();

/** The round button in the header: "Read Part 2" or "Watch Part 2". */
export const nextPart = (page: Page): Locator => page.getByTestId('next-part');

/**
 * This device has seen the words under the round button, which stand there the very first time and then fade (D-509). Without
 * it a test could look at the screen in the middle of that fade.
 */
export const knowsTheButton = (page: Page, accountId: string): Promise<unknown> =>
  page.addInitScript((key) => window.localStorage.setItem(key, '1'), `ks.scope.${accountId}:1.talk.threadButtonSeen`);

/** Waits until the Reel of the thread's player is playing, and presses Play if the browser held it back. */
export async function playing(page: Page): Promise<void> {
  await expect(page.locator('video')).toHaveCount(1);
  const going = () => page.locator('video').evaluate((node) => !(node as HTMLVideoElement).paused);
  if (!(await going())) await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(going).toBe(true);
}
