import { expect, type Locator, type Page } from '@playwright/test';
import { fadesDone } from './axe';
import { id } from './encounter-fixture';

/** What a person presses on an open thread (D-509), for the tests that use one. The fixtures' thread is "CI series". */
export const threadName = 'CI series';

/** The thread card: a sheet on a phone. */
export async function openThreadCard(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Open the thread card' }).click();
  const card = page.getByRole('dialog', { name: threadName });
  await expect(card).toBeVisible();
  // The card slides in: contrast and places are judged once it has settled.
  await fadesDone(page);
  return card;
}

/** The same card, lying beside the thread on a desktop. */
export const threadPanel = (page: Page): Locator => page.getByRole('complementary', { name: 'In this thread' });

export const partRow = (card: Locator, part: number): Locator => card.getByTestId(`part-row-${id(300 + part)}`);

/** What opens a part's own sheet, from its row. */
export const partOpener = (card: Locator, part: number): Locator =>
  partRow(card, part).getByRole('button', { name: new RegExp(`^Part ${String(part)} · `) });

/** The sheet of one part. */
export const partSheet = (page: Page, part: number): Locator =>
  page.getByRole('dialog', { name: `CI part ${String(part)}`, exact: true });

/** Reads or watches a part from its row: first its sheet, then the button on it. */
export async function openPart(page: Page, card: Locator, part: number): Promise<void> {
  await partOpener(card, part).click();
  const sheet = partSheet(page, part);
  await sheet.getByText(new RegExp(`^(Read|Watch) Part ${String(part)}$`)).click();
  await expect(sheet).toHaveCount(0);
}

/** The round button in the header: "Read Part 2" or "Watch Part 2". */
export const nextPart = (page: Page): Locator => page.getByTestId('next-part');

/**
 * This device has seen the words under the round button, which stand there the very first time and then fade (D-509). Without
 * it a test could look at the screen in the middle of that fade.
 */
export const knowsTheButton = (page: Page, accountId: string): Promise<unknown> =>
  page.addInitScript((key) => window.localStorage.setItem(key, '1'), `ks.scope.${accountId}:1.talk.threadButtonSeen`);

/** Whether the Reel in the thread's player plays right now. */
export const isPlaying = (page: Page): Promise<boolean> =>
  page.locator('video').evaluate((node) => !(node as HTMLVideoElement).paused);

/** Waits until the Reel of the thread's player plays, which it does by itself once Watch was pressed. */
export async function playing(page: Page): Promise<void> {
  await expect(page.locator('video')).toHaveCount(1);
  await expect.poll(() => isPlaying(page), { timeout: 15_000 }).toBe(true);
}
