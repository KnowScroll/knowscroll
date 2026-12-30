import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, id, readCover, type EncounterFixtureOptions } from './encounter-fixture';
import { atRest, expectUnder, sample } from './story-page';

/**
 * A `scroll-document.v4` in the production export over labelled HTTP fixtures (no backend): its cover in Explore, opening it, reading
 * it, and everything a reader can do on the way.
 */
const phone = { width: 360, height: 692 };
const paragraphs = manchester.paragraphs;
const first = paragraphs[0]!;
const third = paragraphs[2]!;
const last = paragraphs.at(-1)!;

/** Screenshots are written only when `KS_STORY_SHOTS` names a folder. */
async function shot(page: Page, name: string) {
  const folder = process.env['KS_STORY_SHOTS'];
  if (folder !== undefined) await page.screenshot({ path: join(folder, `${name}.png`) });
}

const story = (page: Page) => page.getByTestId('story-reader');
const cover = (page: Page) => page.getByTestId('story-cover');
const paragraph = (page: Page, paragraphId: string) => page.getByTestId(`story-paragraph-${paragraphId}`);
const controls = (page: Page) => page.getByTestId('story-actions');
const tabBar = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Universe' });
const topOf = (page: Page) => page.getByTestId('story-page').evaluate((node) => node.scrollTop);

const serve = (page: Page, options: EncounterFixtureOptions = {}) =>
  encounterFixture(page, 'scroll', { viewport: phone, scrollDocument: manchester, covers: { hand: 3 }, ...options });

async function openFromExplore(page: Page, options: EncounterFixtureOptions = {}) {
  const served = await serve(page, options);
  await page.goto('/explore');
  await expect(cover(page)).toBeVisible();
  await readCover(page);
  await expect(paragraph(page, first.id)).toBeInViewport({ ratio: 1 });
  return served;
}

/** Keys belong to the reader only while it has the focus (WCAG 2.1.4). */
const key = (page: Page, name: string) => page.getByTestId('scroll-reader').last().press(name);

/** Scrolls the page with the wheel, as a hand does, until the paragraph rests on the screen. */
async function readTo(page: Page, paragraphId: string) {
  await page.mouse.move(180, 400);
  await expect(async () => {
    const before = await topOf(page);
    await page.mouse.wheel(0, 300);
    // Only once the page has moved is it known whether another turn is needed: one too many goes past the paragraph.
    await expect.poll(() => topOf(page), { timeout: 1000 }).toBeGreaterThan(before);
    await expect(paragraph(page, paragraphId)).toBeInViewport({ ratio: 1, timeout: 150 });
  }).toPass();
}

test('the cover in Explore is the top of the Scroll: opening it moves neither the title nor the picture', async ({
  page,
}) => {
  await serve(page, { devicePreferences: { motion: 'reduce' } });
  await page.goto('/explore');
  await expect(cover(page).getByTestId('story-picture')).toHaveAttribute('data-ready', 'true');
  const places = (root: string) =>
    page.getByTestId(root).evaluate((node) =>
      ['story-title', 'story-dek', 'story-picture'].map((part) => {
        const { x, y, width, height } = node.querySelector(`[data-testid="${part}"]`)!.getBoundingClientRect();
        return { part, x, y, width, height };
      }),
    );
  const before = await places('story-cover');
  // Without motion the reader goes to the first paragraph at once, so the cover is looked at after going back up.
  await readCover(page);
  await expect(story(page)).toBeVisible();
  await key(page, 'Home');
  await expect.poll(() => topOf(page)).toBe(0);
  expect(await places('story-reader')).toEqual(before);
});

