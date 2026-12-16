import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { id } from './encounter-fixture';
import { openParty, partyWorld, type PartyWorld, type Who } from './thread-party-fixture';
import { nextPart, openThreadCard, partOpener, partRow, playing, threadPanel } from './thread-screen-page';

const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));

/**
 * A thread as a party (v3 T-D, D-065) in the production export: two people in one thread of a series, each in
 * their own browser context, over labelled HTTP fixtures that keep the real server's rules for places (no
 * backend). What one person's player reports the other reads. Screenshots are written only when `KS_PARTY_SHOTS`
 * names a folder.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
/** Anything that says someone is watching. */
const watching = /watching|is watching|now playing/i;

async function person(browser: Browser, world: PartyWorld, who: Who, viewport = phone) {
  const context = await browser.newContext({ viewport, hasTouch: false });
  const page = await context.newPage();
  await page.route('**/media/talk-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await openParty(page, world, who, viewport);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  return { context, page };
}

async function shot(page: Page, name: string) {
  const folder = process.env['KS_PARTY_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

async function seriousViolations(page: Page, within?: string) {
  const builder = new AxeBuilder({ page });
  const results = await (within === undefined ? builder : builder.include(within))
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes
        .slice(0, 3)
        .map(
          (node) => `${node.target.join(' ')} ${node.html.slice(0, 160)} ${node.failureSummary?.slice(0, 200) ?? ''}`,
        ),
    }));
}

async function closeAll(...contexts: BrowserContext[]) {
  for (const context of contexts) await context.close();
}

/** The three worlds of the header: the part before yours, yours and the next one. */
const header = (page: Page) => page.getByTestId('chat-face');
const faces = (page: Page, place: 'before' | 'middle' | 'after') =>
  header(page)
    .getByTestId(`world-${place}`)
    .getByTestId(/^face-/);

/** Presses the round button, which opens the person's next part in the thread's own player. */
async function watchNext(page: Page, part: number) {
  await expect(nextPart(page)).toHaveAccessibleName(`Watch Part ${String(part)}`);
  await nextPart(page).click();
  await playing(page);
}

test('the header has the worlds around your part, with each friend’s face on theirs, and the messages keep the screen', async ({
  browser,
}) => {
  const world = partyWorld();
  world.setPlace('asha', 1, 'finished');
  world.setPlace('meera', 1, 'finished');
  world.setPlace('ravi', 2, 'on');
  const asha = await person(browser, world, 'asha');
  const { page } = asha;

  await expect(header(page).getByTestId('painted-world')).toHaveCount(3);
  await expect(faces(page, 'before')).toHaveCount(1);
  await expect(
    header(page)
      .getByTestId('world-before')
      .getByTestId(`face-${id(12)}`),
  ).toBeAttached();
  await expect(
    header(page)
      .getByTestId('world-middle')
      .getByTestId(`face-${id(11)}`),
  ).toBeAttached();
  await expect(faces(page, 'after')).toHaveCount(0);
  // A check on the part she finished, the ring on the one that is hers now, and her own face nowhere.
  await expect(header(page).getByTestId('world-before').getByTestId('world-done')).toBeAttached();
  await expect(header(page).getByTestId('world-middle').getByTestId('world-here')).toBeAttached();
  await expect(header(page).getByTestId(`face-${id(10)}`)).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(watching);

  const messages = await page.getByTestId('thread-messages').boundingBox();
  expect(messages!.height / phone.height).toBeGreaterThanOrEqual(0.8);
  await shot(page, 'thread-390-header');
  expect(await seriousViolations(page)).toEqual([]);
  await closeAll(asha.context);
});

test('what the round button opens shows its words the first time only, on this device', async ({ browser }) => {
  const asha = await person(browser, partyWorld({ firstThread: true }), 'asha');
  const { page } = asha;
  await expect(page.getByTestId('next-part-words')).toHaveText('Watch Part 1');
  await expect(page.getByTestId('next-part-words')).toHaveCount(0, { timeout: 8_000 });
  await page.reload();
  await expect(nextPart(page)).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByTestId('next-part-words')).toHaveCount(0);
  await closeAll(asha.context);
});

