import { expect, test, type Page } from '@playwright/test';

/**
 * Styled drawings must not hold the page up (#895). Building one measures real text and audits every state, and a Scroll
 * has a dozen or more figures (Seasons has 14): built all at once, they blocked the page for seconds on a slow CPU (a CI
 * runner, a mid-range phone), so nothing could be tapped or scrolled and a test waiting for the page timed out. They are
 * built one a task, after a paint, nearest the screen first (`build-queue.ts`), and the audit of a picture already
 * audited is skipped.
 *
 * This runs the Folio gallery with the CPU throttled 4x (CDP `Emulation.setCPUThrottlingRate`) and a styled Scroll:
 * the page is up, no long task (`PerformanceObserver` `longtask`, over 50 ms) holds the main thread for as long as even
 * three drawings take (a bound of one second; before the queue the longest was 2.8 s for Fence and 7.6 s for Seasons at
 * this throttle, and the app's own start-up has two of about 125 and 225 ms), and every drawing gets built.
 */

const THROTTLE = 4;
/** The longest a single task may hold the main thread at 4x throttle: well over a drawing (about 0.3 s), well under a burst. */
const LONGEST_TASK_MS = 1000;

interface Case {
  readonly label: string;
  readonly doc: string;
  readonly style: string;
  readonly viewport: { width: number; height: number };
  /** How many drawings the Scroll has on its page, at least. */
  readonly figures: number;
}

const cases: readonly Case[] = [
  {
    label: 'Seasons in sketch at 1440',
    doc: 'seasonsV3',
    style: 'sketch',
    viewport: { width: 1440, height: 900 },
    figures: 8,
  },
  { label: 'Fence in ink at 390', doc: 'fenceV3', style: 'ink', viewport: { width: 390, height: 844 }, figures: 5 },
];

async function throttled(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
}

for (const { label, doc, style, viewport, figures } of cases) {
  test(`${label}, CPU throttled ${String(THROTTLE)}x: the page is up and never held for long while the drawings are built`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await throttled(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __long: number[] };
      w.__long = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__long.push(Math.round(entry.duration));
      }).observe({ type: 'longtask', buffered: true });
    });
    await page.setViewportSize(viewport);
    await page.goto(`/gallery-folio?${new URLSearchParams({ doc, bare: '1', style }).toString()}`);
    await expect(page.getByTestId('ks-folio-gallery')).toBeVisible();
    await expect(page.getByTestId('folio-scroller').getByRole('heading', { level: 1 })).toBeVisible();
    // every drawing is built in the end: each plate has its words in it
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const plates = [...document.querySelectorAll('[data-ks-figure-style]')];
            return plates.length > 0 && plates.every((plate) => plate.querySelector('svg text') !== null)
              ? plates.length
              : 0;
          }),
        { timeout: 30_000 },
      )
      .toBeGreaterThanOrEqual(figures);
    await expect(page.locator('[data-ks-figure-style="fallback"]')).toHaveCount(0);
    // the page was never held for long: not by the drawings, nor by anything else
    const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    expect(Math.max(0, ...long), `long tasks, in ms: ${long.join(', ')}`).toBeLessThanOrEqual(LONGEST_TASK_MS);
  });
}
