import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { PARTY_CALL, openParty, partyWorld, type PartyWorld, type Who } from './thread-party-fixture';
import { openPart, openThreadCard, playing, threadPanel } from './thread-screen-page';

const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));

/**
 * "Call it" (D-155 to D-157, D-512) in the production export: two people in one thread of a series, each in
 * their own browser context, over labelled HTTP fixtures that keep the real server's rules for the call (no backend):
 * a pick stays hidden until its member has locked and the party has finished the part, and the reveal waits for every
 * member who shares where they are. Meera is a third member with no browser. Screenshots are written only when
 * `KS_CALL_SHOTS` names a folder.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

interface Look {
  readonly appearance: 'light' | 'dark';
  readonly textSize?: 'largest';
}

async function person(browser: Browser, world: PartyWorld, who: Who, viewport = phone, look?: Look) {
  const context = await browser.newContext({ viewport, hasTouch: false });
  const page = await context.newPage();
  if (look !== undefined)
    await page.addInitScript(
      (chosen) => window.localStorage.setItem('ks.device.preferences', chosen),
      JSON.stringify(look),
    );
  await page.route('**/media/talk-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await openParty(page, world, who, viewport);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  return { context, page };
}

async function shot(page: Page, name: string) {
  const folder = process.env['KS_CALL_SHOTS'];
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

const card = (page: Page) => page.getByTestId('call-card');

/** The call stands at the end of the chat by itself while it can be made. */
async function atTheEnd(page: Page) {
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId('call-prompt')).toHaveText(PARTY_CALL.prompt);
  // It opens to its height: places and contrast are judged once it has.
  await page.waitForTimeout(500);
}

/** The thread asks for its calls again, as it does when the person is back at it. */
async function readsAgain(page: Page, world: PartyWorld, who: Who = 'asha') {
  const before = world.callCalls(who, 'calls/read').length;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect.poll(() => world.callCalls(who, 'calls/read').length).toBeGreaterThan(before);
}

/** Picks an option by its words and presses Lock it in. */
async function lockIn(page: Page, option: number) {
  await page.getByTestId(`call-option-${String(option)}`).click();
  await page.getByTestId('call-lock').click();
}

/** Plays Part 2 in the thread's own player to its last second, from its row on the thread card. */
async function watchPartTwo(page: Page) {
  await openPart(page, await openThreadCard(page), 2);
  await expect(page.getByTestId('thread-player')).toContainText('CI part 2');
  await playing(page);
}

