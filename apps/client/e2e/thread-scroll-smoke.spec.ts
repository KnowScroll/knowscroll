import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { id } from './encounter-fixture';
import { PARTY_CALL, openParty, partyWorld, type PartyWorld, type Who } from './thread-party-fixture';
import { nextPart, openPart, openThreadCard, threadPanel } from './thread-screen-page';

/**
 * The thread's own reader of a v2 Scroll (v3 T-D, T-E; D-153, D-155) in the production export: two people in one
 * thread of a series of three Scrolls, each in their own browser context, over labelled HTTP fixtures that keep the
 * real server's rules for places and the call (no backend). The Scrolls are the labelled v2 fixture `seasons-stage-ci`, read in Folio.
 * Screenshots are written only when `KS_THREAD_SCROLL_SHOTS` names a folder.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function person(browser: Browser, world: PartyWorld, who: Who, viewport = phone) {
  const context = await browser.newContext({ viewport, hasTouch: false });
  const page = await context.newPage();
  await openParty(page, world, who, viewport);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  return { context, page };
}

async function shot(page: Page, name: string) {
  const folder = process.env['KS_THREAD_SCROLL_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes.slice(0, 3).map((node) => `${node.target.join(' ')} ${node.html.slice(0, 160)}`),
    }));
}

async function closeAll(...contexts: BrowserContext[]) {
  for (const context of contexts) await context.close();
}

/** Locks an option of the call at the end of the chat. */
async function lockCall(page: Page, option: number) {
  await expect(page.getByTestId('call-card')).toBeVisible();
  await page.getByTestId(`call-option-${String(option)}`).click();
  await page.getByTestId('call-lock').click();
}

/** Reads a part from its row on the thread card; on a desktop the card lies beside the thread. */
async function readPart(page: Page, part: number, viewport = phone) {
  await openPart(page, viewport.width < 1024 ? await openThreadCard(page) : threadPanel(page), part);
}

async function read(page: Page, part: number, viewport = phone) {
  await readPart(page, part, viewport);
  await expect(page.getByTestId('folio-scroller')).toBeVisible();
  await expect(page.getByText('This needs an app update')).toHaveCount(0);
}

/** Goes to the end of the Scroll by the End key, where the end plate is. */
async function toTheEnd(page: Page) {
  await page.getByRole('group', { name: 'Scroll reader' }).focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('end-plate')).toBeInViewport();
}

/** Goes to the end of the Scroll and presses the finish the thread's reader offers there. */
async function finishPart(page: Page, part: number) {
  await toTheEnd(page);
  await page.getByRole('button', { name: 'I’ve finished this part' }).click();
  await expect(page.getByTestId('part-end')).toContainText(`The thread can see you finished Part ${String(part)}.`);
}

test('Read opens a v2 Scroll in the thread; finishing it tells the thread, and a locked call reveals once both have finished', async ({
  browser,
}) => {
  const world = partyWorld({ call: true, scrolls: true });
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');

  // Both call before Part 2, then read it.
  await lockCall(asha.page, 1);
  await expect.poll(() => world.lockOf('asha')).toBe(1);
  await lockCall(ravi.page, 0);
  await expect.poll(() => world.lockOf('ravi')).toBe(0);

  await read(ravi.page, 2);
  // The Scroll opened: that is the start of the part, and not the tap on its row.
  await expect.poll(() => world.placeOf('ravi')).toMatchObject({ part: 2, state: 'on' });
  await shot(ravi.page, 'thread-scroll-390-reader');
  expect(await seriousViolations(ravi.page)).toEqual([]);
  await finishPart(ravi.page, 2);
  await expect.poll(() => world.placeOf('ravi')).toMatchObject({ part: 2, state: 'finished' });
  await shot(ravi.page, 'thread-scroll-390-finished');
  expect(await seriousViolations(ravi.page)).toEqual([]);

  // Asha has not finished Part 2: nothing is revealed yet, even though Ravi has.
  await read(asha.page, 2);
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 2, state: 'on' });
  await asha.page.getByRole('button', { name: 'Back to thread' }).click();
  await expect(asha.page.getByTestId('chat-face')).toBeVisible();
  await asha.page.reload();
  await expect(asha.page.getByTestId('chat-face')).toBeVisible();
  await expect(asha.page.getByTestId('call-card')).toContainText('CALLED · BEFORE PART 2');
  await expect(asha.page.getByTestId('call-explain')).toHaveCount(0);

  // She reads it through and says so: now everyone who shares has finished, and the call shows to those who locked.
  // Part 2 is hers now, so the round button reads it too.
  await expect(nextPart(asha.page)).toHaveAccessibleName('Read Part 2');
  await nextPart(asha.page).click();
  await expect(asha.page.getByTestId('folio-scroller')).toBeVisible();
  await finishPart(asha.page, 2);
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 2, state: 'finished' });
  await asha.page.getByRole('button', { name: 'Back to thread' }).click();
  // The reveal is in the thread when she is back: there is nothing to tap (D-389).
  await expect(asha.page.getByTestId('call-card')).toContainText('REVEALED · A PLOT TWIST FOR YOU');
  await expect(asha.page.getByTestId('call-explain')).toHaveText(PARTY_CALL.explain);
  await shot(asha.page, 'thread-scroll-390-revealed');

  // What the reader sent: a part and a state, twice for Ravi's two reports and nothing else.
  for (const call of world.placeCalls('ravi', 'places/set'))
    expect(Object.keys(call.body).toSorted()).toEqual(['part', 'state', 'thread', 'version']);
  await closeAll(asha.context, ravi.context);
});

