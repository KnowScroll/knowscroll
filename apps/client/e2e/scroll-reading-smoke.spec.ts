import { expect, test, type Page } from '@playwright/test';
import { InteractionEventSchema } from '@knowscroll/contracts';
import current from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, id } from './encounter-fixture';
import { foot, next, openFromExplore, press } from './story-page';

/**
 * Reading a Scroll reaches the recorder paragraph by paragraph, in the production export over labelled HTTP fixtures
 * (no backend). This is what a planet is later formed from (`tests/integration/modules/scroll-v3-reading.test.ts` is
 * the server half), and only a browser shows it: the page measures what is on screen.
 *
 * The Scroll is in the format the app writes today. A new format changes the three lines below, and nothing that is
 * asserted (#1130).
 */
const served = current;
const paragraphs = current.paragraphs.map((paragraph) => paragraph.id);
const pageOf = (page: Page) => page.getByTestId('story-page');

/** How far one step of reading moves the Scroll, and how long it stays there. */
const STEP_PX = 120;
const STEP_MS = 1_500;

/**
 * Resolves once the browser has drawn the page and told its intersection observers, so the reader knows what is on
 * screen before the fake clock moves on: an observer made now answers only then, after the ones already there.
 */
const drawn = (page: Page) =>
  pageOf(page).evaluate(
    (node) =>
      new Promise<void>((resolve) => {
        const probe = new IntersectionObserver(() => {
          probe.disconnect();
          resolve();
        });
        probe.observe(node);
      }),
  );

/** The time each block was reported on screen, over every report the page sent. */
function reportedMs(observed: { kind: string; payload: Record<string, unknown> }[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const event of observed) {
    if (event.kind !== 'scroll.block_coverage') continue;
    const blocks = event.payload.blocks as { blockId: string; intervalsMs: [number, number][] }[];
    for (const { blockId, intervalsMs } of blocks) {
      const ms = intervalsMs.reduce((sum: number, [from, to]: [number, number]) => sum + (to - from), 0);
      totals.set(blockId, (totals.get(blockId) ?? 0) + ms);
    }
  }
  return totals;
}

test('reading a Scroll through reaches the recorder as time on every paragraph, and on nothing else', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.clock.install();
  const { observed } = await encounterFixture(page, 'scroll', { direct: { parts: 1 }, scrollDocument: served });
  await page.goto(`/scroll/${id(300)}`);
  await expect(pageOf(page)).toBeVisible();

  const end = await pageOf(page).evaluate((node) => node.scrollHeight - node.clientHeight);
  for (let top = 0; top < end + STEP_PX; top += STEP_PX) {
    await pageOf(page).evaluate((node, value) => {
      node.scrollTop = value;
    }, top);
    await drawn(page);
    await page.clock.fastForward(STEP_MS);
  }
  // Past the recorder's own report interval.
  await page.clock.fastForward(16_000);

  // Two steps on screen at the least: a paragraph that is only passed over would not be read.
  await expect
    .poll(() => paragraphs.filter((paragraph) => (reportedMs(observed).get(paragraph) ?? 0) < 2 * STEP_MS), {
      timeout: 15_000,
    })
    .toEqual([]);
  expect([...reportedMs(observed).keys()].filter((blockId) => !paragraphs.includes(blockId))).toEqual([]);
  // Every event is one the server's intake accepts, so the facts above are what it would store.
  for (const event of observed) InteractionEventSchema.parse({ ...envelope, kind: event.kind, payload: event.payload });
});

/** The fields the recorder adds to each event, so a bare payload can be checked against the intake schema. */
const envelope = {
  schemaVersion: 'interaction.v1',
  eventId: id(1),
  sessionId: id(1),
  deviceSequence: 1,
  exposureId: id(1),
  assetId: id(2),
  assetRevision: 1,
  occurredAt: '2026-10-30T09:00:00.000Z',
};

test('while recording is paused a Scroll still reads to its end and leads on, and nothing is reported', async ({
  page,
}) => {
  await page.clock.install();
  const { observed } = await openFromExplore(page, { series: true, recordingPaused: true });
  await page.clock.fastForward(3_000);
  await page.clock.fastForward(16_000);
  await press(page, 'End');
  await next(page).click();
  await expect(foot(page)).toHaveText('Part 2 · your place in Part 1 is kept');
  // Part 2 was asked for and answered after the reading above, so a report of it would have come before.
  expect(observed).toEqual([]);
});