test('a call stands at the end of the chat; locking keeps only your answer, and a second member sees no pick', async ({
  browser,
}) => {
  const world = partyWorld({ call: true });
  world.setPlace('meera', 1, 'on');
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');

  await atTheEnd(asha.page);
  await expect(card(asha.page)).toContainText('CALL IT · BEFORE PART 2');
  await expect(card(asha.page)).toContainText('Pick one first.');
  // Not everybody shows a place, so it doesn't say "everyone has finished".
  await expect(card(asha.page)).toContainText('once everyone who shares where they are has finished Part 2');
  await expect(asha.page.getByTestId('call-lock')).toBeDisabled();
  await shot(asha.page, 'call-390-open');
  expect(await seriousViolations(asha.page)).toEqual([]);

  // Asha picks B and locks it. Nothing above the button moves when she picks.
  const place = async () => (await asha.page.getByTestId('call-option-0').boundingBox())!.y;
  const before = await place();
  await asha.page.getByTestId('call-option-1').click();
  await expect(card(asha.page)).toContainText('You can change it until you lock it.');
  await asha.page.waitForTimeout(450);
  expect(Math.abs((await place()) - before)).toBeLessThan(1);
  await shot(asha.page, 'call-390-picked');
  await asha.page.getByTestId('call-lock').click();
  await expect.poll(() => world.lockOf('asha')).toBe(1);
  await expect(card(asha.page)).toContainText('CALLED · BEFORE PART 2');
  await expect(asha.page.getByTestId('call-count')).toHaveText('1 of 3 have called.');
  await expect(asha.page.getByTestId('call-lock')).toHaveCount(0);
  await expect(asha.page.getByTestId('call-option-0')).toHaveCount(0);
  await expect(asha.page.getByLabel('Option B. CI half moon. Your call.')).toBeVisible();
  // The button that had the focus is gone; the focus is on her answer.
  await expect(asha.page.getByRole('list', { name: 'Your call' })).toBeFocused();
  // What was sent: a part, the revision on the card, an option and the recording generation. Not whether it was right, not a time.
  const [sent] = world.callCalls('asha', 'calls/lock');
  expect(Object.keys(sent!.body).toSorted()).toEqual([
    'assetRevision',
    'option',
    'part',
    'recordingGeneration',
    'thread',
    'version',
  ]);
  // The revision is the one of the question on the card the person pressed on (D-233).
  expect(sent!.body).toMatchObject({ part: 2, assetRevision: 1, option: 1 });
  await shot(asha.page, 'call-390-locked');
  expect(await seriousViolations(asha.page)).toEqual([]);

  // Ravi sees nothing of Asha's pick, and locks by keys: 1 picks A, Enter locks.
  await ravi.page.reload();
  await atTheEnd(ravi.page);
  await expect(card(ravi.page)).not.toContainText(/Asha|Your call/);
  await ravi.page.getByTestId('call-option-0').focus();
  await ravi.page.keyboard.press('1');
  await expect(ravi.page.getByTestId('call-option-0')).toHaveAttribute('aria-checked', 'true');
  await ravi.page.keyboard.press('Enter');
  await expect.poll(() => world.lockOf('ravi')).toBe(0);

  // Asha reads again: two have called, no names, no answer, no explanation.
  await asha.page.reload();
  await expect(asha.page.getByTestId('call-count')).toHaveText('2 of 3 have called.');
  const body = await asha.page.locator('body').innerText();
  expect(body).not.toContain(PARTY_CALL.explain);
  expect(body).not.toContain(PARTY_CALL.twist);
  expect(await card(asha.page).innerText()).not.toMatch(/Ravi|Meera/);
  await closeAll(asha.context, ravi.context);
});

test('the reveal waits for everyone who shares where they are, and is there when you are back from the part', async ({
  browser,
}) => {
  const world = partyWorld({ call: true });
  world.setPlace('meera', 1, 'on');
  world.setPlace('ravi', 2, 'finished');
  world.lock('ravi', 0);
  world.lock('meera', 0);
  const asha = await person(browser, world, 'asha');
  const { page } = asha;

  await atTheEnd(page);
  await lockIn(page, 1);
  await expect.poll(() => world.lockOf('asha')).toBe(1);

  // Ravi finished Part 2; Meera is still on Part 1 and shares it: the party waits for her.
  await expect(page.getByTestId('call-count')).toHaveText('3 of 3 have called.');
  await expect(page.getByTestId('call-explain')).toHaveCount(0);

  // Asha plays Part 2 in the thread's own player to its last second: now she has finished it too, and Meera still waits.
  await watchPartTwo(page);
  await expect.poll(() => world.placeOf('asha')?.state, { timeout: 20_000 }).toBe('finished');
  await page.reload();
  await expect(page.getByTestId('call-count')).toBeVisible();
  await expect(page.getByTestId('call-explain')).toHaveCount(0);

  // Meera finishes: everyone who shares has, and the call shows to those who locked.
  world.setPlace('meera', 2, 'finished');
  await page.reload();
  await expect(card(page)).toContainText('REVEALED · A PLOT TWIST FOR YOU');
  await expect(page.getByTestId('call-explain')).toHaveText(PARTY_CALL.explain);
  await expect(page.getByTestId('call-twist')).toHaveText(PARTY_CALL.twist);
  await expect(
    page.getByLabel('Option A. CI full and new moon. Right answer. Called by Meera fixture and Ravi fixture.'),
  ).toBeVisible();
  await expect(page.getByLabel('Option B. CI half moon. Your call: a plot twist. Called by you.')).toBeVisible();
  // Another answer is a twist, never a loss: no minus, no count of misses, and no time.
  expect(await card(page).innerText()).not.toMatch(/-1|lost|wrong|incorrect|\d{1,2}:\d{2}/i);
  // The faces land after the top line has wiped over.
  await page.waitForTimeout(1200);
  await shot(page, 'call-390-twist');
  expect(await seriousViolations(page)).toEqual([]);

  // The reveal was shown here: it is not there at the next visit, and its part's chip brings it back.
  await page.reload();
  await expect(page.getByTestId('chat-face')).toBeVisible();
  const thread = await openThreadCard(page);
  await expect(card(page)).toHaveCount(0);
  await expect(thread.getByTestId('call-chip-2')).toHaveText('Revealed');
  await thread.getByTestId('call-chip-2').click();
  await expect(page.getByTestId('call-explain')).toBeInViewport();
  await closeAll(asha.context);
});

