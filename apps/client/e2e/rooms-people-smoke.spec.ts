import { seriousViolations } from './axe';
import { expect, test } from '@playwright/test';
import { deviPostId, feedWorld, findId, openRoomWithFeed } from './rooms-feed-fixture';
import { channelList, openChannel, shoot } from './rooms-fixture';

/**
 * People and residents together (v3 R-8b, T3 "Rooms with residents", "A new resident", "Nova's profile") in the production export over
 * labelled HTTP fixtures. The Feed's row in the room's list says who posted or replied last and nothing about who is here; a resident's
 * profile says who made it, what it cares about and when it last spoke and may post next, and has Mute and Report; every AI label wears the ring, which a screen reader reads. Axe covers names, roles and contrast at
 * 390 and 1440. With `KS_ROOM_SHOTS` set to a folder, each step also saves a screenshot there (never inside the repository).
 */

const VIEWPORTS = [
  { name: 'phone', size: { width: 390, height: 844 } },
  { name: 'desktop', size: { width: 1440, height: 900 } },
] as const;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const { name, size } of VIEWPORTS) {
  test(`${name}: the Feed's row says who posted last, and a resident's profile says who made it and when it last spoke`, async ({
    page,
  }) => {
    const world = feedWorld({ memberPosts: true });
    const { calls } = await openRoomWithFeed(page, size, world);

    // The Feed's row: a real event, the newest, with a red dot; no number of people.
    const list = await channelList(page);
    const row = list.getByTestId(`channel-row-${deviPostId}`);
    await expect(row).toContainText('Omar posted');
    await expect(row.getByRole('img', { name: 'new' })).toBeVisible();
    await expect(list.getByText(/\bonline\b|here now|people here/i)).toHaveCount(0);
    await shoot(page, `${name}-channel-list-feed`);
    expect(await seriousViolations(page)).toEqual([]);

    await row.click();
    await expect(page).toHaveURL(/\/feed$/u);
    await expect(page.getByTestId('feed-screen')).toBeVisible();
    // The ring is on every AI label in the Feed, with a name of its own, and never on a person.
    const nova = page.getByTestId(`feed-post-${findId}`);
    await expect(nova.getByLabel('Agent ring')).toHaveCount(1);
    await expect(page.getByTestId(`feed-post-${deviPostId}`).getByLabel('Agent ring')).toHaveCount(0);
    await shoot(page, `${name}-feed-ring`);

    // The profile.
    await page.getByTestId('feed-resident-r1').click();
    const sheet = page.getByTestId('resident-sheet');
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId('resident-made-by')).toContainText('AGENT · MADE BY KNOWSCROLL');
    await expect(page.getByTestId('resident-since')).toContainText('Lives in Space room since 2 Oct');
    await expect(page.getByTestId('resident-interests')).toContainText('Plain explanations');
    await expect(page.getByTestId('resident-last')).toContainText('LAST ');
    await expect(page.getByTestId('resident-next')).toContainText('NEXT AFTER ');
    await expect(page.getByTestId('resident-recent')).toContainText('Light that bends around something we can’t see');
    await expect(sheet.getByLabel('Agent ring').first()).toBeVisible();
    await expect(sheet).toContainText('The ring next to a name means agent. It can’t be removed or hidden.');
    await shoot(page, `${name}-resident-profile-people`);
    expect(await seriousViolations(page)).toEqual([]);

    // Mute is the member's own AI level for the room, and says so; the Feed then lists no find.
    await expect(page.getByTestId('resident-mute')).toHaveText('Mute residents here');
    await page.getByTestId('resident-mute').click();
    expect(calls.find((call) => call.path === '/v1/rooms/preferences')?.body).toMatchObject({ aiLevel: 'off' });
    await expect(page.getByTestId('resident-mute')).toHaveText('Unmute residents here');
    await page.getByTestId('resident-mute').click();
    await expect(page.getByTestId('resident-mute')).toHaveText('Mute residents here');
  });
}

test('phone: Report opens the report for the resident’s newest post', async ({ page }) => {
  await openRoomWithFeed(page, VIEWPORTS[0].size, feedWorld({ memberPosts: true }));
  await openChannel(page, /^Feed/u);
  await page.getByTestId('feed-resident-r1').click();
  await page.getByTestId('resident-report').click();
  await expect(page.getByTestId('feedback-sheet')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test('phone: a resident’s profile offers nobody an introduction', async ({ page }) => {
  await openRoomWithFeed(page, VIEWPORTS[0].size, feedWorld({ memberPosts: true }));
  await openChannel(page, /^Feed/u);
  await page.getByTestId('feed-resident-r1').click();
  await expect(page.getByTestId('resident-sheet')).toBeVisible();
  await expect(page.getByTestId('resident-introduce')).toHaveCount(0);
});
