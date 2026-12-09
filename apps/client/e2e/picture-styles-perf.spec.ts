import { expect, test, type Page } from '@playwright/test';

/**
 * Styled drawings must not hold the page up (#895). Building one measures real text and audits every state, and a Scroll
 * has a dozen or more figures (Seasons has 14): built all at once, they blocked the page for seconds on a slow CPU (a CI
 * runner, a mid-range phone), so nothing could be tapped or scrolled and a test waiting for the page timed out. They are
 * built one a task, after a paint, nearest the screen first (`build-queue.ts`), and the audit of a picture already
 * audited is skipped.
 *
 * This runs the Folio gallery with the CPU throttled 4x (CDP `Emulation.setCPUThrottlingRate`) and a styled Scroll, and
 * checks what the queue promises, whatever the speed of the machine: **no task builds two drawings**. Each long task
 * (`PerformanceObserver` `longtask`, over 50 ms) is matched with the plates whose drawing changed in it (a
 * `MutationObserver` delivers at the end of the task that changed the svg, so its time falls inside that task), and no
 * long task may hold more than one. Before the queue, Seasons built all of its drawings in one task of 7.6 s and Fence in
 * one of 2.8 s. A time bound alone cannot say this: how long a drawing takes depends on the runner (the same drawing and
 * the app's own start-up took three times longer on one runner than on another), so the bound in milliseconds is only a
 * coarse one, for a single drawing gone very slow. The page is up, and every drawing gets built.
 */

const THROTTLE = 4;
/** A coarse ceiling for any one task at 4x throttle, on the slowest runner seen (one drawing took 1.2 s there). */
const LONGEST_TASK_MS = 3000;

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
      const w = window as unknown as {
        __long: { start: number; duration: number }[];
        __drawn: { at: number; plates: number[] }[];
      };
      w.__long = [];
      w.__drawn = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__long.push({ start: entry.startTime, duration: entry.duration });
      }).observe({ type: 'longtask', buffered: true });
      // Which plates' drawings changed, and when: the observer is told at the end of the task that changed them.
      const ids = new WeakMap<Element, number>();
      let count = 0;
      const idOf = (plate: Element): number => {
        let id = ids.get(plate);
        if (id === undefined) {
          id = count;
          count += 1;
          ids.set(plate, id);
        }
        return id;
      };
      new MutationObserver((records) => {
        const at = performance.now();
        const plates = new Set<number>();
        for (const record of records) {
          if (record.addedNodes.length === 0) continue;
          const target = record.target instanceof Element ? record.target : record.target.parentElement;
          if (target === null || target.closest('svg') === null) continue;
          const plate = target.closest('[data-ks-figure-style]');
          if (plate !== null) plates.add(idOf(plate));
        }
        if (plates.size > 0) w.__drawn.push({ at, plates: [...plates] });
      }).observe(document, { childList: true, subtree: true });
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
    // no task built two drawings, and none held the page for very long
    const { long, drawn } = await page.evaluate(() => {
      const w = window as unknown as {
        __long: { start: number; duration: number }[];
        __drawn: { at: number; plates: number[] }[];
      };
      return { long: w.__long, drawn: w.__drawn };
    });
    const seen = new Set(drawn.flatMap((d) => d.plates));
    expect(seen.size, 'plates the observer saw drawn').toBeGreaterThanOrEqual(figures);
    const held = long.map((task) => {
      const plates = new Set(
        drawn.filter((d) => d.at >= task.start && d.at <= task.start + task.duration).flatMap((d) => d.plates),
      );
      return { ms: Math.round(task.duration), drawings: plates.size };
    });
    const report = held.map((task) => `${String(task.ms)} ms/${String(task.drawings)}`).join(', ');
    expect(
      Math.max(0, ...held.map((task) => task.drawings)),
      `long tasks (ms/drawings): ${report}`,
    ).toBeLessThanOrEqual(1);
    expect(Math.max(0, ...held.map((task) => task.ms)), `long tasks (ms/drawings): ${report}`).toBeLessThanOrEqual(
      LONGEST_TASK_MS,
    );
  });
}
