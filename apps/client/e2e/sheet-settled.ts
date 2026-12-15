import { expect, type Page } from '@playwright/test';

/** Waits until a sheet has finished fading in: axe would read half-transparent text as low contrast. */
export async function sheetSettled(page: Page) {
  const total = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"], [role="dialog"] *')].reduce(
        (sum, node) => sum + Number.parseFloat(getComputedStyle(node).opacity),
        0,
      ),
    );
  let last = -1;
  await expect
    .poll(async () => {
      const now = await total();
      const settled = now === last;
      last = now;
      await page.waitForTimeout(120);
      return settled;
    })
    .toBe(true);
}
