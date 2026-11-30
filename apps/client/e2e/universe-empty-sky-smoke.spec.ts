import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fixtureAccount } from '../features/universe/universe.fixture';
import { openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * The empty universe in the Universe's new look (#811, Round 7.3), in a real browser with a real WebGL 2 context over
 * authored HTTP fixtures: an account that has read nothing sees the voyage's own sky with a sleeping core and three
 * sparks, two quiet sentences, no search, no Lately and no list; a spark opens a sheet whose one button goes to Explore;
 * and looking sends only reads. With the switch off the empty screen is the one it always was.
 */

const stageOf = (page: Page) => page.getByTestId('voyage-stage');
const SPARK_LINE = 'An invitation, not something you have. Opening it is how your universe begins.';

/** What a person using a screen reader or a keyboard could be left with: serious or critical findings only. */
async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

/** The empty sky is up: the voyage's stage with its sparks, and none of what the plain empty screen has. */
async function skyIsUp(page: Page): Promise<void> {
  await expect(stageOf(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'A spark', exact: true })).toHaveCount(3, { timeout: 60_000 });
}

test('while dust gathers the core stirs, and a tap on it says the dust’s own sentence', async ({ page }) => {
  test.setTimeout(180_000);
  const paths: string[] = [];
  await openVoyage(page, paths, { empty: true, dust: 1 });
  await skyIsUp(page);
  await expect(page.getByTestId('universe-empty-dust')).toHaveCount(1);
  await expect(page.getByTestId('universe-empty-dust')).toHaveAttribute('aria-hidden', 'true');
  await page.waitForTimeout(1500);
  await shot(page, 'empty-sky-dust');
  // The dust is the stage's own named button, under the core, which takes no touch.
  const core = await page.getByTestId('universe-empty-core').boundingBox();
  expect(core).not.toBeNull();
  await page.mouse.click(core!.x + core!.width / 2, core!.y + core!.height / 2);
  await expect(page.getByTestId('universe-dust-note')).toBeVisible();
  await expect(page.getByText('Your universe starts quiet.', { exact: true })).toHaveCount(0);
  await shot(page, 'empty-sky-dust-note');
  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
});

