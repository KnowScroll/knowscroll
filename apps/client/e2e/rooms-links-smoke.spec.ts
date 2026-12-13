import { expect, test, type Page } from '@playwright/test';
import { channelList } from './rooms-fixture';
import { privateRoomFixture, privateRoomId, privateRoomLinkToken, type PrivateRoomCall } from './rooms-private-fixture';

/**
 * Room links (Rooms v6, PR 5b) in the production export over labelled HTTP fixtures: the maker copies a link from the menu; a friend
 * opens it, sees who invited them and the room, joins and lands in # general; a link that has ended says so; and the maker deletes
 * the room, which then leaves Talk.
 */
const phone = { width: 390, height: 844 };
const callsTo = (calls: readonly PrivateRoomCall[], path: string) => calls.filter((call) => call.path === path);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/** The room menu: from the list's band (the list is a sheet on a phone). */
async function openRoomMenu(page: Page) {
  const list = await channelList(page);
  await list.getByRole('button', { name: 'Room menu' }).click();
  await expect(page.getByTestId('room-menu')).toBeVisible();
}

test('the maker copies a link, a friend opens it, sees the room, joins and lands in # general', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const maker = await privateRoomFixture(page, phone, { viewer: 'maker', exists: true });
  await page.goto(maker.address);
  await openRoomMenu(page);
  await expect(page.getByTestId('menu-invite')).toContainText('Pick friends or copy the link');
  await page.getByTestId('menu-invite').click();
  await page.getByRole('button', { name: 'Copy a link' }).click();
  await expect(page.getByText(/Link copied\./u)).toBeVisible();
  // The room made the link for the maker, and the secret is on the clipboard after the # only.
  expect(callsTo(maker.calls, '/v1/rooms/private/links/create')).toHaveLength(1);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.endsWith(`/rooms/join#invite=${privateRoomLinkToken}`)).toBe(true);
  expect(copied.split('#')[0]).not.toContain(privateRoomLinkToken);
  // The page now says when the maker's link ends, and the maker may stop every link of the room.
  await expect(page.getByText(/Your link works until/u)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop all links (1)' })).toBeVisible();

  // A friend opens the link in their own window.
  const friendPage = await context.newPage();
  await friendPage.emulateMedia({ reducedMotion: 'reduce' });
  const friend = await privateRoomFixture(friendPage, phone, { viewer: 'member', exists: false });
  await friendPage.goto(copied);
  await expect(friendPage.getByText('Mira invited you')).toBeVisible();
  await expect(friendPage.getByText('Private room', { exact: true })).toBeVisible();
  await expect(friendPage.getByText('Sunday gang', { exact: true })).toBeVisible();
  await expect(friendPage.getByText('Mira, Asha and Omar are inside.')).toBeVisible();
  await expect(
    friendPage.getByText('Only invited people can join. There are no AI residents in private rooms.'),
  ).toBeVisible();
  await expect(
    friendPage.getByText('If you are not friends with Mira yet, joining also sends Mira a friend request.'),
  ).toBeVisible();
  // The secret left the address at once, and opening the link joined nobody.
  await expect(friendPage).toHaveURL(/\/rooms\/join$/u);
  expect(callsTo(friend.calls, '/v1/rooms/links/join')).toHaveLength(0);
  expect(callsTo(friend.calls, '/v1/rooms/links/resolve')[0]?.body['token']).toBe(privateRoomLinkToken);

  await friendPage.getByRole('button', { name: 'Join' }).click();
  await expect(friendPage).toHaveURL(new RegExp(`/rooms/${privateRoomId}$`, 'u'));
  await expect(friendPage.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  expect(callsTo(friend.calls, '/v1/rooms/links/join')[0]?.body['token']).toBe(privateRoomLinkToken);
});

test('a link that has ended says so, and a link that cannot be used says nothing of why', async ({ page, context }) => {
  const expired = await privateRoomFixture(page, phone, {
    viewer: 'member',
    exists: false,
    link: { join: 'link_expired' },
  });
  await page.goto(`/rooms/join#invite=${privateRoomLinkToken}`);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('This link has expired')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join' })).toHaveCount(0);
  expect(callsTo(expired.calls, '/v1/rooms/links/join')).toHaveLength(1);

  const otherPage = await context.newPage();
  await privateRoomFixture(otherPage, phone, { viewer: 'member', exists: false, link: { resolve: 'unavailable' } });
  await otherPage.goto(`/rooms/join#invite=${privateRoomLinkToken}`);
  await expect(otherPage.getByText('This link doesn’t work')).toBeVisible();
  await expect(otherPage.getByRole('button', { name: 'Join' })).toHaveCount(0);
});

test('the maker deletes the room, and it leaves Talk', async ({ page }) => {
  const maker = await privateRoomFixture(page, phone, { viewer: 'maker', exists: true });
  await page.goto('/conversations');
  await expect(page.getByText('Sunday gang').first()).toBeVisible();
  await page.getByText('Sunday gang').first().click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${privateRoomId}$`, 'u'));
  await openRoomMenu(page);
  await expect(page.getByTestId('menu-delete')).toContainText('Only you, as its maker');
  await page.getByTestId('menu-delete').click();
  await expect(page.getByText('Delete Sunday gang? Its messages go for everyone. This can’t be undone.')).toBeVisible();
  expect(callsTo(maker.calls, '/v1/rooms/private/delete')).toHaveLength(0);
  await page.getByTestId('delete-room-confirm').click();
  await expect(page).toHaveURL(/\/conversations$/u);
  expect(callsTo(maker.calls, '/v1/rooms/private/delete')).toHaveLength(1);
  await expect(page.getByText('Sunday gang')).toHaveCount(0);
});