test('a story fills the phone: the tab bar is away, and the controls step back while reading on', async ({ page }) => {
  await openFromExplore(page);
  await expect(tabBar(page)).toHaveCount(0);
  await readTo(page, third.id);
  await expect(controls(page)).toHaveCSS('opacity', '0');
  await page.mouse.wheel(0, -60);
  await expect(controls(page)).toHaveCSS('opacity', '1');
  await page.mouse.wheel(0, 120);
  await expect(controls(page)).toHaveCSS('opacity', '0');
  // A tap on the page brings them too, and so does the Tab key.
  await page.mouse.click(180, 200);
  await expect(controls(page)).toHaveCSS('opacity', '1');
  await page.mouse.click(180, 200);
  await expect(controls(page)).toHaveCSS('opacity', '0');
  const before = await topOf(page);
  await page.keyboard.press('Tab');
  await expect(controls(page)).toHaveCSS('opacity', '1');
  expect(await topOf(page)).toBe(before);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(cover(page)).toBeVisible();
  await expect(tabBar(page)).toBeVisible();
});

test('the page moves too when the wheel turns over the row of actions', async ({ page }) => {
  await openFromExplore(page, { devicePreferences: { keepControls: true } });
  const before = await topOf(page);
  const { x, y, width, height } = (await controls(page).getByRole('group').boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  // The first turn may only stop the glide to the first paragraph.
  await expect(async () => {
    await page.mouse.wheel(0, 200);
    await expect.poll(() => topOf(page), { timeout: 300 }).toBeGreaterThan(before + 100);
  }).toPass();
});

test('the setting keeps the controls on the page', async ({ page }) => {
  await openFromExplore(page, { devicePreferences: { keepControls: true } });
  await readTo(page, third.id);
  await expect(controls(page)).toHaveCSS('opacity', '1');
});

test('the reading record names the paragraph that is read, one at a time', async ({ page }) => {
  const { observed } = await openFromExplore(page);
  await readTo(page, third.id);
  await page.getByRole('button', { name: 'Back' }).focus();
  await page.keyboard.press('Enter');
  const seen = () =>
    observed
      .filter(({ kind }) => kind === 'scroll.block_coverage')
      .flatMap(({ payload }) => (payload['blocks'] as { blockId: string }[]).map(({ blockId }) => blockId));
  await expect.poll(seen).toContain(third.id);
  expect(seen().every((name) => paragraphs.some((each) => each.id === name))).toBe(true);
});

test('Like, Save, Share, Ask and More are on one row, and each does its work', async ({ page }) => {
  await openFromExplore(page);
  const row = controls(page);
  // Opening goes on to the first paragraph, and the row steps back. A tap brings it, also while the page still glides.
  await expect(row).toHaveCSS('opacity', '0');
  await page.mouse.click(180, 200);
  await expect(row).toHaveCSS('opacity', '1');
  await expect(row.getByRole('button')).toHaveCount(5);
  const middles = await row
    .getByRole('button')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().y + node.getBoundingClientRect().height / 2),
    );
  expect(new Set(middles).size).toBe(1);
  await row.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByTestId('moment-quote')).toContainText(first.text);
  // The sheet listens to Escape once it has the focus.
  await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await row.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(sheet.getByText('Text version')).toBeVisible();
  await sheet.getByText('Text version').click();
  await expect(page.getByTestId('story-picture-words').first()).toBeAttached();
  await controls(page).getByRole('button', { name: 'Ask about this' }).click();
  await expect(page.getByText(manchester.questions[0]!)).toBeVisible();
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('a tap while the page still glides stops it and brings the controls', async ({ page }) => {
    await openFromExplore(page);
    await key(page, 'End');
    await expect.poll(() => topOf(page)).toBeGreaterThan(900);
    await page.touchscreen.tap(180, 200);
    await expect(controls(page)).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('story-top')).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('story-next')).not.toBeInViewport();
  });
});

