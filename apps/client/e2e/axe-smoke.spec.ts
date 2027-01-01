import { expect, test, type Page } from '@playwright/test';
import { AxeBuilder, fadesDone } from './axe';

/** The wait before every axe check: it sits out a fade, hides no fault that stays, and says so when a fade never ends. */
const show = (page: Page, colour: string) =>
  page.setContent(
    `<html lang="en"><title>CI</title><main><h1>CI</h1><p id="words" style="color:${colour};background:#fff">CI words</p><i id="dot"></i></main></html>`,
  );
/** Sets the opacity on every frame, as the app's fades do. */
const fade = (page: Page, piece: string, forMs: number) =>
  page.locator(piece).evaluate((node, length) => {
    const begun = performance.now();
    const step = () => {
      const passed = performance.now() - begun;
      node.style.opacity = String(passed < length ? 0.3 + (passed % 1000) / 5000 : 1);
      if (passed < length) requestAnimationFrame(step);
    };
    step();
  }, forMs);
const faults = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id);

test('axe reads text after its fade, not in it', async ({ page }) => {
  await show(page, '#000');
  await fade(page, '#words', 1500);
  expect(await faults(page)).not.toContain('color-contrast');
});

test('text that stays half transparent, or pale, is still a fault', async ({ page }) => {
  await show(page, '#000');
  await page.locator('#words').evaluate((words) => (words.style.opacity = '0.4'));
  expect(await faults(page)).toContain('color-contrast');
  await show(page, '#bbb');
  expect(await faults(page)).toContain('color-contrast');
});

test('a dot that pulses for ever has no words, so nothing waits for it', async ({ page }) => {
  await show(page, '#000');
  await fade(page, '#dot', Number.MAX_SAFE_INTEGER);
  await fadesDone(page, 1000);
});

for (const attribute of ['value', 'placeholder'])
  test(`the ${attribute} of a field counts as its words`, async ({ page }) => {
    await show(page, '#000');
    await page.locator('#dot').evaluate((node, name) => {
      const field = document.createElement('input');
      field.setAttribute(name, 'CI field');
      node.append(field);
    }, attribute);
    await fade(page, '#dot', Number.MAX_SAFE_INTEGER);
    await expect(fadesDone(page, 1000)).rejects.toThrow('I "CI field": opacity 0.');
  });

test('a fade that never ends is named', async ({ page }) => {
  await show(page, '#000');
  await fade(page, '#words', Number.MAX_SAFE_INTEGER);
  await expect(fadesDone(page, 1000)).rejects.toThrow(/After 1000 ms the page still fades:\nP "CI words": opacity 0\./);
});
