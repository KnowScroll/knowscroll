import { expect, type Page } from '@playwright/test';
import { frameStamps } from './voyage-fixture';

/**
 * Tabs through the stage's tab stops, starting on the stage itself, and checks after every press what a far-off focus used
 * to break (#995): the browser scrolled the stage to a button nobody could see, the 3D canvas left the screen and the frame
 * loop paused for good. The stage and everything above it must not have scrolled, the canvas must stand on the stage's own
 * corner, and a button the keyboard reaches inside the stage must have part of its box on the stage. The round ends at a
 * stable marker: the first press whose focus is outside the stage (it must come within the cap, or Tab is trapped). Focus
 * lost to the page's body before any stop of the stage was reached fails. At the end the frame loop must still be drawing:
 * the count of frames taken after the round must grow, so a loop that paused fails. The bug stops the loop for good, so
 * the 15 s it is given checks no less than a short limit would, and a slow software renderer has time for its one frame.
 * The page must stamp its frames (`stampFrames`). Returns how many tab stops of the stage it reached.
 */
export async function tabRound(page: Page): Promise<number> {
  const stageOnPage = page.getByTestId('voyage-stage');
  const stage = await stageOnPage.boundingBox();
  if (stage === null) throw new Error('No box for the stage');
  await expect(stageOnPage).toBeFocused();
  let reached = 0;
  let left = false;
  for (let press = 0; press < 80 && !left; press += 1) {
    await page.keyboard.press('Tab');
    const seen = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      const stageElement = document.querySelector('[data-testid="voyage-stage"]');
      let scrolled = 0;
      for (let node: Element | null = stageElement; node !== null; node = node.parentElement)
        scrolled = Math.max(scrolled, node.scrollTop, node.scrollLeft);
      const box = element?.getBoundingClientRect();
      const canvas = document.querySelector('canvas')?.getBoundingClientRect();
      return {
        id: element?.getAttribute('data-testid') ?? element?.getAttribute('aria-label') ?? element?.tagName ?? null,
        body: element === document.body || element === null,
        inside: element !== null && stageElement !== null && stageElement.contains(element) && element !== stageElement,
        box: box === undefined ? null : { x: box.x, y: box.y, width: box.width, height: box.height },
        scrolled,
        canvas: canvas === undefined ? null : { x: canvas.x, y: canvas.y },
      };
    });
    const where = seen.id ?? 'a tab stop';
    expect(seen.scrolled, `the stage scrolled at ${where}`).toBe(0);
    if (seen.canvas !== null) {
      expect(Math.abs(seen.canvas.x - stage.x), `the canvas moved at ${where}`).toBeLessThan(1);
      expect(Math.abs(seen.canvas.y - stage.y), `the canvas moved at ${where}`).toBeLessThan(1);
    }
    if (seen.inside && seen.box !== null) {
      reached += 1;
      const { x, y, width, height } = seen.box;
      expect(x + width, `${where} is off the stage`).toBeGreaterThanOrEqual(stage.x - 1);
      expect(x, `${where} is off the stage`).toBeLessThanOrEqual(stage.x + stage.width + 1);
      expect(y + height, `${where} is off the stage`).toBeGreaterThanOrEqual(stage.y - 1);
      expect(y, `${where} is off the stage`).toBeLessThanOrEqual(stage.y + stage.height + 1);
    } else {
      expect(seen.body && reached === 0, 'focus fell on the body before any tab stop of the stage').toBe(false);
      left = true;
    }
  }
  expect(left, 'Tab never left the stage within 80 presses').toBe(true);
  const after = (await frameStamps(page)).length;
  await expect
    .poll(async () => (await frameStamps(page)).length, {
      message: 'the frame loop paused',
      timeout: 15_000,
      intervals: [100],
    })
    .toBeGreaterThan(after);
  return reached;
}