for (const [name, size] of [
  ['a phone', { width: 390, height: 844 }],
  ['a short phone', { width: 375, height: 667 }],
  ['a desktop', { width: 1440, height: 900 }],
] as const) {
  test.describe(`on ${name}`, () => {
    test('draws the sky with a sleeping core, three sparks and the two quiet sentences, and offers no search, Lately or list', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const paths: string[] = [];
      // The voyage's driver has never run with no system before: it must not throw.
      const thrown: string[] = [];
      page.on('pageerror', (error) => thrown.push(error.message));
      await openVoyage(page, paths, { empty: true, size });
      await skyIsUp(page);
      await expect(page.getByTestId('universe-simple')).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1, name: 'Your universe', exact: true })).toBeVisible();
      await expect(page.getByText('Your universe starts quiet.', { exact: true })).toBeVisible();
      await expect(page.getByText('It takes shape from what you watch and read.', { exact: true })).toBeVisible();
      // The nudge to the sparks is here; "Something is stirring" and the plain screen's button are not.
      await expect(page.getByText('Three sparks are drifting nearby: tap one.', { exact: true })).toBeVisible();
      await expect(page.getByText(/something is stirring/i)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Go to Explore' })).toHaveCount(0);
      // The core: a picture. No name, no count, no button, out of reach of assistive technology.
      const core = page.getByTestId('universe-empty-core');
      await expect(core).toHaveCount(1);
      await expect(core).toHaveAttribute('aria-hidden', 'true');
      expect(await core.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
      await expect(page.getByRole('button', { name: /core/i })).toHaveCount(0);
      // No search, no Lately, no list view, no Browse.
      for (const absent of ['Search your universe', 'Lately', 'List view', 'Browse'])
        await expect(page.getByRole('button', { name: absent })).toHaveCount(0);
      // The rail lists the whole universe and, as it always does, other universes: no star, planet or ground.
      await expect(page.getByTestId('voyage-rail-universe')).toBeVisible();
      for (const gone of ['star', 'planet', 'ground'])
        await expect(page.getByTestId(`voyage-rail-${gone}`)).toHaveCount(0);
      // Looking sends reads only: an empty geography, the sky, the dust and the rooms, never a write.
      await page.waitForTimeout(1500);
      expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
      expect(thrown).toEqual([]);
      await shot(page, `empty-sky-${String(size.width)}`);
    });

    test('opens a sheet on a spark, and Open goes to Explore without a request of its own', async ({ page }) => {
      test.setTimeout(180_000);
      const paths: string[] = [];
      await openVoyage(page, paths, { empty: true, size });
      await skyIsUp(page);
      const sparks = page.getByRole('button', { name: 'A spark', exact: true });
      // A spark drifts a few points a second, so a tap lands where the spark is now, as a finger does.
      const tap = async (index: number) => {
        const box = (await sparks.nth(index).boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      await tap(1);
      const sheet = page.getByRole('dialog', { name: 'A spark', exact: true });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText('A spark', { exact: true })).toBeVisible();
      await expect(sheet.getByText(SPARK_LINE, { exact: true })).toBeVisible();
      await expect(sheet.getByRole('button', { name: 'Open', exact: true })).toBeVisible();
      // The sheet is where the words were: those sentences go while it is open.
      await expect(page.getByText('Your universe starts quiet.', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Three sparks are drifting nearby: tap one.', { exact: true })).toHaveCount(0);
      await shot(page, `empty-sky-sheet-${String(size.width)}`);
      // Nothing has been sent before Open, and the sheet writes nothing.
      await page.waitForTimeout(500);
      expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
      // Escape puts it away and the keyboard goes back to the spark that opened it.
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(page.getByText('Your universe starts quiet.', { exact: true })).toBeVisible();
      await expect(sparks.nth(1)).toBeFocused();
      // Open goes to Explore: the page after it is Explore's, whose own requests are Explore's to make.
      await tap(1);
      await expect(sheet).toBeVisible();
      await page.route('**/v1/**', (route) => route.abort());
      const before = paths.length;
      await sheet.getByRole('button', { name: 'Open', exact: true }).click();
      await expect(page).toHaveURL(/\/explore$/);
      expect(paths.slice(0, before).filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
    });

    test('has nothing serious for a screen reader, with the sheet shut and open', async ({ page }) => {
      test.setTimeout(180_000);
      await openVoyage(page, [], { empty: true, size });
      await skyIsUp(page);
      expect(await seriousViolations(page)).toEqual([]);
      const box = (await page.getByRole('button', { name: 'A spark', exact: true }).first().boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole('dialog', { name: 'A spark', exact: true })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });
  });
}

test('under reduced motion the sparks stand still: a still frame', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { empty: true, calm: true });
  await skyIsUp(page);
  const spark = page.getByRole('button', { name: 'A spark', exact: true }).first();
  const first = await spark.boundingBox();
  await page.waitForTimeout(2500);
  expect(await spark.boundingBox()).toEqual(first);
  // It is still a button: a tap opens the sheet, with no flight and no veil.
  await spark.click();
  await expect(page.getByRole('dialog', { name: 'A spark', exact: true })).toBeVisible();
  await shot(page, 'empty-sky-reduced-motion');
});

test('past the rim, among other universes, the core and sparks are not there, and they come back with the whole universe', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { empty: true, calm: true });
  // The friends past the rim are the Friends list's own read: an account with no friends yet, answered empty.
  await page.route('**/v1/social/**', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    return route.fulfill({
      json: {
        version: 'friend-pages.v2',
        requestId: body['requestId'],
        scope: { accountId: fixtureAccount.accountId, privacyEpoch: fixtureAccount.privacyEpoch },
        filter: body['filter'],
        snapshotRevision: 1,
        items: [],
      },
    });
  });
  await skyIsUp(page);
  await page.getByRole('button', { name: 'Go to Other universes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'A spark', exact: true })).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('universe-empty-core')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go to Universe', exact: true }).click();
  await expect(page.getByRole('button', { name: 'A spark', exact: true })).toHaveCount(3, { timeout: 30_000 });
});

test('drifts when motion is welcome: a spark is not at the same place a few seconds later', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { empty: true });
  await skyIsUp(page);
  const spark = page.getByRole('button', { name: 'A spark', exact: true }).first();
  const first = await spark.boundingBox();
  await page.waitForTimeout(3000);
  const later = await spark.boundingBox();
  expect(Math.hypot((later?.x ?? 0) - (first?.x ?? 0), (later?.y ?? 0) - (first?.y ?? 0))).toBeGreaterThan(0.5);
});

test('with the switch off the empty universe is the plain screen it always was', async ({ page }) => {
  test.setTimeout(180_000);
  const paths: string[] = [];
  await openVoyage(page, paths, { empty: true, trial: false });
  await expect(page.getByText('Your universe starts quiet.', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('It takes shape from what you watch and read.', { exact: true })).toBeVisible();
  const explore = page.getByRole('link', { name: 'Go to Explore' });
  await expect(explore).toHaveAttribute('href', '/explore');
  await expect(page.getByTestId('voyage-stage')).toHaveCount(0);
  await expect(page.getByTestId('universe-empty-sky')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'A spark', exact: true })).toHaveCount(0);
  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
});