test('with reduced motion the slider between two shares answers a key and a click at once', async ({ page }) => {
  await serve(page, { direct: { parts: 1 }, devicePreferences: { motion: 'reduce' } });
  const compared = sample.staging.stages
    .flatMap((stage) => (stage.kind === 'scene' ? stage.beats : []))
    .find((beat) => beat.shot === 'share' && beat.then !== undefined);
  await page.goto(`/scroll/${id(300)}?anchor=${compared!.p}`);
  await expect(paragraph(page, compared!.p)).toBeInViewport({ ratio: 1 });
  const slider = page.getByRole('slider');
  const knob = () => slider.evaluate((node) => new DOMMatrix(getComputedStyle(node.lastElementChild!).transform).e);
  const end = await knob();
  expect(end).toBeGreaterThan(50);
  await slider.press('ArrowLeft');
  expect(await knob()).toBe(0);
  const { width, height } = (await slider.boundingBox())!;
  await slider.click({ position: { x: width - 20, y: height / 2 } });
  expect(await knob()).toBe(end);
});

test('at the end are the actions and the edge of the next cover, and it leads there', async ({ page }) => {
  await openFromExplore(page);
  await key(page, 'End');
  await expect(paragraph(page, last.id)).toBeInViewport({ ratio: 1 });
  await expect(controls(page)).toHaveCSS('opacity', '1');
  const next = page.getByTestId('story-next');
  await expect(next).toHaveAccessibleName('Next. CI encounter fixture 2');
  await expect.poll(async () => Math.round(phone.height - (await next.boundingBox())!.y)).toBe(92);
  await next.click();
  await expect(cover(page).getByRole('heading', { level: 1 })).toHaveText('CI encounter fixture 2');
});

test('Tab while the page still glides ends the glide, so the row that takes the focus stays', async ({ page }) => {
  await openFromExplore(page);
  await key(page, 'End');
  await expect.poll(() => topOf(page)).toBeGreaterThan(900);
  await page.keyboard.press('Tab');
  await expect(controls(page)).toHaveCSS('opacity', '1');
  await atRest(page);
  await expect(page.getByTestId('story-next')).not.toBeInViewport();
  await expect(controls(page)).toHaveCSS('opacity', '1');
  expect(await story(page).evaluate((node) => node.contains(document.activeElement))).toBe(true);
});

/** Whether every line of the paragraph is on the screen with nothing over it: the picture could lie on words that are inside the window. */
const isWhollySeen = (page: Page, paragraphId: string) =>
  paragraph(page, paragraphId).evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].every(({ left, top, width, height }) => {
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      return hit !== null && node.contains(hit);
    });
  });

for (const [width, height] of [
  [844, 390],
  [740, 360],
  [667, 375],
  [568, 320],
] as const)
  test(`on a phone on its side Read and each step rest on a whole paragraph (${String(width)} x ${String(height)})`, async ({
    page,
  }) => {
    await serve(page, { viewport: { width, height } });
    await page.goto('/explore');
    await readCover(page);
    for (const each of paragraphs.slice(0, 5)) {
      await expect.poll(() => isWhollySeen(page, each.id), each.id).toBe(true);
      await atRest(page);
      expect(await isWhollySeen(page, each.id), `${each.id} at rest`).toBe(true);
      await key(page, 'ArrowDown');
    }
    await key(page, 'End');
    await atRest(page);
    await expect(controls(page)).toHaveCSS('opacity', '1');
    await expect.poll(() => isWhollySeen(page, last.id)).toBe(true);
  });

test('an address with an anchor, and the place left, open at their paragraph', async ({ page }) => {
  await serve(page, { direct: { parts: 3 } });
  await page.goto(`/scroll/${id(300)}?anchor=${third.id}`);
  await expect(paragraph(page, third.id)).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('story-title')).not.toBeInViewport();
  await page.goto(`/scroll/${id(300)}`);
  await expect(paragraph(page, third.id)).toBeInViewport({ ratio: 1 });
  // An anchor nobody knows opens it at its start.
  await page.goto(`/scroll/${id(300)}?anchor=not-a-paragraph`);
  await expect(page.getByTestId('story-title')).toBeInViewport({ ratio: 1 });
});

