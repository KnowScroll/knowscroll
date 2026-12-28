import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import seasons from '@knowscroll/scroll-model/fixtures/seasons-stage-ci.json';
import { signedInAccount } from './account-fixture';
import { encounterFixture, readCover } from './encounter-fixture';
import { roomFixture } from './rooms-fixture';
import { openPair, pairWorld } from './talk-pair-fixture';
import { openParty } from './thread-party-fixture';
import { whatIfWorld } from './thread-whatif-fixture';

/**
 * Appearance (#666) in the production export over labelled HTTP fixtures (no backend): Light or Dark is found from
 * Account, applies to the whole page at once, survives a reload, carries an earlier Talk choice (D-151) over, and reads
 * cleanly in a conversation, a thread, a room and the Scroll reader in both. Screenshots are written only when
 * `KS_APPEARANCE_SHOTS` names a folder (for the PR; never inside the repository).
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const KEY = 'ks.device.preferences';
const SKY = 'rgb(2, 3, 8)';
const PAPER = 'rgb(255, 251, 240)';
/** The middle of the Daylight sky, flat behind the drawn one (D-503). */
const DAYLIGHT = 'rgb(216, 229, 255)';
/** Folio's page ground in each appearance (D-424). */
const FOLIO_GROUND = { light: 'rgb(255, 251, 240)', dark: 'rgb(23, 21, 15)' } as const;

async function shot(page: Page, name: string) {
  const folder = process.env['KS_APPEARANCE_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes
        .slice(0, 4)
        .map(
          (node) => `${node.target.join(' ')} ${node.html.slice(0, 140)} ${node.failureSummary?.slice(0, 160) ?? ''}`,
        ),
    }));
}

/** What this device has kept, before the app reads it (an install from before #666, or a fresh one). */
async function kept(page: Page, preferences: Record<string, unknown> | undefined) {
  if (preferences === undefined) return;
  await page.addInitScript(
    ([key, value]) => {
      // Only on the first load, so a reload reads what the app itself wrote.
      if (window.sessionStorage.getItem('ks-e2e-seeded') === null) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.setItem('ks-e2e-seeded', '1');
      }
    },
    [KEY, JSON.stringify(preferences)] as const,
  );
}

const appearanceOf = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-ks-appearance'));
const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null, KEY);
/**
 * A control pinned to Light would draw its ring in Light's cobalt on a Dark ground (under 3:1): printed surfaces hold
 * controls, they are never the focusable element themselves.
 */
const printedFocusables = (page: Page) => page.locator('[data-ks-focus][data-ks-appearance]').count();
const pageGround = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('Appearance is found from Account, applies to the whole page at once and survives a reload', async ({ page }) => {
  await signedInAccount(page);
  await page.setViewportSize(phone);
  await page.goto('/account');
  // A fresh install is Dark.
  await expect.poll(() => appearanceOf(page)).toBe('dark');
  await expect.poll(() => pageGround(page)).toBe(SKY);
  const row = page.getByRole('link', { name: 'Appearance' });
  await expect(row).toContainText('Light or dark · Dark');
  await shot(page, 'account-phone-dark');
  await row.click();
  await expect(page).toHaveURL(/\/account\/appearance$/);
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await shot(page, 'appearance-phone-dark');

  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
  // At once: the page's own ground changes with no navigation.
  await expect.poll(() => appearanceOf(page)).toBe('light');
  await expect.poll(() => pageGround(page)).toBe(PAPER);
  expect(await stored(page)).toMatchObject({ appearance: 'light' });
  expect(await stored(page)).not.toHaveProperty('talkTheme');
  await shot(page, 'appearance-phone-light');

  await page.reload();
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
  await expect.poll(() => appearanceOf(page)).toBe('light');
  expect(await seriousViolations(page)).toEqual([]);

  // By keyboard: the ring is cobalt on Light; choosing Dark turns it yellow on the sky, at once.
  await page.getByRole('radio', { name: 'Light' }).click();
  await page.keyboard.press('Tab');
  const dark = page.getByRole('radio', { name: 'Dark' });
  await expect(dark).toBeFocused();
  await expect(dark).toHaveCSS('outline-color', 'rgb(44, 70, 232)');
  await page.keyboard.press('Enter');
  await expect(dark).toBeChecked();
  await expect.poll(() => appearanceOf(page)).toBe('dark');
  await expect(dark).toHaveCSS('outline-color', 'rgb(255, 228, 77)');
  expect(await seriousViolations(page)).toEqual([]);
  await shot(page, 'appearance-phone-dark-focus');
});