test('opening a part in the player and finishing it tell the thread; the other person reads it', async ({
  browser,
}) => {
  const world = partyWorld();
  world.setPlace('meera', 1, 'on');
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');

  await watchNext(ravi.page, 1);
  await expect.poll(() => world.placeOf('ravi')?.state).toBe('on');
  expect(world.placeOf('ravi')).toMatchObject({ part: 1, state: 'on', day: '2026-10-24' });
  await asha.page.reload();
  await expect(faces(asha.page, 'middle')).toHaveCount(2);
  const first = await openThreadCard(asha.page);
  await expect(partRow(first, 1)).toContainText('Next for you · Ravi fixture and Meera fixture are on it');
  await shot(asha.page, 'thread-390-card-both-on-part-1');

  // The Reel is a few seconds long: played to its last second, the part is finished.
  await expect.poll(() => world.placeOf('ravi')?.state, { timeout: 20_000 }).toBe('finished');
  // His own header moves on by itself: Part 1 has his check, Part 2 is his, and it is what the button opens now.
  await expect(nextPart(ravi.page)).toHaveAccessibleName('Watch Part 2');
  await expect(header(ravi.page).getByTestId('world-before').getByTestId('world-done')).toBeAttached();
  await asha.page.reload();
  const then = await openThreadCard(asha.page);
  await expect(partRow(then, 1)).toContainText('Next for you · Meera fixture is on it · Ravi fixture finished');

  // What was sent: only a part and a state. No time, no playhead, no branch, nothing about what was watched.
  const sent = world.placeCalls('ravi', 'places/set');
  expect(sent.length).toBeGreaterThanOrEqual(2);
  for (const call of sent) expect(Object.keys(call.body).toSorted()).toEqual(['part', 'state', 'thread', 'version']);
  expect(sent.map((call) => `${String(call.body['part'])}:${String(call.body['state'])}`)).toEqual([
    '1:on',
    '1:finished',
  ]);
  await closeAll(asha.context, ravi.context);
});

test('the thread card has every part with who is there, and every person with where they are', async ({ browser }) => {
  const world = partyWorld();
  world.setPlace('meera', 2, 'finished');
  world.setPlace('ravi', 1, 'on');
  const asha = await person(browser, world, 'asha');
  const { page } = asha;

  const card = await openThreadCard(page);
  await expect(card.getByText('A series · 3 parts · You, Ravi fixture and Meera fixture')).toBeVisible();
  await expect(card.getByTestId(/^part-row-/)).toHaveCount(3);
  await expect(partRow(card, 1)).toContainText('Next for you · Ravi fixture is on it');
  await expect(partRow(card, 2)).toContainText('Meera fixture finished');
  await expect(partRow(card, 3)).toContainText('Nobody yet');
  const people = card.getByTestId('thread-people');
  await expect(people.getByText('On Part 1 · Sat 24 Oct')).toBeVisible();
  await expect(people.getByText('Finished Part 2 · Sat 24 Oct')).toBeVisible();
  // Asha shows no place yet: her row shows her handle, as does anyone's who shares none.
  await expect(people.getByText('@ci.asha')).toBeVisible();
  await expect(card.getByRole('switch', { name: 'Hide where I am' })).toHaveAttribute('aria-checked', 'false');
  expect(await card.innerText()).not.toMatch(/watching|\d{1,2}:\d{2}/i);
  await shot(page, 'thread-390-card');
  // With the card open the page behind it is dimmed and inert, so only the card is checked.
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);
  await closeAll(asha.context);
});

