import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  FRIENDS,
  TESTERS,
  asha,
  entryOf,
  me,
  overviewOf,
  ravi,
  withFeature,
} from '../features/access-panel/access-fixtures';
import { signedInAccount } from './account-fixture';

/**
 * The admin panel of feature control (#1132) in the production export over labelled HTTP fixtures (no backend): the way from
 * Settings, the keyboard, the accessibility scan and the width of every page in Light and Dark, and that somebody who is not
 * an admin finds nothing and never downloads the panel. What the screens do with each answer is in `access-panel.test.tsx`,
 * what the server decides in `tests/integration`.
 */
const phone = { width: 360, height: 692 };
const desktop = { width: 1280, height: 800 };

const refused = { type: 'tag:knowscroll,2026:problem:NOT_FOUND', title: 'NOT_FOUND', status: 404, code: 'NOT_FOUND' };

async function serve(page: Page, admin: boolean) {
  await signedInAccount(page);
  // The longest name a group can have, without a space to break at.
  const long = 'W'.repeat(24);
  let overview = overviewOf({
    groups: overviewOf().groups.map((group) =>
      group.groupId === FRIENDS ? { ...group, name: long, people: 1 } : group,
    ),
  });
  const people = (...list: (typeof me)[]) => ({
    revision: overview.revision,
    total: list.length,
    people: list.map((person) => ({ person, addedAt: '2026-12-01T10:00:00.000Z', otherGroupIds: [] })),
    next: null,
  });
  const json = (route: Route, body: unknown) => route.fulfill({ json: body });
  // Registered after the account's routes, so these answer first.
  await page.route('**/v1/account/access', (route) =>
    json(route, {
      version: 'account-access.v1',
      admin,
      features: { reels: 'on', universe: 'on', talk: 'on', threads: 'on', rooms: 'on' },
    }),
  );
  await page.route('**/v1/operator/access**', (route) => {
    if (!admin) return route.fulfill({ status: 404, contentType: 'application/problem+json', json: refused });
    const { groupId } = (route.request().postDataJSON() ?? {}) as { groupId?: string };
    switch (new URL(route.request().url()).pathname) {
      case '/v1/operator/access/people':
        return json(route, groupId === TESTERS ? people(asha, ravi) : people(me));
      case '/v1/operator/access/history': {
        const change = { feature: 'talk', groupId: TESTERS, groupName: 'Testers', before: false, after: true };
        return json(route, { entries: [entryOf(7, [{ thing: 'feature_group', ...change }])], next: null });
      }
      case '/v1/operator/access/preview':
        return json(route, { status: 'ready', impact: [{ feature: 'rooms', gain: 2, lose: 0 }], laterChanges: [] });
      case '/v1/operator/access/save':
        overview = withFeature({ ...overview, revision: 8 }, 'rooms', { groupIds: [TESTERS], people: 3 });
        return json(route, { status: 'saved', revision: 8, impact: [], laterChanges: [] });
      default:
        return json(route, overview);
    }
  });
}

async function start(page: Page, viewport: typeof phone, preferences: Record<string, string>) {
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
    'ks.device.preferences',
    JSON.stringify(preferences),
  ] as const);
}

