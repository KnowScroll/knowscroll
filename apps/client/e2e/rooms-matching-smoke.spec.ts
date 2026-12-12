import { expect, test } from '@playwright/test';
import { isInboxPath } from './empty-inbox';
import { matchedRoomId, matchingFixture } from './rooms-matching-fixture';

/**
 * Matching (Rooms v6, PR 7) in the production export over labelled HTTP fixtures: a person says yes to matching from Talk, the card
 * for the room KnowScroll matched them into shows with the room's own words and nothing of why, Join opens the room at # general with
 * its first line, and Not now puts the card away.
 */
const phone = { width: 390, height: 844 };

/**
 * Every address a Talk visit may ask for here: the inbox reads every signed-in screen makes, the recording setting, and the four
 * matching routes. None of them reads anything of the person's universe.
 */
const MATCHING_PATHS = new Set([
  '/v1/privacy/recording/read',
  '/v1/matchmaker/opt-in/read',
  '/v1/matchmaker/opt-in',
  '/v1/matchmaker/invites/read',
  '/v1/matchmaker/invites/answer',
]);
const expectedRead = (path: string): boolean => isInboxPath(path) || MATCHING_PATHS.has(path);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a person turns on matching from Talk, sees the card for their room, and Join opens it at # general', async ({
  page,
}) => {
  const { calls } = await matchingFixture(page, phone, { enabled: false });
  await page.goto('/conversations');

  // Nothing is matched yet: Talk offers the sheet, and nothing is turned on until the button is pressed.
  await page.getByRole('button', { name: 'Meet people who read what you read' }).click();
  const sheet = page.getByTestId('matching-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('They never see your universe, what you read, or why you were matched.')).toBeVisible();
  await expect(sheet.getByText('At most 3 rooms at a time')).toBeVisible();
  await expect(sheet.getByText('You can turn it off in Settings. Your rooms stay.')).toBeVisible();
  expect(calls.filter((call) => call.path === '/v1/matchmaker/opt-in')).toHaveLength(0);
  await sheet.getByRole('button', { name: 'Turn on matching' }).click();
  await expect(sheet).toBeHidden();
  expect(calls.filter((call) => call.path === '/v1/matchmaker/opt-in').map((call) => call.body)).toEqual([
    { version: 'matchmaker.v1', enabled: true },
  ]);

  // The invitation is a card above the list, in the room's own words.
  const card = page.getByTestId('match-invite');
  await expect(card).toBeVisible();
  await expect(card.getByText('Matched by KnowScroll')).toBeVisible();
  await expect(card.getByText('New room')).toBeVisible();
  await expect(card.getByText('Matched · 5 readers · 2 said yes')).toBeVisible();
  await expect(card.getByText('Black Hole Hours', { exact: true })).toBeVisible();
  await expect(card.getByText('Lena and Omar are in. 2 more invited.')).toBeVisible();
  await expect(card.getByText('Living here')).toBeVisible();
  await expect(card.getByText('Vega')).toBeVisible();
  await expect(card.getByText('Rook')).toBeVisible();
  await expect(card.getByText('The invite lasts 3 days. Nobody sees why you were matched.')).toBeVisible();
  // It says nothing of why anyone was matched.
  await expect(card).not.toContainText(/black-holes|because|you read/iu);
  // And no read went beyond Talk's own and the three matching routes.
  expect(calls.map((call) => call.path).filter((path) => !expectedRead(path))).toEqual([]);

  // Join opens the room at # general, and the room says how many it was made for.
  await card.getByRole('button', { name: 'Join the room' }).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${matchedRoomId}$`, 'u'));
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  await expect(page.getByTestId('engine-first-line')).toHaveText('Room opened · made for 5 readers');
  const answers = calls.filter((call) => call.path === '/v1/matchmaker/invites/answer');
  expect(answers.map((call) => call.body['answer'])).toEqual(['yes']);
});

test('Not now puts the card away', async ({ page }) => {
  const { calls } = await matchingFixture(page, phone, { enabled: true });
  await page.goto('/conversations');
  const card = page.getByTestId('match-invite');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toBeHidden();
  const answers = calls.filter((call) => call.path === '/v1/matchmaker/invites/answer');
  expect(answers.map((call) => call.body['answer'])).toEqual(['no']);
  // The person stays in Talk, and nothing offers matching again: it is on.
  await expect(page).toHaveURL(/\/conversations$/u);
  await expect(page.getByRole('button', { name: 'Meet people who read what you read' })).toHaveCount(0);
});