test('on a desktop a part is read in place of the thread, and the finish tells the thread', async ({ browser }) => {
  const world = partyWorld({ scrolls: true });
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;

  await read(page, 1, desktop);
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 1, state: 'on' });
  await shot(page, 'thread-scroll-1440-reader');
  expect(await seriousViolations(page)).toEqual([]);
  await toTheEnd(page);
  await page.getByRole('button', { name: 'I’ve finished this part' }).click();
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 1, state: 'finished' });
  await shot(page, 'thread-scroll-1440-finished');
  await closeAll(asha.context);
});

test('a drawn story in a thread ends with the thread’s own finish, and Back goes to the thread', async ({
  browser,
}) => {
  const world = partyWorld({ scrolls: true, scrollDocument: manchester });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await page.setViewportSize({ width: 360, height: 692 });
  await readPart(page, 1);
  await expect(page.getByTestId('story-reader')).toBeVisible();
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 1, state: 'on' });
  await page.getByRole('group', { name: 'Scroll reader' }).press('End');
  await expect(page.getByTestId('story-next')).toHaveCount(0);
  const finish = page.getByRole('button', { name: 'I’ve finished this part' });
  await expect(finish).toBeInViewport({ ratio: 1 });
  // The bar comes in as the last words are read; its colours are what they are once it is there.
  await expect(page.getByTestId('story-actions')).toHaveCSS('opacity', '1');
  await shot(page, 'thread-story-360-end');
  expect(await seriousViolations(page)).toEqual([]);
  await finish.click();
  await expect.poll(() => world.placeOf('asha')).toMatchObject({ part: 1, state: 'finished' });
  // The card grew under the finger. What the thread offers next is on the screen, and nobody has to look for it.
  const card = page.getByTestId('part-end');
  await expect(card.getByRole('link', { name: 'Read Part 2' })).toBeInViewport({ ratio: 1 });
  await expect(card.getByRole('button', { name: 'Back to the thread' })).toBeInViewport({ ratio: 1 });
  await shot(page, 'thread-story-360-finished');
  await page.getByRole('button', { name: 'Back to thread' }).click();
  await expect(page.getByTestId('chat-face')).toBeVisible();
  await closeAll(asha.context);
});

test('the end of the last drawn part, which offers only the way back, stays on the screen', async ({ browser }) => {
  const world = partyWorld({ scrolls: true, scrollDocument: manchester });
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await page.setViewportSize({ width: 360, height: 692 });
  await readPart(page, 3);
  // Not quite to the end, as a thumb does it: the button can be pressed, and the foot of the card is still below the screen.
  await page.getByRole('group', { name: 'Scroll reader' }).press('End');
  await expect(page.getByRole('button', { name: 'Back to the thread' })).toBeInViewport({ ratio: 1 });
  await page.getByTestId('story-page').evaluate((scroller) => scroller.scrollBy(0, -50));
  await page.getByRole('button', { name: 'I’ve finished this part' }).click();
  const card = page.getByTestId('part-end');
  await expect(card.getByText(/That was the last part/)).toBeInViewport({ ratio: 1 });
  await expect(card.getByRole('button', { name: 'Back to the thread' })).toBeInViewport({ ratio: 1 });
  await closeAll(asha.context);
});

test('a Read that does not open the Scroll tells the thread nothing', async ({ browser }) => {
  const world = partyWorld({ scrolls: true });
  const ravi = await person(browser, world, 'ravi');
  // The Scroll will not open: the request for its document fails.
  await ravi.page.route('**/v1/experience/exposures/*/document', (route) => route.fulfill({ status: 500, json: {} }));

  await readPart(ravi.page, 2);
  await expect(ravi.page.getByRole('heading', { name: "You're offline" })).toBeVisible();
  await expect(ravi.page.getByTestId('folio-scroller')).toHaveCount(0);
  // Give a wrongly sent report time to arrive.
  await ravi.page.waitForTimeout(1000);
  expect(world.placeCalls('ravi', 'places/set')).toHaveLength(0);
  expect(world.placeOf('ravi')).toBeUndefined();
  await closeAll(ravi.context);
});

