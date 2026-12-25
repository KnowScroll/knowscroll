import { expect, test } from '@playwright/test';

/**
 * The first paint waits for the app's three families (`theme/fonts.ts`), so the web downloads them as WOFF2
 * (`theme/app-font-files.web.ts`); the TTF files are for phones. Over the production export.
 */

const families = ['BricolageGrotesque', 'InstrumentSans', 'DMMono'];

test('the app draws its three families from WOFF2 and downloads no TTF', async ({ page }) => {
  const fonts: { readonly name: string; readonly type: string }[] = [];
  page.on('response', (response) => {
    const name = new URL(response.url()).pathname.split('/').at(-1) ?? '';
    if (/\.(woff2|ttf)$/.test(name)) fonts.push({ name, type: response.headers()['content-type'] ?? '' });
  });
  await page.goto('/welcome');
  await expect(page.getByRole('main').first()).toBeVisible();

  const drawn = () =>
    page.evaluate(() =>
      [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('"', '')),
    );
  await expect.poll(drawn).toEqual(expect.arrayContaining(families));
  for (const family of families) {
    const file = fonts.find(({ name }) => name.startsWith(`${family}.`));
    expect(file?.name).toMatch(/\.woff2$/);
    expect(file?.type).toBe('font/woff2');
  }
  expect(fonts.filter(({ name }) => name.endsWith('.ttf'))).toEqual([]);
});