/** Nothing is wider than the page, and the accessibility scan finds nothing serious. */
async function expectGoodPage(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const panel = page.getByTestId('access-panel');
  expect(await panel.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    violations
      .filter(({ impact }) => impact === 'serious' || impact === 'critical')
      .map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

for (const { name, viewport, preferences } of [
  { name: 'on a desktop in Light', viewport: desktop, preferences: { appearance: 'light' } },
  { name: 'on a phone in Dark', viewport: phone, preferences: { appearance: 'dark' } },
  {
    name: 'on a phone with the largest text',
    viewport: phone,
    preferences: { appearance: 'light', textSize: 'largest' },
  },
])
  test(`an admin comes from Settings and saves a switch with the keyboard, ${name}`, async ({ page }) => {
    await serve(page, true);
    await start(page, viewport, preferences);
    await page.goto('/account');
    await page.getByRole('link', { name: 'Who sees what' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Who sees what' })).toBeVisible();
    await expect(page).toHaveTitle(/Who sees what/u);

    const rooms = page.getByRole('switch', { name: 'Rooms for Testers' });
    await rooms.focus();
    await page.keyboard.press('Space');
    await expect(rooms).toBeChecked();
    await expect(page.getByText('2 people will see Rooms.')).toBeVisible();
    const save = page.getByRole('button', { name: 'Save' });
    await expect(save).toBeEnabled();
    // The bar covers the end of the page; what has the focus is never under it.
    const bar = await page.getByTestId('access-bar').boundingBox();
    const others = page.getByRole('combobox', { name: 'What others see instead of Rooms' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(others).toBeFocused();
    const last = await others.boundingBox();
    expect((last?.y ?? Infinity) + (last?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    await expectGoodPage(page);

    await page.getByRole('button', { name: 'People' }).click();
    await page.getByRole('button', { name: /^Testers/u }).click();
    await expect(page.getByText('@asha')).toBeVisible();
    await expectGoodPage(page);
    await page.getByRole('button', { name: 'History' }).click();
    await expect(page.getByText('Talk for Testers')).toBeVisible();
    await expectGoodPage(page);

    await page.getByRole('button', { name: 'Features' }).click();
    await others.focus();
    // The first press gets no answer: the keyboard stays on the button, which is off for a moment while it asks.
    await page.route('**/v1/operator/access/save', (route) => route.abort(), { times: 1 });
    await save.focus();
    await page.keyboard.press('Enter');
    const again = page.getByRole('button', { name: 'Save again' });
    await expect(again).toBeEnabled();
    await expect(again).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('access-bar')).toHaveCount(0);
    await expect(rooms).toBeChecked();
    // The button is gone; the keyboard goes on where it was before.
    await expect(others).toBeFocused();
  });

test('an unsaved edit is not lost without a question, by Back in the page, in the browser, or a reload', async ({
  page,
}) => {
  await serve(page, true);
  await start(page, desktop, { appearance: 'light' });
  await page.goto('/account');
  await page.getByRole('link', { name: 'Who sees what' }).click();
  const rooms = page.getByRole('switch', { name: 'Rooms for Testers' });
  const back = page.getByRole('button', { name: 'Back to account' });
  const question = page.getByText('You have changes that are not saved. If you leave now, they are lost.');
  const stay = page.getByRole('button', { name: 'Stay' });
  await rooms.click();
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(question).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(stay).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(back).toBeFocused();

  for (let times = 0; times < 2; times += 1) {
    await page.goBack();
    await expect(question).toBeVisible();
    await expect(page).toHaveURL(/\/operator\/access$/u);
    await stay.click();
    await expect(rooms).toBeChecked();
  }

  const asked = page.waitForEvent('dialog');
  // Not `page.reload()`, which waits for a page that never comes when the answer is no.
  await page.evaluate(() => void setTimeout(() => window.location.reload()));
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await expect(rooms).toBeChecked();

  await back.click();
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/\/account$/u);

  // Opened by its address, with nothing before it.
  await page.goto('/operator/access');
  await rooms.click();
  await back.click();
  await expect(question).toBeVisible();
  await page.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/\/account$/u);
  await expect(page.getByRole('link', { name: 'Who sees what' })).toBeVisible();
});

test('a long name without a space stays inside the bar', async ({ page }) => {
  await serve(page, true);
  await start(page, phone, { appearance: 'light', textSize: 'largest' });
  await page.goto('/operator/access');
  await page.getByRole('button', { name: 'People' }).click();
  await page.getByRole('button', { name: /^W{24}/u }).click();
  await page.getByRole('button', { name: /^Delete W/u }).click();
  await page.getByRole('button', { name: 'Delete the group' }).click();
  const bar = page.getByTestId('access-bar');
  await expect(bar).toContainText('W'.repeat(24));
  expect(await bar.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('the keyboard goes on at a sensible place when what it was on is gone', async ({ page }) => {
  await serve(page, true);
  await start(page, desktop, { appearance: 'light' });
  await page.goto('/operator/access');
  await page.getByRole('button', { name: 'People' }).click();
  await page.getByRole('button', { name: /^Testers/u }).click();
  const press = async (name: string) => {
    await page.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
  };
  const focused = page.locator(':focus');
  await press('Rename Testers');
  await press('Keep the name');
  await expect(focused).toHaveAccessibleName('Rename Testers');
  await press('Delete Testers');
  await press('Keep it');
  await expect(focused).toHaveAccessibleName('Delete Testers');
  await press('Remove Asha');
  await expect(focused).toContainText('@ravi');
  await press('Remove Ravi');
  await expect(focused).toHaveText('Nobody yet. Add the first person above.');
  await press('Cancel');
  await expect(page.getByTestId('access-bar')).toHaveCount(0);
  await press('Delete Testers');
  await press('Delete the group');
  await expect(focused).toHaveText('This group is gone. Choose a group.');
  await press('Cancel');
  await expect(focused).toHaveAccessibleName('People');

  // On a phone the groups are one row, and the open one can be far along it.
  await page.setViewportSize(phone);
  await page.goto('/operator/access');
  await page.getByRole('button', { name: 'People' }).click();
  const admin = page.getByRole('button', { name: /^Admin/u });
  await page.getByLabel('Name of a new group').fill('Press');
  await press('Make the group');
  await expect(admin).not.toBeInViewport();
  await press('Cancel');
  await expect(admin).toBeInViewport();
});

test('while the code of the panel is on its way, the page says that it is loading', async ({ page }) => {
  await serve(page, true);
  await start(page, phone, { appearance: 'light' });
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_expo/**', async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes('Name of a new group')) await released;
    return route.fulfill({ response });
  });
  await page.goto('/operator/access');
  await expect(page.getByRole('progressbar', { name: 'Loading', exact: true })).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'Who sees what', level: 1 })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('somebody who is not an admin finds no door, no page and no file of it', async ({ page }) => {
  const asked: string[] = [];
  const code: Promise<string>[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    asked.push(pathname);
    if (pathname.endsWith('.js')) code.push(response.text());
  });
  await serve(page, false);
  await start(page, desktop, { appearance: 'light' });
  await page.goto('/account');
  await expect(page.getByRole('link', { name: 'Notifications' }).first()).toBeVisible();
  await expect.poll(() => asked.includes('/v1/account/access')).toBe(true);
  await expect(page.getByText('Who sees what')).toHaveCount(0);
  await page.goto('/operator/access');
  await expect(page.getByText("This page isn't here")).toBeVisible();
  await expect(page.getByText('Who sees what')).toHaveCount(0);
  expect(asked.filter((path) => path.startsWith('/v1/operator'))).toEqual([]);
  // Words that only the panel has, whatever its file is called.
  expect((await Promise.all(code)).some((text) => text.includes('Name of a new group'))).toBe(false);
});