test('while recording is paused opening a part tells nothing, and the button still shares the finish', async ({
  browser,
}) => {
  const world = partyWorld({ scrolls: true });
  world.pauseRecording('ravi', true);
  const ravi = await person(browser, world, 'ravi');

  await read(ravi.page, 1);
  await ravi.page.waitForTimeout(1000);
  expect(world.placeCalls('ravi', 'places/set')).toHaveLength(0);
  await toTheEnd(ravi.page);
  await ravi.page.getByRole('button', { name: 'I’ve finished this part' }).click();
  await expect.poll(() => world.placeOf('ravi')).toMatchObject({ part: 1, state: 'finished' });
  await closeAll(ravi.context);
});

/** A person's page whose clock the test can move and stop, so the recorder's periodic report comes when the test wants it. */
async function readerPage(browser: Browser, world: PartyWorld, who: Who) {
  const context = await browser.newContext({ viewport: phone, hasTouch: false });
  const page = await context.newPage();
  await page.clock.install();
  await openParty(page, world, who, phone);
  await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
  return { context, page };
}

/** Waits until the reader's scroll has stopped moving: the End key's scroll can still be on its way when the end plate shows. */
async function settled(page: Page) {
  const scroller = page.getByTestId('folio-scroller');
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await scroller.evaluate((node) => node.scrollTop);
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [100, 100, 200, 200, 400] },
    )
    .toBe(true);
}

/** Reads the open Scroll the way a person does: some time on its first stop, then on to its end, then the report is due. */
async function readAndReport(page: Page) {
  await page.clock.fastForward(4_000);
  // Time stands still while the page scrolls, and moves again only once it has stopped. So a stop that only passes by is seen
  // for no time at all, and the two readers compared below cover the same stops whatever the machine's speed.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await toTheEnd(page);
  await settled(page);
  await page.clock.fastForward(3_000);
  // The recorder reports every 15 s while it has something to say.
  await page.clock.fastForward(16_000);
}

const batchesOf = (world: PartyWorld, who: Who) =>
  world.calls.filter((call) => call.who === who && call.path === '/v1/observations/recording-batch');

/** What a reader reported to the recorder, without the numbers that depend on when it was looked at. */
function reportedBy(world: PartyWorld, who: Who) {
  const batches = batchesOf(world, who);
  const events = batches.flatMap(
    (batch) =>
      batch.body['events'] as { exposureId: string; kind: string; payload: { blocks?: { blockId: string }[] } }[],
  );
  const unique = <T>(values: T[]) => [...new Set(values)].toSorted();
  return {
    generations: unique(batches.map((batch) => batch.body['recordingGeneration'])),
    exposures: unique(events.map((event) => event.exposureId)),
    kinds: unique(events.map((event) => event.kind)),
    stopsCovered: unique(
      events
        .filter((event) => event.kind === 'scroll.block_coverage')
        .flatMap((event) => (event.payload.blocks ?? []).map((block) => block.blockId)),
    ),
  };
}

test('the thread’s reader reports its reading to the recorder exactly as /scroll/<id> does', async ({ browser }) => {
  test.setTimeout(120_000);
  const world = partyWorld({ scrolls: true });
  const asha = await readerPage(browser, world, 'asha');
  const ravi = await readerPage(browser, world, 'ravi');

  // Asha reads Part 1 in the thread's own reader; Ravi reads the same Scroll on its own address.
  await read(asha.page, 1);
  await readAndReport(asha.page);
  await ravi.page.goto(`/scroll/${id(301)}`);
  await expect(ravi.page.getByTestId('folio-scroller')).toBeVisible();
  await readAndReport(ravi.page);
  await expect.poll(() => batchesOf(world, 'asha').length, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => batchesOf(world, 'ravi').length, { timeout: 15_000 }).toBeGreaterThan(0);

  const inThread = reportedBy(world, 'asha');
  // Not an empty comparison: the opened exposure, the generation of the policy, coverage events and the stops read.
  expect(inThread.exposures).toEqual([id(401)]);
  expect(inThread.generations).toEqual([1]);
  expect(inThread.kinds).toContain('scroll.block_coverage');
  expect(inThread.stopsCovered.length).toBeGreaterThan(0);
  expect(inThread).toEqual(reportedBy(world, 'ravi'));
  await closeAll(asha.context, ravi.context);
});

test('while recording is paused the thread’s reader reports nothing, where an unpaused one reports', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const world = partyWorld({ scrolls: true });
  world.pauseRecording('ravi', true);
  const asha = await readerPage(browser, world, 'asha');
  const ravi = await readerPage(browser, world, 'ravi');
  for (const { page } of [asha, ravi]) {
    await read(page, 1);
    await readAndReport(page);
  }
  await expect.poll(() => batchesOf(world, 'asha').length, { timeout: 15_000 }).toBeGreaterThan(0);
  // Give a wrongly sent batch time to arrive.
  await ravi.page.clock.fastForward(16_000);
  await ravi.page.waitForTimeout(500);
  expect(batchesOf(world, 'ravi')).toHaveLength(0);
  await closeAll(asha.context, ravi.context);
});
