import { expect, test, type Page } from '@playwright/test';
import { heldReelId, madeReelId, reelScrolls, reelsFixture, type ReelsCall } from './rooms-reels-fixture';

/**
 * "Make it a Reel" (Rooms v6 5.7) in the production export over labelled HTTP fixtures: a member asks for a Reel under a shared Scroll and
 * watches it go from the queue to being made to the Reel itself; a second ask beyond the person's limit is turned away in words and the
 * button stays; a Reel the library already holds is posted at once.
 */
const phone = { width: 390, height: 844 };
const readAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
const asksTo = (calls: readonly ReelsCall[]) => calls.filter((call) => call.path === '/v1/rooms/discussions/reel');

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a member asks for a Reel and sees it in the queue, being made, and then the Reel', async ({ page }) => {
  const fixture = await reelsFixture(page, phone, { personCap: 2 });
  await page.goto(fixture.address);
  const card = page.getByTestId('message-1');
  await expect(card.getByText(reelScrolls.blackHole.title)).toBeVisible();

  await card.getByRole('button', { name: 'Make it a Reel' }).click();
  // The room's one queue: the ask is in it with one Reel ahead, and the button gives way to how it stands.
  await expect(card.getByText('In the queue, 1 ahead of yours')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Make it a Reel' })).toHaveCount(0);
  expect(asksTo(fixture.calls)).toHaveLength(1);
  expect(asksTo(fixture.calls)[0]?.body).toMatchObject({ messageId: reelScrolls.blackHole.messageId });

  // The engine takes it; the room reads again when the page comes back into view (a hint does the same).
  fixture.advance();
  await readAgain(page);
  await expect(card.getByText('Being made, about 15 to 25 minutes')).toBeVisible();

  // It is made: the Reel lands in the channel as a card, and the Scroll's card offers it too.
  fixture.advance();
  await readAgain(page);
  const reel = page.getByTestId('reel-card');
  await expect(reel).toBeVisible();
  await expect(reel).toContainText('A Reel of the black hole');
  await expect(reel).toContainText('Ravi asked for the Reel');
  await reel.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(new RegExp(`/reel/${madeReelId}$`, 'u'));
});

test('an ask beyond the person’s limit is turned away in words and can be made again later', async ({ page }) => {
  const fixture = await reelsFixture(page, phone, { personCap: 1 });
  await page.goto(fixture.address);
  await page.getByTestId('message-1').getByRole('button', { name: 'Make it a Reel' }).click();
  await expect(page.getByTestId('message-1').getByText('In the queue, 1 ahead of yours')).toBeVisible();

  const second = page.getByTestId('message-2');
  await second.getByRole('button', { name: 'Make it a Reel' }).click();
  await expect(second.getByText('You’ve asked for all your Reels today')).toBeVisible();
  await expect(second.getByRole('button', { name: 'Make it a Reel' })).toBeVisible();
  // Nothing was queued for it and no Reel was posted.
  await expect(second.getByText(/In the queue/u)).toHaveCount(0);
  await expect(page.getByTestId('reel-card')).toHaveCount(0);
});

test('a Reel the library already holds is posted at once, with no queue', async ({ page }) => {
  const fixture = await reelsFixture(page, phone, { personCap: 2 });
  await page.goto(fixture.address);
  const third = page.getByTestId('message-3');
  await third.getByRole('button', { name: 'Make it a Reel' }).click();
  const reel = page.getByTestId('reel-card');
  await expect(reel).toContainText('A Reel of the tides');
  await expect(reel).toContainText('Ravi asked for the Reel');
  await expect(page.getByText(/In the queue/u)).toHaveCount(0);
  await reel.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(new RegExp(`/reel/${heldReelId}$`, 'u'));
});
