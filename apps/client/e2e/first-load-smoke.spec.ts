import { gzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import homepage from '@knowscroll/scroll-model/fixtures/homepage.json';
import { signedInAccount } from './account-fixture';
import { encounterFixture, id } from './encounter-fixture';

/**
 * The web app's first download (`app.json`, granular chunking; `platform/screen-preload.web.ts`): a page asks for the code
 * of the screen it draws, the other screens are fetched once it is drawn, and a screen whose code does not arrive says so
 * with a way to try again. Over the production export, with authored HTTP fixtures.
 */

/** What a screen's code is known by: a string only its modules hold, which minification keeps. */
const elsewhere = {
  'the Universe': 'universe-globe-layer',
  "a friend's Universe": 'visit-crossing-skip',
  rooms: 'room-welcome',
  'the chat composer': 'composer-plus',
  'a thread': 'thread-player',
  friends: '@their.handle',
  'account deletion': 'I understand this cannot be undone',
} as const;
/**
 * What draws the picture of a Scroll (`packages/scroll-stage`), known in the same way: by the dark side of a red thread, a colour of
 * `pen/tinted.ts` that nothing else has. It is large, and no other screen needs it.
 */
const DRAWINGS = '#8C2718';
/** The second file of drawings, by the name of its list. */
const OBJECTS = 'OBJECT_ART';
/** Zod's error texts in another language than English: here the Dutch ones. */
const OTHER_LANGUAGES = 'Ongeldige invoer';

/**
 * How much code Explore may bring, packed, when its first picture shows no object. It was 1,074 KB before the Scrolls were drawn and 1,068 KB
 * when this was written (30 December 2026). The limit lies under what it would be with the objects (53 KB) or with Zod's languages (40 KB).
 */
const MOST_EXPLORE_KB = 1_100;

/** The scripts the page has asked for, as text; `names()` says which of the screens above they hold. */
function downloads(page: Page) {
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/_expo/')) scripts.push(response.text().catch(() => ''));
  });
  const text = async () => (await Promise.all(scripts)).join('\n');
  return {
    text,
    packedKB: async () =>
      (await Promise.all(scripts)).reduce((sum, script) => sum + gzipSync(script).length, 0) / 1_024,
    async names(): Promise<string[]> {
      const code = await text();
      return Object.entries(elsewhere)
        .filter(([, mark]) => code.includes(mark))
        .map(([screen]) => screen);
    },
  };
}

/** A browser that asks to save data is fetched nothing ahead, so only what the page itself needs arrives. */
const savingData = (page: Page) =>
  page.addInitScript(() =>
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }),
  );

const signedOut = (page: Page) =>
  page.route('**/auth/session', (route) => route.fulfill({ status: 401, json: { code: 'unauthorized' } }));

const firstPages = [
  { path: '/welcome', open: signedOut, drawn: (page: Page) => page.getByText('Continue with email') },
  {
    path: '/explore',
    open: (page: Page) => encounterFixture(page, 'scroll'),
    drawn: (page: Page) => page.getByTestId('story-cover-read'),
  },
];

for (const first of firstPages) {
  test(`the first download of ${first.path} holds no other screen`, async ({ page }) => {
    const code = downloads(page);
    await savingData(page);
    await first.open(page);
    await page.goto(first.path);
    await expect(first.drawn(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await code.names()).toEqual([]);
  });
}

test('the first download of Explore stays small', async ({ page }) => {
  const code = downloads(page);
  await savingData(page);
  await encounterFixture(page, 'scroll');
  await page.goto('/explore');
  await expect(page.getByTestId('story-picture').first()).toHaveAttribute('data-ready', 'true');
  await page.waitForLoadState('networkidle');
  const text = await code.text();
  expect(text).toContain('Invalid input');
  expect(text).not.toContain(OTHER_LANGUAGES);
  expect(text).not.toContain(OBJECTS);
  expect(await code.packedKB()).toBeLessThan(MOST_EXPLORE_KB);
});

test('the other screens are fetched once the first one is drawn', async ({ page }) => {
  const code = downloads(page);
  await signedOut(page);
  await page.goto('/welcome');
  await expect(page.getByText('Continue with email')).toBeVisible();
  // This is also the proof that every mark above is real: a mark that names nothing would pass the tests before it.
  await expect.poll(() => code.names(), { timeout: 30_000 }).toEqual(Object.keys(elsewhere));
});

test('a page without a Scroll never fetches what draws one, and a cover does', async ({ page }) => {
  const code = downloads(page);
  await encounterFixture(page, 'reel');
  await page.goto('/explore');
  await expect(page.getByTestId('encounter-explore')).toBeVisible();
  // Every other screen has been fetched ahead, so what is absent now is absent because nothing asked for it.
  await expect.poll(() => code.names(), { timeout: 30_000 }).toEqual(Object.keys(elsewhere));
  expect(await code.text()).not.toContain(DRAWINGS);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await encounterFixture(page, 'scroll');
  await page.goto('/explore');
  await expect(page.getByTestId('story-cover-read')).toBeVisible();
  await expect.poll(() => code.text()).toContain(DRAWINGS);
  expect(await code.text()).not.toContain(OBJECTS);
});

/** Answers for the file with the objects as the test says, and for every other file as the server does. */
async function objectsFile(page: Page, answer: () => 'lost' | Promise<void>) {
  await page.route('**/_expo/**', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes(OBJECTS)) return route.fulfill({ response });
    const said = answer();
    if (said === 'lost') return route.fulfill({ status: 404 });
    await said;
    return route.fulfill({ response });
  });
}

