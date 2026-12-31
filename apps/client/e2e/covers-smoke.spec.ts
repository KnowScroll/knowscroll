import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { signedInAccount } from './account-fixture';
import { encounterFixture, id, type EncounterFixtureOptions } from './encounter-fixture';
import { press, reader, title } from './story-page';

/**
 * Covers in Explore (#747, #752) in the production export over labelled HTTP fixtures (no backend): Explore deals a hand
 * of covers and opens one only when asked, with no switch to turn on. The hands, the covers and the documents are
 * authored in `encounter-fixture.ts`, so this proves what the page does with them, not what the server chooses to deal.
 */

/** Screenshots are written only when `KS_COVERS_SHOTS` names a folder (for the PR; never inside the repository). */
async function shot(page: Page, name: string) {
  const folder = process.env['KS_COVERS_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  // The picture draws in and the reader settles before it is looked at.
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true });
}

const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const small = { width: 320, height: 568 };
const HAND = 3;

type Calls = { path: string; body: Record<string, unknown> }[];
const callsTo = (commands: Calls, path: string) => commands.filter((call) => call.path === path);
const activations = (commands: Calls) => callsTo(commands, '/v1/experience/activate');
const opens = (commands: Calls) => callsTo(commands, '/v1/experience/open');

/** The cover on the screen. The one that comes in beside it, or goes, is `inert`. */
const onScreen = (page: Page, testId: string) => page.locator(`[data-testid="${testId}"]:not([inert] *)`);
const cover = (page: Page) => onScreen(page, 'story-cover');
const coverTitle = (page: Page, n: number) =>
  cover(page).getByRole('heading', { level: 1, name: `CI encounter fixture ${String(n)}` });
/** What a screen reader hears as the covers change; the cover itself has the same title. */
const position = (page: Page, of: number, all = HAND) =>
  page.getByText(new RegExp(`^Cover ${String(of)} of ${String(all)}: CI encounter fixture`));
const readerTitle = (page: Page, n: number) =>
  title(page).and(
    page.getByRole('heading', { level: 1, name: `CI encounter fixture ${String(n)}`, includeHidden: true }),
  );

/** Whether a person pressing the middle of the control would press it, and not the tab bar or a note floating over it. */
const pressable = (control: Locator) =>
  control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top !== null && node.contains(top);
  });

/** Explore up to the first cover and past the first-arrival note. */
async function openCovers(
  page: Page,
  options: {
    readonly preferences?: Record<string, unknown>;
    readonly viewport?: { width: number; height: number };
    readonly fixture?: EncounterFixtureOptions;
  } = {},
) {
  const served = await encounterFixture(page, 'scroll', {
    covers: { hand: HAND },
    viewport: options.viewport ?? phone,
    ...(options.preferences === undefined ? {} : { devicePreferences: options.preferences }),
    ...options.fixture,
  });
  await page.goto('/explore');
  await expect(cover(page)).toBeVisible();
  // A cover names its own moves (the arrows, Read, the strip), so no first-arrival note is laid over Read.
  await expect(page.getByRole('note', { name: 'How to move around' })).toHaveCount(0);
  return served;
}

test('Explore arrives on a cover and opens nothing; it asked for covers', async ({ page }) => {
  const { commands } = await openCovers(page);
  await expect(coverTitle(page, 1)).toBeVisible();
  await expect(position(page, 1)).toBeAttached();
  // Nothing was chosen on this device, and nothing needed to be: covers are how Explore offers a Scroll.
  expect(await page.evaluate(() => window.localStorage.getItem('ks.device.preferences'))).toBeNull();
  await expect(onScreen(page, 'story-picture')).toBeVisible();
  await expect(onScreen(page, 'story-cover-read')).toBeVisible();
  expect(await pressable(onScreen(page, 'story-cover-next'))).toBe(true);
  expect(await pressable(onScreen(page, 'story-cover-read'))).toBe(true);
  // Looking at a cover is not reading: nothing was activated, so nothing was recorded.
  await page.waitForTimeout(500);
  expect(activations(commands)).toHaveLength(0);
  expect(callsTo(commands, '/v1/observations/recording-batch')).toHaveLength(0);
  expect(opens(commands)).toHaveLength(1);
  expect(opens(commands)[0]?.body.capabilities).toMatchObject({
    documentSchemas: expect.arrayContaining(['offer-cover.v3']),
  });
});

