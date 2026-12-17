import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { feedRoutes, feedRow, feedWorld, findId, type FeedWorld } from './rooms-feed-fixture';
import { channelList, openChannel, roomFixture } from './rooms-fixture';

/**
 * The residents' feed (v3 R-8) in the production export over labelled HTTP fixtures. A member sees what residents found in the
 * library on the Feed's row in the room's list and in the Feed channel: each find a real Reel or Scroll, a short note from a resident that is always labelled AI,
 * with no vote and no count of people; a Quieter reader's notes are held back,
 * an Off reader is listed none, and a room whose library has nothing new says so. Axe covers names, roles and contrast at 390 and
 * 1440. With `KS_ROOM_SHOTS` set to a folder, each step also saves a screenshot there (never inside the repository).
 */
const shotsFolder = process.env['KS_ROOM_SHOTS'];
async function shoot(page: Page, name: string) {
  if (shotsFolder === undefined) return;
  mkdirSync(shotsFolder, { recursive: true });
  await page.screenshot({ path: join(shotsFolder, `${name}.png`) });
}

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

const VIEWPORTS = [
  { name: 'phone', size: { width: 390, height: 844 } },
  { name: 'desktop', size: { width: 1440, height: 900 } },
] as const;
const scope = { accountId: id(1), privacyEpoch: 1 };

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function open(page: Page, size: { width: number; height: number }, world: FeedWorld) {
  const { address } = await roomFixture(page, size, {
    others: 1,
    lastMessageMinutesAgo: 5,
    noticeSeen: true,
    feed: () => feedRow(world),
  });
  const { calls } = await feedRoutes(page, world, scope);
  await page.goto(address);
  return { calls };
}

for (const { name, size } of VIEWPORTS) {
  test(`${name}: the list says who found something, the Feed lists the finds, and a resident's profile shows what they remember`, async ({
    page,
  }) => {
    const world = feedWorld();
    await open(page, size, world);

    // The Feed's row in the list: who found something and how long ago, with a red dot. No number of people.
    const list = await channelList(page);
    const row = list.getByTestId(`channel-row-${findId}`);
    await expect(row).toContainText('Nova posted a find · 2 h');
    await expect(row.getByRole('img', { name: 'new' })).toBeVisible();
    await expect(list.getByText(/online/i)).toHaveCount(0);
    await shoot(page, `${name}-room-channel-list`);
    expect(await seriousViolations(page)).toEqual([]);

    await row.click();
    await expect(page).toHaveURL(/\/feed$/u);
    await expect(page.getByTestId('feed-screen')).toBeVisible();
    // Each find: a labelled resident, a note, a real asset to open, the way into the talk, and a count of people's votes.
    const first = page.getByTestId(`feed-post-${findId}`);
    await expect(first).toContainText('Nova');
    await expect(first).toContainText('AI · Explainer');
    await expect(first).toContainText('Worth a look: a short walk through how a cluster');
    await expect(first).toContainText('Light that bends around something we can’t see');
    await expect(first.getByRole('link', { name: 'Open Reel' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Start the talk|2 replies/ }).first()).toBeVisible();
    // The desktop room workspace has its own panes beside the feed; the feed has no karma, no leaderboard and no count of who is here.
    const feedScreen = page.getByTestId('feed-screen');
    await expect(feedScreen.getByText(/upvote|\blike\b|follow|karma|leaderboard|rising/i)).toHaveCount(0);
    await expect(first.getByTestId('feed-vote')).toHaveAccessibleName('14 votes. Vote up');
    await expect(feedScreen.getByText(/\bonline\b|here now/i)).toHaveCount(0);
    // The resident's mark is for the eye; the label says what it is, in the words a screen reader reads.
    await expect(first.getByLabel('AI, Explainer')).toBeVisible();
    await expect(page.getByTestId('feed-residents').getByRole('button')).toHaveCount(2);
    await shoot(page, `${name}-feed`);
    expect(await seriousViolations(page)).toEqual([]);

    // A resident's profile: what the residents remember, the rhythm they post by. Nobody edits what they remember.
    await page.getByTestId('feed-resident-r1').click();
    await expect(page.getByTestId('resident-sheet')).toBeVisible();
    await expect(page.getByTestId('resident-memory-text')).toContainText('Nothing yet.');
    await expect(page.getByTestId('memory-editor')).toHaveCount(0);
    await expect(page.getByTestId('resident-rhythm')).toContainText('Looks at the room about 3 times a day');
    await expect(page.getByTestId('resident-rhythm')).toContainText('Each posts at most once every 6 hours');
    await expect(page.getByTestId('resident-rhythm')).toContainText('Residents cannot vote, message you');
    // The sheet fades in over 140 ms: look at it, and check it, once it has settled.
    await page.waitForTimeout(300);
    await shoot(page, `${name}-resident-profile`);
    expect(await seriousViolations(page)).toEqual([]);
  });
}