test('a picture that shows an object waits for its drawing, and the words do not', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  let asked = 0;
  const code = downloads(page);
  await encounterFixture(page, 'scroll', { scrollDocument: homepage });
  await objectsFile(page, () => {
    asked += 1;
    return held;
  });
  await page.goto('/explore');
  await expect(page.getByTestId('story-title')).toBeVisible();
  await expect.poll(() => asked).toBe(1);
  await expect.poll(() => code.text()).toContain(DRAWINGS);
  const picture = page.getByTestId('story-picture').first();
  await expect(picture).not.toHaveAttribute('data-ready');
  arrive();
  await expect(picture).toHaveAttribute('data-ready', 'true');
});

test('objects whose drawings do not arrive end as the other drawings do: it says so and loads the page again', async ({
  page,
}) => {
  await page.clock.install();
  let lost = true;
  await encounterFixture(page, 'scroll', { scrollDocument: homepage });
  await objectsFile(page, () => (lost ? 'lost' : Promise.resolve()));
  await page.goto('/explore');
  const missing = page.getByText("The picture didn't load.");
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(missing).toBeVisible({ timeout: 200 });
  }).toPass();
  const picture = page.getByTestId('story-picture').first();
  await expect(picture).not.toHaveAttribute('data-ready');
  lost = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(picture).toHaveAttribute('data-ready', 'true');
  await expect(missing).toHaveCount(0);
});

test('what draws a Scroll comes while the Scroll itself is still on its way', async ({ page }) => {
  const code = downloads(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await encounterFixture(page, 'scroll', { direct: { parts: 1 } });
  await page.route('**/v1/experience/open', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(`/scroll/${id(300)}`);
  await expect.poll(() => code.text()).toContain(DRAWINGS);
  await expect(page.getByTestId('story-title')).toHaveCount(0);
  answer();
  await expect(page.getByTestId('story-title')).toBeVisible();
});

test('a Scroll whose drawings do not arrive can be read, says so, and has them when the page is loaded again', async ({
  page,
}) => {
  await page.clock.install();
  let lost = true;
  let asked = 0;
  await encounterFixture(page, 'scroll');
  await page.route('**/_expo/**', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes(DRAWINGS)) return route.fulfill({ response });
    asked += 1;
    return lost ? route.fulfill({ status: 404 }) : route.fulfill({ response });
  });
  await page.goto('/explore');
  const missing = page.getByText("The picture didn't load.");
  await expect(async () => {
    await page.clock.runFor(1_000);
    await expect(missing).toBeVisible({ timeout: 200 });
  }).toPass();
  expect(asked).toBe(3);
  await expect(page.getByTestId('story-title')).toBeVisible();
  // It was given up: nothing goes on asking.
  await page.clock.runFor(60_000);
  expect(asked).toBe(3);

  lost = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('story-picture').first()).toHaveAttribute('data-ready', 'true');
  await expect(missing).toHaveCount(0);
});

test('a screen whose code does not arrive says so, and opens when tried again', async ({ page, context }) => {
  await savingData(page);
  await signedInAccount(page);
  let lost = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/_expo/**', async (route) => {
    const response = await route.fetch();
    if (lost && (await response.text()).includes(elsewhere['account deletion'])) return route.fulfill({ status: 404 });
    return route.fulfill({ response });
  });
  await page.goto('/account');
  await page.getByRole('link', { name: /Privacy & history/ }).click();
  await expect(page.getByText("Couldn't open that")).toBeVisible();
  // Only that screen is missing: the address and the way around the app are still there.
  await expect(page).toHaveURL(/\/account\/privacy$/);
  await expect(page.getByRole('link', { name: 'Explore' })).toBeVisible();

  // With no connection, trying again stays in the app.
  await context.setOffline(true);
  const unanswered = page.waitForEvent('requestfailed', (request) => request.method() === 'HEAD');
  await page.getByRole('button', { name: 'Try again' }).click();
  await unanswered;
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await context.setOffline(false);

  lost = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy & history', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/account\/privacy$/);
});
