import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { channelList, generalId, room, roomFixture, type RoomCall } from './rooms-fixture';

/**
 * One list for the room (Rooms v6, v5 layout) in the production export over labelled HTTP fixtures: a member lands in # general, the
 * title opens the list of channels and threads in v5's order with a red dot where something is new, a thread opens over the channel and
 * its dot goes, and at desktop width the people are in a panel beside the channel with who is not here now. Axe covers names, roles and
 * contrast at 390 and 1440.
 */
async function seriousViolations(page: Page, within?: string) {
  const builder = new AxeBuilder({ page });
  if (within !== undefined) builder.include(within);
  const results = await builder
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes.slice(0, 4).map((node) => `${node.target.join(' ')}  ${node.html.slice(0, 100)}`),
    }));
}

const callsTo = (calls: readonly RoomCall[], path: string) => calls.filter((call) => call.path === path);
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const feedPostId = id(530);
const topicId = (n: number) => id(500 + n);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

const options = {
  others: 1,
  lastMessageMinutesAgo: 2,
  noticeSeen: true,
  topics: true,
  feed: () => ({ discussionId: feedPostId, isNew: true, lastReplyBy: { name: 'Nova', ai: true } }),
  newDiscussions: [feedPostId, topicId(3)],
} as const;

test('a member lands in # general, opens the list in v5’s order with a red dot, and opens a thread', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, options);
  await page.goto(address);

  // The room opens in # general: its name is in the title and its messages are there; there are no tabs.
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);

  // The title opens the list: Channels (general, Feed, a pinned topic) and then Threads, as links.
  const list = await channelList(page);
  await expect(list.getByRole('heading', { name: 'Channels' })).toBeVisible();
  await expect(list.getByRole('heading', { name: 'Threads' })).toBeVisible();
  const names = await list.getByRole('link').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''));
  const order = [
    /^general/u,
    /^Feed/u,
    /^Dark matter or modified gravity\?/u,
    /^Could we ever detect/u,
    /^Is Pluto a planet again\?/u,
  ];
  order.forEach((pattern, index) => expect(names.filter((name) => !name.startsWith('All '))[index]).toMatch(pattern));
  // A red dot is a word for a screen reader, and only the rows with something new have one.
  await expect(list.getByTestId(`channel-row-${feedPostId}`).getByRole('img', { name: 'new' })).toBeVisible();
  await expect(list.getByTestId(`channel-row-${topicId(3)}`).getByRole('img', { name: 'new' })).toBeVisible();
  await expect(list.getByRole('img', { name: 'new' })).toHaveCount(2);
  await expect(list.getByTestId(`channel-row-${generalId}`)).toHaveAttribute('aria-current', 'page');
  await expect(list.getByText(/Activities|Today/u)).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);

  // Escape puts the list away, and the title, which is named for what it opens, opens it again.
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toBeVisible();
  await page.getByRole('button', { name: 'Channels and threads in this room' }).click();
  await expect(list).toBeVisible();

  // A thread opens over the channel; showing it moves the person's mark, so its dot is gone the next time the list is read.
  await list.getByTestId(`channel-row-${topicId(3)}`).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${room.roomId}/t/${topicId(3)}$`, 'u'));
  await expect
    .poll(() =>
      callsTo(calls, '/v1/rooms/discussions/mark-read').some((call) => call.body['discussionId'] === topicId(3)),
    )
    .toBe(true);
});

test('a deep link to an old address opens that channel or thread in the new screen', async ({ page }) => {
  await roomFixture(page, phone, options);
  await page.goto(`/rooms/${room.roomId}/feed`);
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('Feed');
  await expect(page.getByTestId('feed-screen')).toBeVisible();
});

test('a room with nothing but a conversation shows only # general and who lives there', async ({ page }) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true });
  await page.goto(`/rooms/${room.roomId}`);
  const list = await channelList(page);
  // The fixture's one pinned topic is a channel; no thread, no Feed and no Activities row.
  await expect(list.getByRole('heading', { name: 'Threads' })).toHaveCount(0);
  await expect(list.getByRole('link', { name: /^Feed/u })).toHaveCount(0);
  await expect(list.getByTestId('channel-list-residents')).toContainText('Nova and Halley live here');
});

test('at 1440 px the people are in a panel beside the channel, with who is not here now', async ({ page }) => {
  await roomFixture(page, desktop, options);
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('room-workspace')).toBeVisible();
  await expect(page.getByTestId('your-rooms')).toContainText('Space room');
  const people = page.getByRole('complementary', { name: 'People' });
  await expect(people).toContainText('Here now · 2');
  await expect(people).toContainText('Ravi (you)');
  await expect(people).toContainText('Not here now · 1');
  await expect(people).toContainText('here last night');
  await expect(people).toContainText('Living here');
  await expect(people.getByRole('img', { name: 'resident, AI' })).toHaveCount(2);
  expect(await seriousViolations(page)).toEqual([]);
  // A thread opens in the centre and the panes stay.
  await page.getByTestId(`channel-row-${topicId(3)}`).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${room.roomId}/t/${topicId(3)}$`, 'u'));
  await expect(people).toContainText('Not here now · 1');
});