test('a thread is muted and unmuted from its card, for the one person', async ({ browser }) => {
  const world = partyWorld();
  const asha = await person(browser, world, 'asha');
  const card = await openThreadCard(asha.page);
  await card.getByRole('button', { name: 'Mute this thread' }).click();
  await expect(card.getByRole('button', { name: 'Unmute this thread' })).toBeVisible();
  expect([world.isMuted('asha'), world.isMuted('ravi')]).toEqual([true, false]);
  await asha.page.reload();
  const again = await openThreadCard(asha.page);
  await again.getByRole('button', { name: 'Unmute this thread' }).click();
  await expect(again.getByRole('button', { name: 'Mute this thread' })).toBeVisible();
  expect(world.isMuted('asha')).toBe(false);
  await closeAll(asha.context);
});

test('the card names no next part before it is known where the person is', async ({ browser }) => {
  const world = partyWorld();
  world.setPlace('asha', 1, 'finished');
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/v1/social/threads/places/read', async (route) => {
    await held;
    await route.fallback();
  });
  await page.reload();
  const card = await openThreadCard(page);
  await expect(partRow(card, 1)).toBeVisible();
  await expect(card.getByRole('button', { name: /^Watch Part \d$/ })).toHaveCount(0);
  answer();
  await expect(card.getByRole('button', { name: 'Watch Part 2' })).toBeVisible();
  await closeAll(asha.context);
});