test('a reveal comes before the next call, only once everyone finished, and the next call after it', async ({
  browser,
}) => {
  const world = partyWorld({ call: true, nextCall: true });
  world.setPlace('meera', 1, 'on');
  world.setPlace('ravi', 2, 'finished');
  world.setPlace('asha', 2, 'finished');
  world.lock('ravi', 0);
  world.lock('meera', 0);
  world.lock('asha', 1);
  const asha = await person(browser, world, 'asha');
  const { page } = asha;

  // Meera still shares Part 1: nobody's pick shows, and the call before Part 3 stands there.
  await expect(page.getByTestId('call-prompt')).toHaveText('CI fixture: what comes next?');
  await expect(page.getByTestId('call-explain')).toHaveCount(0);

  // Meera finishes Part 2 and the thread reads again: the reveal takes its place without a tap.
  world.setPlace('meera', 2, 'finished');
  await readsAgain(page, world);
  await expect(card(page)).toContainText('REVEALED · A PLOT TWIST FOR YOU');
  await expect(page.getByTestId('call-explain')).toHaveText(PARTY_CALL.explain);

  // Put away, it brings the call before Part 3 back; the reveal is not shown again on this device. Who presses twice by
  // accident puts away only this one.
  await page.getByTestId('call-away').dblclick();
  await page.waitForTimeout(600);
  await expect(page.getByTestId('call-prompt')).toHaveText('CI fixture: what comes next?');
  await page.reload();
  await expect(page.getByTestId('call-prompt')).toHaveText('CI fixture: what comes next?');
  await expect(page.getByTestId('call-explain')).toHaveCount(0);
  await closeAll(asha.context);
});