for (const [earlier, appearance] of [
  ['paper', 'light'],
  ['sky', 'dark'],
] as const)
  test(`an earlier Talk choice of ${earlier} opens as ${appearance} and leaves one theme preference`, async ({
    page,
  }) => {
    await kept(page, {
      motion: 'reduce',
      textSize: 'larger',
      reelSound: false,
      readyNotices: true,
      talkTheme: earlier,
    });
    await signedInAccount(page);
    await page.setViewportSize(desktop);
    await page.goto('/account/appearance');
    await expect(page.getByRole('radio', { name: appearance === 'light' ? 'Light' : 'Dark' })).toBeChecked();
    expect(await appearanceOf(page)).toBe(appearance);
    // Rewritten once in today's shape: the other choices are kept and no Talk-only theme is left behind.
    await expect
      .poll(() => stored(page))
      .toEqual({
        motion: 'reduce',
        textSize: 'larger',
        reelSound: false,
        readyNotices: true,
        appearance,
        chatBanners: true,
        inviteBanners: true,
        chatListHidden: false,
        movingEmoji: true,
        emojiTone: 0,
        lastEmoji: [],
        universeTrial: false,
        universeFrameRate: false,
        keepControls: false,
      });
    await page.reload();
    await expect.poll(() => appearanceOf(page)).toBe(appearance);
  });

test('the covers trial choice an earlier version stored is dropped the next time preferences are written', async ({
  page,
}) => {
  await kept(page, {
    motion: 'reduce',
    textSize: 'larger',
    reelSound: true,
    readyNotices: true,
    appearance: 'light',
    coversInExplore: true,
  });
  await signedInAccount(page);
  await page.goto('/account/accessibility');
  await expect(page.getByRole('switch', { name: 'Start Reels with sound' })).toBeVisible();
  await page.getByRole('switch', { name: 'Start Reels with sound' }).click();
  await expect
    .poll(() => stored(page))
    .toEqual({
      motion: 'reduce',
      textSize: 'larger',
      reelSound: false,
      readyNotices: true,
      appearance: 'light',
      chatBanners: true,
      inviteBanners: true,
      chatListHidden: false,
      movingEmoji: true,
      emojiTone: 0,
      lastEmoji: [],
      universeTrial: false,
      universeFrameRate: false,
      keepControls: false,
    });
});