test('the same address with another anchor, in the same tab, goes to that paragraph', async ({ page }) => {
  await serve(page, { direct: { parts: 3 } });
  const tenth = paragraphs[9]!;
  await page.goto(`/scroll/${id(300)}?anchor=${third.id}`);
  await expect(paragraph(page, third.id)).toBeInViewport({ ratio: 1 });
  // A link that the app itself follows: the page is not loaded again.
  await page.evaluate((anchor) => {
    history.pushState(null, '', `?anchor=${anchor}`);
    dispatchEvent(new PopStateEvent('popstate', { state: null }));
  }, tenth.id);
  await expect(paragraph(page, tenth.id).last()).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(new RegExp(`anchor=${tenth.id}$`));
});

test('the Parts of a series: the cover says which one it is, the end leads on, and the keys too', async ({ page }) => {
  await serve(page, { direct: { parts: 3 } });
  await page.goto(`/scroll/${id(300)}`);
  await expect(page.getByTestId('story-foot')).toContainText('Part 1 of 3');
  await key(page, 'End');
  await expect(page.getByTestId('story-next')).toHaveAccessibleName(/^Next: Part 2/);
  await page.getByTestId('story-next').click();
  await expect(page).toHaveURL(new RegExp(`/scroll/${id(301)}`));
  await expect(page.getByTestId('story-foot').last()).toHaveText('Part 2 · your place in Part 1 is kept');
  await key(page, 'ArrowLeft');
  await expect(page).toHaveURL(new RegExp(`/scroll/${id(300)}`));
});

test('Ask on selected words puts the answer under their paragraph and brings it into view, and the place stays', async ({
  page,
}) => {
  const { commands } = await openFromExplore(page, { quickAnswers: {} });
  await readTo(page, third.id);
  await paragraph(page, third.id).evaluate((node) => getSelection()!.selectAllChildren(node));
  const menu = page.getByRole('toolbar', { name: 'Selected text' });
  await menu.getByRole('button', { name: 'Ask' }).click();
  const card = page.getByTestId('quick-answer-card');
  await expect(card.getByTestId('quick-answer-answer')).toContainText('Nothing turns the axis');
  await expect(card).toBeInViewport({ ratio: 1 });
  await expectUnder(page, card, third.id);
  const asked = commands.filter(({ path }) => path === '/v1/quick-answers');
  expect(asked.map(({ body }) => body['stopId'])).toEqual([third.id]);
  await shot(page, 'quick-answer');
});

test('a report names the paragraph that is read', async ({ page }) => {
  const { commands } = await openFromExplore(page);
  await readTo(page, third.id);
  await key(page, 'r');
  await page.getByRole('dialog').getByRole('radio').first().click();
  await page.getByRole('dialog').getByRole('button', { name: /Send/ }).click();
  const reports = () => commands.filter(({ path }) => path === '/v1/feedback/content-errors');
  await expect.poll(() => reports().length).toBe(1);
  expect(reports()[0]!.body).toMatchObject({
    target: { assetId: id(300), assetRevision: sample.revision },
    anchor: { kind: 'scroll', blockId: third.id },
  });
});

test('a slow opening lays nothing over the cover: a thin line at the top, and words for a screen reader', async ({
  page,
}) => {
  await serve(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/v1/experience/exposures/*/document', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto('/explore');
  await readCover(page);
  await expect(page.getByRole('status').filter({ hasText: 'Opening the Scroll' })).toBeAttached();
  const { height } = (await page.getByTestId('opening-line').boundingBox())!;
  expect(height).toBeLessThanOrEqual(3);
  answer();
  await expect(story(page)).toBeVisible();
  await expect(page.getByTestId('opening-line')).toHaveCount(0);
});

for (const [name, open] of [
  ['the cover', (page: Page) => serve(page).then(() => page.goto('/explore'))],
  ['the reader', (page: Page) => openFromExplore(page)],
] as const)
  test(`${name} has no accessibility faults, and each picture is described once`, async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('story-picture').first()).toHaveAttribute('data-ready', 'true');
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id: rule, nodes }) => `${rule}: ${nodes.map((node) => node.html).join(' ')}`)).toEqual([]);
    if (name === 'the reader')
      expect(
        await story(page)
          .getByText(/^Picture: /)
          .count(),
      ).toBe(manchester.paragraphs.length);
  });
