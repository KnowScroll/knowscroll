import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { channelList } from './rooms-fixture';
import { privateRoomFixture, privateRoomId, type PrivateRoomCall } from './rooms-private-fixture';

/**
 * Private rooms (Rooms v6, PR 5a) in the production export over labelled HTTP fixtures: a person makes a room from Talk, ticks a friend,
 * lands in its # general and invites another friend from the room menu; the maker's menu has Members and Name and look, another
 * member's has Members but no Name and look.
 */
const phone = { width: 390, height: 844 };
const callsTo = (calls: readonly PrivateRoomCall[], path: string) => calls.filter((call) => call.path === path);
const ashaId = id(32);
const omarId = id(33);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** The room menu: from the list's band (the list is a sheet on a phone). */
async function openRoomMenu(page: Page) {
  const list = await channelList(page);
  await list.getByRole('button', { name: 'Room menu' }).click();
  await expect(page.getByTestId('room-menu')).toBeVisible();
}

test('a person makes a private room from Talk, invites a friend, lands in # general and invites another from the menu', async ({
  page,
}) => {
  const { calls } = await privateRoomFixture(page, phone, { viewer: 'maker', exists: false });
  await page.goto('/conversations');

  await page.getByRole('button', { name: 'Start something' }).click();
  await page.getByRole('button', { name: /^New private room/ }).click();
  const sheet = page.getByTestId('new-private-room-sheet');
  await expect(sheet).toBeVisible();
  await expect(
    sheet.getByText('Only people you invite can join. No AI residents. It is never shown anywhere else.'),
  ).toBeVisible();
  await sheet.getByLabel('Name').fill('Sunday gang');
  await sheet.getByRole('radio', { name: 'Blue world' }).click();
  await sheet.getByRole('checkbox', { name: 'Asha' }).click();
  await sheet.getByRole('button', { name: 'Make the room' }).click();

  // The sheet then offers the link and the way in: the person opens the room from it.
  await expect(sheet.getByText('Sunday gang is ready.')).toBeVisible();
  await expect(sheet.getByText('The link works for 7 days.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Open the room' }).click();

  // The command carries the trimmed name, the look and the friend; the person lands in the room's # general.
  await expect(page).toHaveURL(new RegExp(`/rooms/${privateRoomId}$`, 'u'));
  const made = callsTo(calls, '/v1/rooms/private/create');
  expect(made).toHaveLength(1);
  expect(made[0]?.body).toMatchObject({ name: 'Sunday gang', friendPersonIds: [ashaId] });
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  await expect(page.getByTestId('private-first-line')).toHaveText('Mira made this room · invite only');
  // No AI notice and no resident anywhere.
  await expect(page.getByTestId('ai-notice')).toHaveCount(0);

  // The maker's menu: Members and Name and look are there, and so is Invite friends; nothing AI.
  await openRoomMenu(page);
  await expect(page.getByTestId('menu-private-line')).toHaveText('Private · 3 members · you made it');
  await expect(page.getByTestId('menu-members')).toBeVisible();
  await expect(page.getByTestId('menu-name-look')).toBeVisible();
  await expect(page.getByTestId('menu-ai')).toHaveCount(0);

  // Invite another friend from the menu: the room's own invite command goes for them, and they read "Invited".
  await page.getByTestId('menu-invite').click();
  await page.getByRole('checkbox', { name: 'Omar' }).click();
  await page.getByRole('button', { name: 'Invite 1 friend' }).click();
  await expect(page.getByRole('checkbox', { name: 'Omar, Invited' })).toBeVisible();
  expect(callsTo(calls, '/v1/rooms/invite').map((call) => call.body['friendPersonId'])).toEqual([omarId]);
});

test('another member’s menu has Members and Invite friends but no Name and look', async ({ page }) => {
  await privateRoomFixture(page, phone, { viewer: 'member', exists: true });
  await page.goto(`/rooms/${privateRoomId}`);
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  await openRoomMenu(page);
  await expect(page.getByTestId('menu-private-line')).toHaveText('Private · 3 members · made by Mira');
  await expect(page.getByTestId('menu-members')).toBeVisible();
  await expect(page.getByTestId('menu-invite')).toBeVisible();
  await expect(page.getByTestId('menu-name-look')).toHaveCount(0);
  await page.getByTestId('menu-members').click();
  await expect(page.getByTestId('members-page')).toContainText('Mira');
  await expect(page.getByRole('button', { name: /^Remove/u })).toHaveCount(0);
});