test('a report asks who it is about before its form, and leaving asks once', async ({ browser }) => {
  const world = partyWorld();
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await watchNext(page, 1);
  const card = await openThreadCard(page);
  await card.getByRole('button', { name: 'Report', exact: true }).click();
  await expect(card.getByText(/Who is it about\?/)).toBeVisible();
  await shot(page, 'thread-390-card-report');
  await card.getByRole('button', { name: 'Report Meera fixture' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('Meera fixture');
  // The Reel waits for as long as the form is open.
  await page.waitForTimeout(700);
  expect(await page.locator('video').evaluate((node) => (node as HTMLVideoElement).paused)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const again = await openThreadCard(page);
  await again.getByRole('button', { name: 'Leave thread' }).click();
  await expect(again.getByText(/What you wrote stays/)).toBeVisible();
  expect(world.calls.filter((call) => call.path.endsWith('/leave'))).toHaveLength(0);
  await again.getByRole('button', { name: 'Leave thread' }).click();
  await expect(page).toHaveURL(/\/conversations$/);
  expect(world.calls.filter((call) => call.path.endsWith('/leave'))).toHaveLength(1);
  await closeAll(asha.context);
});

test('hide where I am removes the place for everyone, writes nothing while it is on, and shows it again from memory', async ({
  browser,
}) => {
  const world = partyWorld();
  world.setPlace('meera', 1, 'on');
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');

  await watchNext(ravi.page, 1);
  await expect.poll(() => world.placeOf('ravi')?.part).toBe(1);
  await asha.page.reload();
  await expect(header(asha.page).getByTestId(`face-${id(11)}`)).toBeAttached();

  // Ravi hides: the row is gone, and Asha sees only Meera.
  const card = await openThreadCard(ravi.page);
  await card.getByRole('switch', { name: 'Hide where I am' }).click();
  await expect.poll(() => world.isHidden('ravi')).toBe(true);
  expect(world.placeOf('ravi')).toBeUndefined();
  await asha.page.reload();
  await expect(faces(asha.page, 'middle')).toHaveCount(1);
  await expect(header(asha.page).getByTestId(`face-${id(11)}`)).toHaveCount(0);

  // While hidden, opening another part sends nothing.
  const before = world.placeCalls('ravi', 'places/set').length;
  await partOpener(card, 2).click();
  await expect(card).toHaveCount(0);
  await expect(ravi.page.getByTestId('thread-player')).toContainText('CI part 2');
  await playing(ravi.page);
  await ravi.page.waitForTimeout(1500);
  expect(world.placeCalls('ravi', 'places/set').length).toBe(before);
  expect(world.placeOf('ravi')).toBeUndefined();

  // Showing it again sends where he is now: the furthest part he opened while hidden.
  const again = await openThreadCard(ravi.page);
  await again.getByRole('switch', { name: 'Hide where I am' }).click();
  await expect.poll(() => world.isHidden('ravi')).toBe(false);
  await expect.poll(() => world.placeOf('ravi')?.part).toBe(2);
  await asha.page.reload();
  await expect(
    header(asha.page)
      .getByTestId('world-after')
      .getByTestId(`face-${id(11)}`),
  ).toBeAttached();
  await closeAll(asha.context, ravi.context);
});

test('while recording is paused, opening and finishing a part tell the thread nothing', async ({ browser }) => {
  const world = partyWorld();
  world.pauseRecording('ravi', true);
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');
  await watchNext(ravi.page, 1);
  // The Reel plays past its last second: with recording on this would have told "on" and then "finished".
  await ravi.page.waitForTimeout(4500);
  expect(world.placeCalls('ravi', 'places/set')).toHaveLength(0);
  expect(world.placeOf('ravi')).toBeUndefined();
  await asha.page.reload();
  await expect(header(asha.page)).toBeVisible();
  await expect(header(asha.page).getByTestId(/^face-/)).toHaveCount(0);
  await closeAll(asha.context, ravi.context);
});

test('opening the thread and its card tells nobody where you are', async ({ browser }) => {
  const world = partyWorld();
  const ravi = await person(browser, world, 'ravi');
  await openThreadCard(ravi.page);
  await ravi.page.keyboard.press('Escape');
  await ravi.page.waitForTimeout(800);
  expect(world.placeCalls('ravi', 'places/set')).toHaveLength(0);
  expect(world.placeOf('ravi')).toBeUndefined();
  await closeAll(ravi.context);
});

test('on a desktop the same card lies beside the thread, and the name opens nothing more', async ({ browser }) => {
  const world = partyWorld();
  world.setPlace('meera', 2, 'on');
  world.setPlace('ravi', 1, 'finished');
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;

  const panel = threadPanel(page);
  await expect(panel.getByRole('heading', { name: 'CI series' })).toBeVisible();
  await expect(panel.getByText('Finished Part 1 · Sat 24 Oct')).toBeVisible();
  await expect(panel.getByText('On Part 2 · Sat 24 Oct')).toBeVisible();
  await expect(panel.getByRole('switch', { name: 'Hide where I am' })).toBeVisible();
  await expect(partRow(panel, 1)).toContainText('Next for you · Ravi fixture finished');
  await expect(partRow(panel, 2)).toContainText('Meera fixture is on it');
  await expect(page.getByRole('button', { name: 'Open the thread card' })).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(watching);
  await shot(page, 'thread-1440-panel');
  expect(await seriousViolations(page)).toEqual([]);
  await closeAll(asha.context);
});

test('opening a thread draws "New since you were here" over what others wrote after the person’s own read position', async ({
  browser,
}) => {
  const world = partyWorld({ readThrough: 1 });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await expect(page.getByTestId('new-since-divider')).toBeVisible();
  await expect(page.getByText('NEW SINCE YOU WERE HERE')).toBeVisible();
  await shot(page, 'thread-390-new-since');
  expect(await seriousViolations(page)).toEqual([]);
  await closeAll(asha.context);
  // Read to the end: no line.
  const caughtUp = await person(browser, partyWorld(), 'asha');
  await expect(caughtUp.page.getByTestId('new-since-divider')).toHaveCount(0);
  await closeAll(caughtUp.context);
});

test('once you have finished the last part there is nothing left to open, and everyone’s faces are on it', async ({
  browser,
}) => {
  const world = partyWorld();
  for (const who of ['asha', 'ravi', 'meera'] as const) world.setPlace(who, 3, 'finished');
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await expect(faces(page, 'middle')).toHaveCount(2);
  await expect(header(page).getByTestId('world-middle').getByTestId('world-done')).toBeAttached();
  await expect(header(page).getByTestId('world-after')).toHaveCount(0);
  await expect(nextPart(page)).toHaveCount(0);
  const card = await openThreadCard(page);
  await expect(partRow(card, 3)).toContainText('You, Ravi fixture and Meera fixture finished');
  await expect(partRow(card, 1)).toContainText('Nobody is on it now');
  await shot(page, 'thread-390-all-finished');
  await closeAll(asha.context);
});
