import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { encounterFixture } from './encounter-fixture';

const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));

/** The top bar of a Reel (D-246) in the production export over labelled HTTP fixtures: Your Universe and Next topic. */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const small = { width: 320, height: 640 };

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

const intents = (commands: { path: string; body: Record<string, unknown> }[]) =>
  commands.filter((call) => call.path === '/v1/experience/navigate').map((call) => call.body['intent']);

test('a Reel on a phone has Your Universe at the left and Next topic at the right, and both work', async ({ page }) => {
  const { commands } = await encounterFixture(page, 'reel', { viewport: phone, series: true });
  await page.route('**/media/gesture-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await page.goto('/explore');
  await expect(page.getByTestId('encounter-reel-caption')).toBeVisible();
  const universe = page.getByRole('button', { name: 'Your Universe' });
  const next = page.getByRole('button', { name: 'Next topic' });
  await expect(universe).toBeVisible();
  await expect(next).toBeVisible();
  // The same places as the Scroll's bar: Universe first, Next last, and the format switch and ••• between them.
  const [u, n, more, reel] = await Promise.all([
    universe.boundingBox(),
    next.boundingBox(),
    page.getByRole('button', { name: 'More options' }).boundingBox(),
    page.getByRole('radio', { name: /^Reel/ }).boundingBox(),
  ]);
  expect(u!.x).toBeLessThan(more!.x);
  expect(n!.x).toBeGreaterThan(reel!.x);
  expect(u!.width).toBeGreaterThanOrEqual(44);
  expect(n!.width).toBeGreaterThanOrEqual(44);
  expect(await audit(page)).toEqual([]);
  await next.click();
  await expect.poll(() => intents(commands).at(-1)).toMatchObject({ mode: 'vertical', direction: 'next' });
  await page.getByRole('button', { name: 'Your Universe' }).click();
  await expect(page).toHaveURL(/\/universe/);
});

test('the Reel top bar fits a 320 px phone without clipping a control', async ({ page }) => {
  await encounterFixture(page, 'reel', { viewport: small });
  await page.route('**/media/gesture-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await page.goto('/explore');
  await expect(page.getByTestId('encounter-reel-caption')).toBeVisible();
  for (const control of [
    page.getByRole('button', { name: 'Your Universe' }),
    page.getByRole('button', { name: 'More options' }),
    page.getByRole('button', { name: 'Next topic' }),
  ]) {
    const box = await control.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(small.width);
  }
});

test('a desktop Reel card has Your Universe beside Previous subject, and Next subject below', async ({ page }) => {
  const { commands } = await encounterFixture(page, 'reel', { viewport: desktop, series: true });
  await page.route('**/media/gesture-fixture', (route) =>
    route.fulfill({ status: 200, contentType: 'video/webm', body: playableVideo }),
  );
  await page.goto('/explore');
  await expect(page.getByTestId('explore-desktop-frame')).toBeVisible();
  const frame = page.getByTestId('explore-desktop-frame');
  // The fixture label is drawn once on the desktop card, not in the top row and again on the caption.
  await expect(page.getByText('Fixture video')).toHaveCount(1);
  const universe = frame.getByRole('button', { name: 'Your Universe' });
  await expect(universe).toBeVisible();
  const [u, previous] = await Promise.all([
    universe.boundingBox(),
    frame.getByRole('button', { name: 'Previous subject' }).boundingBox(),
  ]);
  expect(u!.x).toBeLessThan(previous!.x);
  expect(await audit(page)).toEqual([]);
  await frame.getByRole('button', { name: 'Next subject' }).click();
  await expect.poll(() => intents(commands).at(-1)).toMatchObject({ mode: 'vertical', direction: 'next' });
  await universe.click();
  await expect(page).toHaveURL(/\/universe/);
});