test('↓, J and the button turn to the next cover, ↑ and K back; after the last, one more open brings more', async ({
  page,
}) => {
  const { commands } = await openCovers(page);
  await page.keyboard.press('ArrowDown');
  await expect(position(page, 2)).toBeAttached();
  await expect(coverTitle(page, 2)).toBeVisible();
  await onScreen(page, 'story-cover-next').click();
  await expect(position(page, 3)).toBeAttached();
  await expect(coverTitle(page, 3)).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(position(page, 2)).toBeAttached();
  await page.keyboard.press('k');
  await expect(position(page, 1)).toBeAttached();
  await expect(onScreen(page, 'story-cover-previous')).toHaveCount(0);
  await page.keyboard.press('j');
  await expect(position(page, 2)).toBeAttached();
  await onScreen(page, 'story-cover-next').click();
  await expect(position(page, 3)).toBeAttached();
  // Turning through a hand asks for nothing.
  expect(opens(commands)).toHaveLength(1);
  await page.keyboard.press('ArrowDown');
  await expect(coverTitle(page, 4)).toBeVisible();
  await expect(position(page, 4, 2 * HAND)).toBeAttached();
  // More covers are a new open of discovery that resumes the session, and nothing was activated to get there.
  expect(opens(commands)).toHaveLength(2);
  expect(opens(commands)[1]?.body.target).toEqual({ kind: 'discover' });
  expect(activations(commands)).toHaveLength(0);
  await page.keyboard.press('ArrowDown');
  await expect(coverTitle(page, 5)).toBeVisible();
  // The way back up goes on through the covers that were there before (D-541).
  for (const before of [4, 3, 2, 1]) {
    await page.keyboard.press('ArrowUp');
    await expect(coverTitle(page, before)).toBeVisible();
  }
  await expect(onScreen(page, 'story-cover-previous')).toHaveCount(0);
  expect(opens(commands)).toHaveLength(2);
});

test('a cover from before the last ones still opens, and Back returns to it', async ({ page }) => {
  const { commands } = await openCovers(page);
  for (const next of [2, 3, 4]) {
    await page.keyboard.press('ArrowDown');
    await expect(coverTitle(page, next)).toBeVisible();
  }
  for (const before of [3, 2]) {
    await page.keyboard.press('ArrowUp');
    await expect(coverTitle(page, before)).toBeVisible();
  }
  await onScreen(page, 'story-cover-read').click();
  await expect(readerTitle(page, 2)).toBeVisible();
  // Its own offer went with the newer ones, so the Scroll is asked for by name.
  expect(opens(commands).at(-1)?.body.target).toMatchObject({ kind: 'return', assetId: id(301) });
  await page.goBack();
  await expect(coverTitle(page, 2)).toBeVisible();
});

test('Read opens the shown cover with one activation, in the reader; Back returns to that cover and Back again leaves the covers', async ({
  page,
}) => {
  const { commands } = await openCovers(page);
  await page.keyboard.press('ArrowDown');
  await expect(coverTitle(page, 2)).toBeVisible();
  await onScreen(page, 'story-cover-read').click();
  await expect(readerTitle(page, 2)).toBeVisible();
  await expect(reader(page)).toBeVisible();
  await expect(cover(page)).toHaveCount(0);
  expect(activations(commands)).toHaveLength(1);
  expect(activations(commands)[0]?.body.target).toMatchObject({ offerId: id(101) });

  await page.goBack();
  await expect(cover(page)).toBeVisible();
  await expect(coverTitle(page, 2)).toBeVisible();
  await expect(position(page, 2)).toBeAttached();
  // The hand is still the hand: the next cover is the third, and nothing was asked of the server to get here.
  await onScreen(page, 'story-cover-next').click();
  await expect(coverTitle(page, 3)).toBeVisible();
  expect(opens(commands)).toHaveLength(1);
  expect(callsTo(commands, '/v1/experience/navigate')).toHaveLength(0);
  expect(activations(commands)).toHaveLength(1);

  // These covers were the first thing dealt, so there is no entry under them: Back is not Explore's to take and the
  // browser leaves the page.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/explore$/);
  expect(activations(commands)).toHaveLength(1);
});

