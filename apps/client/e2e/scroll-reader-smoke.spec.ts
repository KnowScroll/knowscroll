import AxeBuilder from '@axe-core/playwright';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { answerActions } from './actions-fixture';
import { readCover } from './encounter-fixture';
import { exportCarries } from './export-files';
import {
  act,
  actions,
  foot,
  next,
  openFromExplore,
  paragraph,
  press,
  reader,
  sample,
  scroller,
  title,
  topOf,
  toTheEnd,
} from './story-page';

/**
 * The reader of a Scroll in the production export, from Explore: the ways on, its keys, its appearance and its accessibility. The Scroll is
 * served by authored HTTP fixtures, so this proves the reader, not the backend.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const last = sample.paragraphs.at(-1)!;

const navigations = (commands: { path: string; body: Record<string, unknown> }[]) =>
  commands.filter((call) => call.path === '/v1/experience/navigate').map((call) => call.body.intent);

async function audit(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

test('Part 2 is at the end and on a key, and the Part that follows opens at its own start', async ({ page }) => {
  const { commands } = await openFromExplore(page, { viewport: phone, series: true });
  // From the end of Part 1, so that "its own start" is a place the reader has to be taken to.
  await toTheEnd(page);
  await next(page).click();
  await expect(foot(page)).toHaveText('Part 2 · your place in Part 1 is kept');
  await expect(title(page)).toBeInViewport();
  await expect.poll(() => topOf(page)).toBe(0);
  expect(navigations(commands).at(-1)).toMatchObject({ mode: 'series', direction: 'next' });

  await page.reload();
  await readCover(page);
  await expect(reader(page)).toBeVisible();
  const before = navigations(commands).length;
  await press(page, 'ArrowRight');
  await expect.poll(() => navigations(commands).length).toBe(before + 1);
  expect(navigations(commands).at(-1)).toMatchObject({ mode: 'series', direction: 'next' });
});

test('a new topic is the N key, and comes as a cover', async ({ page }) => {
  const { commands } = await openFromExplore(page, { viewport: phone });
  await press(page, 'n');
  await expect.poll(() => navigations(commands).length).toBe(1);
  expect(navigations(commands)[0]).toMatchObject({ mode: 'vertical', direction: 'next' });
  await expect(page.getByTestId('story-cover').getByRole('heading', { level: 1 })).toHaveText('CI encounter fixture 2');
});

test('the keys of the actions act from the reader: L, S, H, A, T and R', async ({ page }) => {
  const state = { saved: false, liked: false, hidden: false };
  await openFromExplore(page, { viewport: desktop, actions: state });
  const sent = await answerActions(page, state);
  const settled = (name: string) =>
    expect(actions(page).getByRole('button', { name })).not.toHaveAttribute('aria-busy', 'true');
  // A press is ignored while the one before is settling, so each step waits until the button is no longer busy.
  await press(page, 'l');
  await expect(actions(page).getByRole('button', { name: 'Like', pressed: true })).toBeAttached();
  await settled('Like');
  await press(page, 'l');
  await expect(actions(page).getByRole('button', { name: 'Like', pressed: false })).toBeAttached();
  await settled('Like');
  await press(page, 's');
  await expect(actions(page).getByRole('button', { name: 'Save', pressed: true })).toBeAttached();
  expect(sent.map((command) => command.kind)).toEqual(['like', 'unlike', 'save']);
  for (const [key, name] of [
    ['h', 'Share a moment'],
    ['r', 'Report'],
  ] as const) {
    await press(page, key);
    const sheet = page.getByRole('dialog', { name });
    await expect(sheet.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  }
  await press(page, 'a');
  const ask = page.getByRole('dialog', { name: 'Ask for something' });
  await expect(ask.locator(':focus')).toHaveCount(1);
  // The text box, which has the focus, keeps Escape to itself: the sheet is closed with its button.
  await ask.getByRole('button', { name: 'Close ask' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('story-picture-words')).toHaveCount(0);
  await press(page, 't');
  await expect(page.getByTestId('story-picture-words').first()).toBeAttached();
  await press(page, 't');
  await expect(page.getByTestId('story-picture-words')).toHaveCount(0);
});

for (const viewport of [phone, desktop])
  test(`no serious accessibility violations at ${String(viewport.width)} × ${String(viewport.height)}, at the start, at the end and with More open`, async ({
    page,
  }) => {
    await openFromExplore(page, { viewport, series: true });
    await expect(page.getByTestId('story-picture').first()).toHaveAttribute('data-ready', 'true');
    expect(await audit(page)).toEqual([]);
    await toTheEnd(page);
    expect(await audit(page)).toEqual([]);
    await act(page, 'More');
    await expect(page.getByRole('heading', { name: 'More', exact: true })).toBeVisible();
    // The sheet fades in over the page; judge it once it has settled.
    await expect.poll(() => audit(page)).toEqual([]);
  });

test('a mouse drag up the last paragraph selects words and moves on nowhere', async ({ page }) => {
  const { commands } = await openFromExplore(page, { viewport: phone });
  await toTheEnd(page);
  const box = (await paragraph(page, last.id).boundingBox())!;
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 6);
  await page.mouse.down();
  await page.mouse.move(box.x + 2, box.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().length ?? 0)).toBeGreaterThan(0);
  // A pull is decided as the press lifts; there is nothing more to wait for if none was made.
  await page.waitForTimeout(300);
  expect(navigations(commands)).toEqual([]);
  await expect(reader(page)).toBeVisible();
});

test('a mouse wheel right after Home takes over from the jump instead of being undone by it', async ({ page }) => {
  await openFromExplore(page, { viewport: desktop });
  await toTheEnd(page);
  await press(page, 'Home');
  // While the smooth scroll to the start is still under way, as a person does who overshoots.
  await page.waitForTimeout(150);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 300);
  // Settled: the same position twice in a row, half a second apart.
  let settled = -1;
  await expect
    .poll(
      async () => {
        const now = await topOf(page);
        const still = now === settled;
        settled = now;
        return still;
      },
      { intervals: [500] },
    )
    .toBe(true);
  expect(settled).toBeGreaterThan(0);
  // And not left back near the end: the wheel stopped the jump on its way up.
  const most = await scroller(page).evaluate((node) => node.scrollHeight - node.clientHeight);
  expect(settled).toBeLessThan(most);
});

test('the production export carries no gallery of the reader, and its address is not a page', async ({ page }) => {
  expect(exportCarries(join(__dirname, '..', 'dist'), 'Story gallery')).toBe(false);
  await page.goto('/gallery-story');
  await expect(page.getByText("This page isn't here")).toBeVisible();
});
