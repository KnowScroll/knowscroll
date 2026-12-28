import { expect, test, type Page } from '@playwright/test';
import { beatsOfV3, type ScrollDocumentV3 } from '@knowscroll/scroll-model';
import current from '@knowscroll/scroll-model/fixtures/seasons-v3-ci.json';
import { encounterFixture, id } from './encounter-fixture';

/**
 * Reading a Scroll reaches the recorder paragraph by paragraph, in the production export over labelled HTTP fixtures
 * (no backend). This is what a planet is later formed from (`tests/integration/modules/scroll-v3-reading.test.ts` is
 * the server half), and only a browser shows it: the page measures what is on screen.
 *
 * The Scroll is in the format the app writes today. A new format changes the three lines below, and nothing that is
 * asserted (#1130).
 */
const served = current as unknown as Record<string, unknown>;
const paragraphs = beatsOfV3(current as unknown as ScrollDocumentV3).map((beat) => beat.id);
const essay = (page: Page) => page.getByTestId('folio-scroller');

/** How far one step of reading moves the Scroll, and how long it stays there. */
const STEP_PX = 120;
const STEP_MS = 1_500;

/**
 * Resolves once the browser has drawn the page and told its intersection observers, so the reader knows what is on
 * screen before the fake clock moves on: an observer made now answers only then, after the ones already there.
 */
const drawn = (page: Page) =>
  essay(page).evaluate(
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
  await expect(essay(page)).toBeVisible();

  const end = await essay(page).evaluate((node) => node.scrollHeight - node.clientHeight);
  for (let top = 0; top < end + STEP_PX; top += STEP_PX) {
    await essay(page).evaluate((node, value) => {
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
});