test('a new topic from a Scroll opened from a cover deals a new hand; its Scroll opens from its cover', async ({
  page,
}) => {
  const { commands } = await openCovers(page);
  await onScreen(page, 'story-cover-read').click();
  await expect(readerTitle(page, 1)).toBeVisible();
  await press(page, 'n');
  await expect(cover(page)).toBeVisible();
  await expect(coverTitle(page, 4)).toBeVisible();
  expect(callsTo(commands, '/v1/experience/navigate')).toHaveLength(1);
  expect(activations(commands)).toHaveLength(1);
  await onScreen(page, 'story-cover-read').click();
  await expect(readerTitle(page, 4)).toBeVisible();
  expect(activations(commands)).toHaveLength(2);
  // Back returns to the cover.
  await page.goBack();
  await expect(coverTitle(page, 4)).toBeVisible();
});

test('the format switch on a Scroll opened from a cover changes format at once: no cover for a move the person names', async ({
  page,
}) => {
  // A series serves each Scroll with its Reel ready, so the switch moves instead of asking for one.
  const { commands } = await openCovers(page, { fixture: { series: true } });
  await onScreen(page, 'story-cover-read').click();
  await expect(readerTitle(page, 1)).toBeVisible();
  await page
    .getByRole('radiogroup', { name: 'Format of this explanation' })
    .first()
    .getByRole('radio', { name: 'Reel', exact: true })
    .click();
  await expect.poll(() => callsTo(commands, '/v1/experience/navigate').length).toBe(1);
  expect(callsTo(commands, '/v1/experience/navigate')[0]?.body.intent).toMatchObject({ mode: 'variant', to: 'reel' });
  await expect.poll(() => activations(commands).length).toBe(2);
  await expect(cover(page)).toHaveCount(0);
});

test('Enter on a cover opens it, and a tap on its title does too', async ({ page }) => {
  const { commands } = await openCovers(page);
  await page.keyboard.press('Enter');
  await expect(readerTitle(page, 1)).toBeVisible();
  expect(activations(commands)).toHaveLength(1);
  await page.goBack();
  await expect(coverTitle(page, 1)).toBeVisible();
  await coverTitle(page, 1).click();
  await expect(readerTitle(page, 1)).toBeVisible();
  // The same offer opened again is a second reading of it, opened by a second ask.
  expect(activations(commands)).toHaveLength(2);
  expect(activations(commands)[1]?.body.target).toMatchObject({ offerId: id(100) });
});

test.describe('a finger', () => {
  test.use({ hasTouch: true });

  test('swiping up on a cover turns to the next, swiping down to the one before; a short drag turns nothing', async ({
    page,
  }) => {
    const { commands } = await openCovers(page);
    const swipe = async (from: number, to: number) => {
      const box = await cover(page).boundingBox();
      if (!box) throw new Error('the cover is on the page');
      const x = box.x + box.width / 2;
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: box.y + from }] });
      for (let step = 1; step <= 6; step += 1)
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: box.y + from + ((to - from) * step) / 6 }],
        });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    };
    await swipe(120, 150);
    await page.waitForTimeout(300);
    await expect(position(page, 1)).toBeAttached();
    await swipe(560, 300);
    await expect(position(page, 2)).toBeAttached();
    await expect(coverTitle(page, 2)).toBeVisible();
    await swipe(300, 560);
    await expect(position(page, 1)).toBeAttached();
    expect(activations(commands)).toHaveLength(0);
  });
});

test('there is no switch for covers on the Accessibility screen', async ({ page }) => {
  await signedInAccount(page);
  await page.setViewportSize(phone);
  await page.goto('/account/accessibility');
  await expect(page.getByRole('switch', { name: 'Start Reels with sound' })).toBeVisible();
  await expect(page.getByRole('switch', { name: /covers/i })).toHaveCount(0);
  await expect(page.getByText('Show Scrolls as covers')).toHaveCount(0);
  await shot(page, 'accessibility-no-switch-phone-dark');
});

