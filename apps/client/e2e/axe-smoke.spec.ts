import { expect, test, type Page } from '@playwright/test';
import { AxeBuilder, fadesDone } from './axe';

/** The wait before every axe check: it sits out a fade, hides no fault that stays, and says so when a fade never ends. */
const show = (page: Page, colour: string) =>
  page.setContent(
    `<html lang="en"><title>CI</title><main><h1>CI</h1><p id="words" style="color:${colour};background:#fff">CI words</p></main></html>`,
  );
/** Sets the opacity on every frame, as the app's fades do. */
const fade = (page: Page, forMs: number) =>
  page.evaluate((length) => {
    const words = document.getElementById('words')!;
    const begun = performance.now();
    const step = () => {
      const passed = performance.now() - begun;
      words.style.opacity = String(passed < length ? 0.3 + (passed % 1000) / 5000 : 1);
      if (passed < length) requestAnimationFrame(step);
    };
    step();
  }, forMs);
const faults = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id);

test('axe reads text after its fade, not in it', async ({ page }) => {
  await show(page, '#000');
  await fade(page, 1500);
  expect(await faults(page)).not.toContain('color-contrast');
});

test('text that stays half transparent, or pale, is still a fault', async ({ page }) => {
  await show(page, '#000');
  await page.locator('#words').evaluate((words) => (words.style.opacity = '0.4'));
  expect(await faults(page)).toContain('color-contrast');
  await show(page, '#bbb');
  expect(await faults(page)).toContain('color-contrast');
});

test('a fade that never ends is named', async ({ page }) => {
  await show(page, '#000');
  await fade(page, Number.MAX_SAFE_INTEGER);
  await expect(fadesDone(page, 1000)).rejects.toThrow(/After 1000 ms the page still fades:\nP "CI words": opacity 0\./);
});