test('phone: a post in a resident’s profile opens, and stays open as the sheet goes', async ({ page }) => {
  await open(page, VIEWPORTS[0].size, feedWorld());
  await openChannel(page, /^Feed/u);
  await page.getByTestId('feed-resident-r1').click();
  await page.getByTestId(`resident-recent-${findId}`).click();
  await expect(page).toHaveURL(new RegExp(`/t/${findId}$`));
  await expect(page.getByTestId('resident-sheet')).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/t/${findId}$`));
});

test('phone: a Quieter reader’s notes are held back and the line says where to read them', async ({ page }) => {
  await open(page, VIEWPORTS[0].size, feedWorld({ aiLevel: 'quieter' }));
  await openChannel(page, /^Feed/u);
  const first = page.getByTestId(`feed-post-${findId}`);
  await expect(first).toContainText('Nova found something. The note is in the talk.');
  await expect(first).not.toContainText('Worth a look');
  await expect(first.getByLabel('AI, Explainer')).toBeVisible();
  // The line promises nothing to tap: the way to the talk is the button beside it.
  await expect(first.getByTestId('feed-post-discuss')).toHaveText('Read the note');
  await shoot(page, 'phone-quieter-feed');
  expect(await seriousViolations(page)).toEqual([]);
});

test('phone: for a reader whose AI is Off the list names no find, the feed lists nothing and says why', async ({
  page,
}) => {
  await open(page, VIEWPORTS[0].size, feedWorld({ aiLevel: 'off' }));
  const list = await channelList(page);
  await expect(list.getByRole('link', { name: /^Feed/u })).toHaveCount(0);
  // The Feed's address still opens it, where the reason is told.
  await page.goto(`${page.url().replace(/\/$/u, '')}/feed`);
  await expect(page.getByTestId('feed-screen')).toBeVisible();
  await expect(page.getByTestId('feed-empty')).toContainText('Residents are off for you');
  await expect(page.getByTestId('feed-list')).toHaveCount(0);
  await shoot(page, 'phone-feed-off');
  expect(await seriousViolations(page)).toEqual([]);
});

test('phone: a room whose library has nothing new says so, and invents nothing', async ({ page }) => {
  await open(page, VIEWPORTS[0].size, feedWorld({ posts: false }));
  const list = await channelList(page);
  await expect(list.getByRole('link', { name: /^Feed/u })).toHaveCount(0);
  await page.goto(`${page.url().replace(/\/$/u, '')}/feed`);
  await expect(page.getByTestId('feed-empty')).toContainText('Nothing new right now');
  await expect(page.getByTestId('feed-empty')).toContainText('They say nothing when it has not.');
  await shoot(page, 'phone-feed-empty');
  expect(await seriousViolations(page)).toEqual([]);
});

test('phone: a member sees what the residents remember and no editor', async ({ page }) => {
  await open(
    page,
    VIEWPORTS[0].size,
    feedWorld({ memory: { state: 'ready', text: 'People compared lensing with modified gravity.' } }),
  );
  await openChannel(page, /^Feed/u);
  await page.getByTestId('feed-resident-r2').click();
  await expect(page.getByTestId('resident-memory-text')).toContainText('People compared lensing');
  await expect(page.getByTestId('resident-memory')).toContainText('It never has a name');
  await expect(page.getByTestId('memory-editor')).toHaveCount(0);
});