test('nothing is said of the answers while it is not known where you are', async ({ browser }) => {
  const world = partyWorld({ call: true });
  world.setPlace('meera', 1, 'on');
  world.setPlace('asha', 2, 'finished');
  for (const who of ['ravi', 'meera', 'asha'] as const) world.lock(who, 0);
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await expect(card(page)).toContainText('CALLED · BEFORE PART 2');
  world.setPlace('meera', 2, 'finished');
  // The thread opens again, and the answer about who is where takes its time.
  let come = () => undefined as void;
  const comes = new Promise<void>((done) => (come = done));
  await page.route('**/v1/social/threads/places/read', async (route) => {
    await comes;
    await route.fallback();
  });
  const before = world.callCalls('asha', 'calls/read').length;
  await page.reload();
  await expect.poll(() => world.callCalls('asha', 'calls/read').length).toBeGreaterThan(before);
  await expect(page.getByText('Starting it tonight.')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(card(page)).toHaveCount(0);
  come();
  await expect(page.getByTestId('call-explain')).toBeVisible();
  await closeAll(asha.context);
});

test('a reveal that comes while you are choosing waits: the card keeps its question and your pick', async ({
  browser,
}) => {
  const world = partyWorld({ call: true, nextCall: true });
  world.setPlace('meera', 1, 'on');
  world.setPlace('ravi', 2, 'finished');
  world.setPlace('asha', 2, 'finished');
  world.lock('ravi', 0);
  world.lock('meera', 0);
  world.lock('asha', 1);
  const asha = await person(browser, world, 'asha');
  const { page } = asha;

  await expect(page.getByTestId('call-prompt')).toHaveText('CI fixture: what comes next?');
  await page.getByTestId('call-option-0').click();
  await expect(page.getByTestId('call-option-0')).toHaveAttribute('aria-checked', 'true');

  world.setPlace('meera', 2, 'finished');
  await readsAgain(page, world);
  // Long enough for a card to have left.
  await page.waitForTimeout(600);
  await expect(page.getByTestId('call-prompt')).toHaveText('CI fixture: what comes next?');
  await expect(page.getByTestId('call-option-0')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('call-explain')).toHaveCount(0);

  // Putting it away brings the reveal.
  await page.getByTestId('call-away').click();
  await expect(card(page)).toContainText('REVEALED · A PLOT TWIST FOR YOU');
  await expect(page.getByTestId('call-explain')).toHaveText(PARTY_CALL.explain);
  await closeAll(asha.context);
});

test('a member who never calls, and one who hides where they are, do not hold the others back', async ({ browser }) => {
  const world = partyWorld({ call: true });
  // Ravi shows no place and never calls; Meera finished Part 2 and called it right.
  world.setPlace('meera', 2, 'finished');
  world.lock('meera', 0);
  world.setPlace('asha', 1, 'on');
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await atTheEnd(page);
  await lockIn(page, 0);
  await expect.poll(() => world.lockOf('asha')).toBe(0);
  // Asha shares that she is on Part 1, so the party waits for her; hiding where she is stops that wait.
  await expect(page.getByTestId('call-count')).toBeVisible();
  const thread = await openThreadCard(page);
  await thread.getByRole('switch', { name: 'Hide where I am' }).click();
  await expect.poll(() => world.isHidden('asha')).toBe(true);
  await page.keyboard.press('Escape');
  await page.reload();
  // Asha hides where she is, so nothing says she is done with Part 2: the answers show only when she asks (D-389).
  await expect(card(page)).toContainText('The answers are in. They tell what happens in Part 2.');
  await expect(page.getByTestId('call-explain')).toHaveCount(0);
  await page.waitForTimeout(500);
  await shot(page, 'call-390-covered');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Show the answers' }).click();
  await expect(card(page)).toContainText('REVEALED · YOU CALLED IT');
  // The button is gone, and the next Tab goes on from the card.
  await expect(card(page)).toBeFocused();
  await page.waitForTimeout(1200);
  await shot(page, 'call-390-right');
  expect(await seriousViolations(page)).toEqual([]);
  await closeAll(asha.context);
});

test('while recording is paused nothing is sent, and the card says why', async ({ browser }) => {
  const world = partyWorld({ call: true });
  world.pauseRecording('ravi', true);
  const ravi = await person(browser, world, 'ravi');
  await atTheEnd(ravi.page);
  await lockIn(ravi.page, 2);
  await expect(ravi.page.getByTestId('call-notice')).toContainText('Recording is paused.');
  // The pick is still there to lock once it is on.
  await expect(ravi.page.getByTestId('call-option-2')).toHaveAttribute('aria-checked', 'true');
  expect(world.callCalls('ravi', 'calls/lock')).toHaveLength(0);
  expect(world.lockOf('ravi')).toBeUndefined();
  await shot(ravi.page, 'call-390-paused');
  expect(await seriousViolations(ravi.page)).toEqual([]);
  await closeAll(ravi.context);
});

test('a part you started cannot be called: the card says so once, and nothing offers it after that', async ({
  browser,
}) => {
  const world = partyWorld({ call: true });
  const ravi = await person(browser, world, 'ravi');
  const { page } = ravi;
  await atTheEnd(page);
  world.setPlace('ravi', 2, 'on');
  await readsAgain(page, world, 'ravi');
  await expect(page.getByTestId('call-closed')).toHaveText('You started this part, so it isn’t a guess now.');
  await page.waitForTimeout(500);
  await shot(page, 'call-390-closed');
  expect(await seriousViolations(page)).toEqual([]);
  await page.reload();
  const thread = await openThreadCard(page);
  await expect(card(page)).toHaveCount(0);
  await expect(thread.getByTestId(/^call-chip-/)).toHaveCount(0);
  await closeAll(ravi.context);
});

test('what was put away stays away on this device, and the + brings it back to the end of the chat', async ({
  browser,
}) => {
  const world = partyWorld({ call: true });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await atTheEnd(page);
  await page.getByTestId('call-away').click();
  await expect(card(page)).toHaveCount(0);
  // The × that had the focus is gone with the card; the next Tab goes on in the chat.
  await expect(page.getByRole('region', { name: 'Conversation' })).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('chat-face')).toBeVisible();
  await expect(page.getByText('Starting it tonight.')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(card(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Call it or share a moment' }).click();
  await page.getByRole('menuitem', { name: 'Call it before Part 2' }).click();
  await expect(page.getByTestId('call-lock')).toBeInViewport();
  await page.reload();
  await atTheEnd(page);
  await closeAll(asha.context);
});

test('where a keyboard leaves no room the card is one line, and a message you send can be seen', async ({
  browser,
}) => {
  const world = partyWorld({ call: true });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  // No answer comes while this test looks: what she sends is there at once, on its way.
  await page.route('**/v1/social/threads/send', () => undefined);
  await atTheEnd(page);
  await page.getByTestId('call-option-1').click();
  // The window a phone leaves over its keyboard.
  await page.setViewportSize({ width: 390, height: 480 });
  await expect(page.getByTestId('call-open')).toBeVisible();
  await expect(page.getByTestId('call-prompt')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Message the thread' }).fill('no spoilers please');
  await page.getByRole('button', { name: 'Send message' }).click();
  const words = page.getByText('no spoilers please');
  await expect(words).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(500);
  const [said, line] = [(await words.boundingBox())!, (await card(page).boundingBox())!];
  expect(said.y + said.height).toBeLessThanOrEqual(line.y);
  // Its × stands in the middle of the line.
  const cross = (await page.getByTestId('call-away-cross').boundingBox())!;
  expect(cross.y + cross.height / 2).toBeCloseTo(line.y + line.height / 2, 0);
  await shot(page, 'call-390-no-room');
  expect(await seriousViolations(page)).toEqual([]);
  // The line opens it, with the pick as it was.
  await page.getByTestId('call-open').click();
  await expect(page.getByTestId('call-option-1')).toHaveAttribute('aria-checked', 'true');
  await expect(card(page)).toBeFocused();
  await closeAll(asha.context);
});

test('on a desktop the part’s row carries the chip, and the call stands in the chat', async ({ browser }) => {
  const world = partyWorld({ call: true });
  world.setPlace('meera', 1, 'on');
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;

  const chip = threadPanel(page).getByTestId('call-chip-2');
  await expect(chip).toHaveText('Call it');
  await atTheEnd(page);
  // The thread card beside it: your next part over its whole width, and the other three in one row.
  const others = ['Invite a friend to this thread', 'Search this thread', 'Mute this thread'];
  const tops = await Promise.all(
    others.map(async (name) => (await threadPanel(page).getByRole('button', { name }).boundingBox())!.y),
  );
  expect(new Set(tops.map(Math.round)).size).toBe(1);
  await page.getByTestId('call-away').click();
  await expect(card(page)).toHaveCount(0);
  await chip.click();
  await atTheEnd(page);
  await shot(page, 'call-1440-open');
  expect(await seriousViolations(page)).toEqual([]);
  await lockIn(page, 0);
  await expect.poll(() => world.lockOf('asha')).toBe(0);
  await expect(chip).toHaveText('Called');
  await expect(page.getByTestId('call-count')).toHaveText('1 of 3 have called.');

  // Everyone who shares has finished: the reveal, with the right call.
  world.setPlace('meera', 2, 'finished');
  world.setPlace('asha', 2, 'finished');
  await page.reload();
  await expect(chip).toHaveText('Revealed');
  await expect(card(page)).toContainText('REVEALED · YOU CALLED IT');
  await page.waitForTimeout(1200);
  await shot(page, 'call-1440-right');
  expect(await seriousViolations(page)).toEqual([]);
  await closeAll(asha.context);
});

test('by day, with the largest letters on the smallest phone, everything fits its width', async ({ browser }) => {
  const world = partyWorld({ call: true });
  const asha = await person(
    browser,
    world,
    'asha',
    { width: 320, height: 568 },
    { appearance: 'light', textSize: 'largest' },
  );
  const { page } = asha;
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(500);
  if ((await page.getByTestId('call-open').count()) === 1) await page.getByTestId('call-open').click();
  await page.getByTestId('call-option-2').click();
  await page.getByTestId('call-lock').scrollIntoViewIfNeeded();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(320);
  const box = (await card(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await shot(page, 'call-320-light-largest');
  expect(await seriousViolations(page)).toEqual([]);
  await lockIn(page, 2);
  await expect(page.getByTestId('call-count')).toBeVisible();
  await closeAll(asha.context);
});