test('an offer without a cover opens on arrival', async ({ page }) => {
  // The server sends no cover for a Scroll it cannot make one for: the page has nothing to show, so the Scroll opens and one activates.
  const { commands } = await encounterFixture(page, 'scroll', {
    covers: { absent: true },
  });
  await page.goto('/explore');
  await expect(readerTitle(page, 1)).toBeVisible();
  await expect(cover(page)).toHaveCount(0);
  expect(activations(commands)).toHaveLength(1);
});

test('a hand of Reels plays as before', async ({ page }) => {
  const { commands } = await encounterFixture(page, 'reel', { covers: { hand: HAND } });
  await page.route('**/media/gesture-fixture', (route) =>
    route.fulfill({ status: 404, body: 'CI fixture only: no decoded playback claimed' }),
  );
  await page.goto('/explore');
  await expect(page.getByTestId('reel-navigation-stage')).toBeVisible();
  await expect(cover(page)).toHaveCount(0);
  expect(activations(commands)).toHaveLength(1);
});

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => `${node.target.join(' ')} ${node.html.slice(0, 120)}`).join(' | ')}`,
    );
}

for (const [label, viewport] of [
  ['390x844', phone],
  ['1440x900', desktop],
] as const) {
  for (const appearance of ['light', 'dark'] as const) {
    test(`the cover feed has no serious accessibility violations in ${appearance} at ${label}`, async ({ page }) => {
      await openCovers(page, { viewport, preferences: { appearance } });
      await expect(onScreen(page, 'story-picture')).toHaveAttribute('data-ready', 'true');
      // The picture draws in as the cover arrives; axe would read it half drawn.
      await page.waitForTimeout(600);
      expect(await seriousViolations(page)).toEqual([]);
      await page.keyboard.press('ArrowDown');
      await expect(position(page, 2)).toBeAttached();
      await page.waitForTimeout(600);
      expect(await seriousViolations(page)).toEqual([]);
    });
  }
}

for (const [label, viewport, text] of [
  ['390x844', phone, 'device'],
  ['1440x900', desktop, 'device'],
  ['320x568-largest', small, 'largest'],
] as const) {
  for (const appearance of ['light', 'dark'] as const) {
    test(`Explore arrives on a cover and Read opens the Scroll, in ${appearance} at ${label}`, async ({ page }) => {
      await openCovers(page, { viewport, preferences: { appearance, textSize: text } });
      await expect(coverTitle(page, 1)).toBeVisible();
      await shot(page, `cover-${label}-${appearance}`);
      await onScreen(page, 'story-cover-read').click();
      await expect(readerTitle(page, 1)).toBeVisible();
      await expect(reader(page)).toBeVisible();
      await expect(cover(page)).toHaveCount(0);
      await shot(page, `reader-${label}-${appearance}`);
    });
  }
}

test('at 320 by 568 with the largest text the Read button and the next cover are reachable and nothing is clipped across', async ({
  page,
}) => {
  await openCovers(page, { viewport: small, preferences: { textSize: 'largest' } });
  // The cover settles: it does not measure and move again and again.
  const settled = async () => {
    const tops: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      tops.push(Math.round((await onScreen(page, 'story-cover-read').boundingBox())?.y ?? -1));
      await page.waitForTimeout(100);
    }
    return new Set(tops).size;
  };
  expect(await settled()).toBe(1);
  const read = onScreen(page, 'story-cover-read');
  const down = onScreen(page, 'story-cover-next');
  for (const control of [read, down]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    if (!box) throw new Error('the control is on the page');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(small.width);
    expect(await pressable(control)).toBe(true);
  }
  // Nothing sticks out to the side: not the page, and not the cover's own column.
  const across = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - window.innerWidth,
    cover: (() => {
      const node = document.querySelector('[data-testid="story-cover"]');
      const scroller = node?.querySelector('div');
      return Math.max(
        (node?.scrollWidth ?? 0) - (node?.clientWidth ?? 0),
        (scroller?.scrollWidth ?? 0) - (scroller?.clientWidth ?? 0),
      );
    })(),
  }));
  expect(across.page).toBeLessThanOrEqual(0);
  expect(across.cover).toBeLessThanOrEqual(0);
  // The Read button is a real way in even here.
  await read.click();
  await expect(readerTitle(page, 1)).toBeVisible();
});