for (const viewport of [phone, desktop])
  for (const appearance of ['dark', 'light'] as const) {
    const size = viewport === phone ? 'phone' : 'desktop';

    test(`Appearance and Settings read cleanly in ${appearance} at ${size}`, async ({ page }) => {
      await kept(page, { appearance });
      await signedInAccount(page);
      await page.setViewportSize(viewport);
      await page.goto('/account/appearance');
      await expect(page.getByRole('radio', { name: appearance === 'light' ? 'Light' : 'Dark' })).toBeChecked();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `appearance-${size}-${appearance}`);
      await page.goto('/account/accessibility');
      await page.getByRole('radio', { name: 'Largest' }).click();
      await expect(page.getByRole('radio', { name: 'Largest' })).toBeChecked();
      expect(await seriousViolations(page)).toEqual([]);
      await shot(page, `accessibility-largest-${size}-${appearance}`);
    });

    test(`a conversation follows ${appearance} at ${size}`, async ({ page }) => {
      await kept(page, { appearance });
      const world = pairWorld();
      world.say('ravi', 'part 1 dekha?', { minutesAgo: 30 });
      world.say('asha', 'haan, moon ka bulge samajh aaya', { minutesAgo: 20 });
      await openPair(page, world, 'asha', viewport);
      // The first is the page's own; a desktop's rail draws a plain strip of the same sky.
      await expect(page.getByTestId('talk-ground').first()).toHaveCSS(
        'background-color',
        appearance === 'dark' ? SKY : DAYLIGHT,
      );
      expect(await seriousViolations(page)).toEqual([]);
      expect(await printedFocusables(page)).toBe(0);
      await shot(page, `conversation-${size}-${appearance}`);
    });

    test(`a thread follows ${appearance} at ${size}`, async ({ page }) => {
      await kept(page, { appearance });
      const world = whatIfWorld();
      await openParty(page, world, 'asha', viewport);
      await expect(page.getByRole('heading', { level: 1, name: 'CI series' })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      expect(await printedFocusables(page)).toBe(0);
      await shot(page, `thread-${size}-${appearance}`);
    });

    test(`a room follows ${appearance} at ${size}`, async ({ page }) => {
      await kept(page, { appearance });
      const { address } = await roomFixture(page, viewport, { others: 2, lastMessageMinutesAgo: 30, noticeSeen: true });
      await page.goto(address);
      await expect(page.getByRole('textbox', { name: 'Message # general' })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      expect(await printedFocusables(page)).toBe(0);
      await shot(page, `room-${size}-${appearance}`);
    });

    test(`the Scroll reader follows ${appearance} at ${size}`, async ({ page }) => {
      await kept(page, { appearance });
      await encounterFixture(page, 'scroll', {
        series: true,
        viewport,
        scrollDocument: seasons as unknown as Record<string, unknown>,
      });
      await page.goto('/explore');
      await readCover(page);
      await expect(
        page.getByTestId('reader-top-title').getByRole('heading', { level: 1, name: 'CI encounter fixture 1' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Got it' }).click();
      expect(await seriousViolations(page)).toEqual([]);
      expect(await printedFocusables(page)).toBe(0);
      await shot(page, `reader-${size}-${appearance}`);
    });
  }

/** The colour a person sees at the middle of the window: the first one there that is not see-through. */
const seenInTheMiddle = (page: Page) =>
  page.evaluate(() =>
    document
      .elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2)
      .map((element) => getComputedStyle(element).backgroundColor)
      .find((colour) => colour !== 'rgba(0, 0, 0, 0)'),
  );

for (const [appearance, ground] of [
  ['dark', SKY],
  ['light', PAPER],
] as const)
  test(`while a page’s code is still on its way, the empty page has the app’s own colour (${appearance})`, async ({
    page,
  }) => {
    await kept(page, { appearance });
    const world = pairWorld();
    world.say('ravi', 'are you there?');
    await openPair(page, world, 'asha', phone, '/conversations');
    // The chat's own file, which the web build asks for the first time somebody opens a chat.
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    let asked = false;
    await page.route(/conversationId[^/]*\.js/, async (route) => {
      asked = true;
      await held;
      await route.fallback();
    });
    await page.getByRole('link', { name: /^Ravi fixture/ }).click();
    await expect(page).toHaveURL(/\/conversations\/[0-9a-f-]{36}/);
    await expect.poll(() => asked).toBe(true);
    await expect.poll(() => seenInTheMiddle(page)).toBe(ground);
    arrive();
    await expect(page.getByRole('textbox', { name: 'Message Ravi fixture' })).toBeVisible();
  });

test('switching halfway through a Scroll repaints the reader and keeps its place', async ({ page }) => {
  await kept(page, { appearance: 'dark' });
  const served = await encounterFixture(page, 'scroll', {
    series: true,
    viewport: desktop,
    scrollDocument: seasons as unknown as Record<string, unknown>,
  });
  await page.goto('/explore');
  await readCover(page);
  await expect(
    page.getByTestId('reader-top-title').getByRole('heading', { level: 1, name: 'CI encounter fixture 1' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  const folio = page.getByTestId('folio-page');
  const scroller = page.getByTestId('folio-scroller');
  await expect(folio).toHaveCSS('background-color', FOLIO_GROUND.dark);
  // Partway: a read stop well into the essay brought to the top of the reading band (42 % down the screen). Where a
  // reader is is the stop being read, which Share a moment quotes. (Half the essay's height used to land on a read stop;
  // with held beats spaced like the rest, #769, it lands on a call, which is never a moment.)
  await scroller.evaluate((node) => {
    const stop = node.querySelector('[data-ks-stop="steeper-light"]');
    if (stop === null) throw new Error('no stop steeper-light');
    const band = Math.round(node.clientHeight * 0.42);
    node.scrollTop += stop.getBoundingClientRect().top - node.getBoundingClientRect().top - band + 1;
  });
  const stopBeingRead = async () => {
    await page.getByRole('group', { name: 'Scroll reader' }).focus();
    await page.keyboard.press('h');
    const quote = await page.getByTestId('moment-quote').innerText();
    // Its own Close: an Escape pressed before the sheet has taken focus goes to the reader instead.
    const sheet = page.getByRole('dialog', { name: 'Share a moment' });
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    return quote;
  };
  // Past the opening stop, so keeping the place is more than opening at the start. The reader learns its place from
  // the scroll a moment after it, so ask until it has (asking at once flaked on CI with the opening stop).
  await expect.poll(stopBeingRead).not.toContain('It leans.');
  const before = await stopBeingRead();
  await shot(page, 'reader-switch-before-dark');
  const commandsBefore = served.commands.length;

  // To Appearance the way a person goes, and back.
  await page.getByRole('link', { name: 'Account and settings' }).click();
  await page.getByRole('link', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect.poll(() => appearanceOf(page)).toBe('light');
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/explore$/);

  // The same page, now in Light, where it was.
  await expect(folio).toHaveCSS('background-color', FOLIO_GROUND.light);
  expect(await scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await expect.poll(stopBeingRead).toBe(before);
  expect(await appearanceOf(page)).toBe('light');
  // Nothing about the encounter was done again: no new open, activation or navigation (a read may refresh).
  const after = served.commands.slice(commandsBefore).map((command) => command.path);
  expect(after.filter((path) => /\/(encounter|experience|play)\//.test(path) && !path.endsWith('/read'))).toEqual([]);
  expect(await seriousViolations(page)).toEqual([]);
  await shot(page, 'reader-switch-after-light');
});
