import { expect, type Locator, type Page } from '@playwright/test';
import { Scroll } from '@knowscroll/scroll-model';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, readCover, type EncounterFixtureOptions } from './encounter-fixture';

/** What a person sees and does in an open Scroll, for the specs that read one. The Scroll is the sample story `manchester`. */
export const sample = Scroll.parse(manchester);

/** Where one Scroll follows another by its address the one before stays in the page, so the last is the one on screen. */
export const reader = (page: Page): Locator => page.getByTestId('scroll-reader').last();
/** What scrolls; the reader that takes the keys lies in it. */
export const scroller = (page: Page): Locator => page.getByTestId('story-page').last();
export const title = (page: Page): Locator => reader(page).getByTestId('story-title');
export const foot = (page: Page): Locator => reader(page).getByTestId('story-foot');
export const next = (page: Page): Locator => reader(page).getByTestId('story-next');
export const paragraph = (page: Page, id: string): Locator => reader(page).getByTestId(`story-paragraph-${id}`);
/** The row at the foot: Like, Save, Share, Ask and More. */
export const actions = (page: Page): Locator => reader(page).getByTestId('story-actions');

/** Keys belong to the reader only while it has the focus (WCAG 2.1.4). */
export const press = (page: Page, key: string) => reader(page).press(key);

export const topOf = (page: Page) => scroller(page).evaluate((node) => node.scrollTop);

/**
 * Waits until the page has stopped: opening glides to the first paragraph, and a key glides to the next. It counts pictures the browser has
 * drawn and not time, because on a busy machine a glide can stand still for a tenth of a second and then go on.
 */
export async function atRest(page: Page) {
  await scroller(page).evaluate(
    (node, pictures) =>
      new Promise<void>((resolve) => {
        let last = node.scrollTop;
        let still = 0;
        const look = () => {
          still = node.scrollTop === last ? still + 1 : 0;
          last = node.scrollTop;
          if (still >= pictures) resolve();
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
    10,
  );
}

/** Reads on with the arrow key until this paragraph is the one being read: the next one can be in sight, lower down. */
export async function readOnTo(page: Page, id: string) {
  // It stands at under half the height on a desktop and at two thirds on a phone, where the next one is still out of sight.
  const standsToBeRead = () =>
    paragraph(page, id).evaluate((node) => node.getBoundingClientRect().top < innerHeight * 0.75);
  await expect(async () => {
    if (!(await standsToBeRead())) await press(page, 'ArrowDown');
    await atRest(page);
    expect(await standsToBeRead()).toBe(true);
    await expect(paragraph(page, id)).toBeInViewport({ ratio: 1, timeout: 100 });
  }).toPass();
}

/** Goes to the end, as a person who presses End, and waits until the page has arrived and its row of actions is there. */
export async function toTheEnd(page: Page) {
  await atRest(page);
  await press(page, 'End');
  await expect
    .poll(() => scroller(page).evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop))
    .toBeLessThan(2);
  await expect(actions(page)).toHaveCSS('opacity', '1');
}

/** The row of actions steps back while the page goes on. The Tab key brings it and moves nothing. */
export async function showActions(page: Page) {
  await atRest(page);
  await press(page, 'Tab');
  await expect(actions(page)).toHaveCSS('opacity', '1');
}

/**
 * Presses one of the actions, bringing the row first. `click()` scrolls the page when something is in its way for a moment. The row is pinned
 * to the screen, so that would only move the Scroll under it, to another paragraph than the one being read.
 */
export async function act(page: Page, name: string) {
  await showActions(page);
  const button = actions(page).getByRole('button', { name, exact: true });
  const middle = () =>
    button.evaluate((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      const at = { x: x + width / 2, y: y + height / 2 };
      return { ...at, free: node.contains(document.elementFromPoint(at.x, at.y)) };
    });
  await expect.poll(async () => (await middle()).free).toBe(true);
  const { x, y } = await middle();
  await page.mouse.click(x, y);
}

/** Opens the Scroll that Explore offers first, and rests on its first paragraph as a person who pressed Read does. */
export async function openFromExplore(page: Page, options: EncounterFixtureOptions = {}) {
  const served = await encounterFixture(page, 'scroll', options);
  await page.goto('/explore');
  await readCover(page);
  await expect(paragraph(page, sample.paragraphs[0]!.id)).toBeInViewport({ ratio: 1 });
  await atRest(page);
  return served;
}

/** A card about a paragraph has its place in the page: it begins below that paragraph and ends above the next one. */
export async function expectUnder(page: Page, card: Locator, id: string) {
  const following = sample.paragraphs[sample.paragraphs.findIndex((one) => one.id === id) + 1]!;
  await expect(async () => {
    const [asked, box, next] = await Promise.all(
      [paragraph(page, id), card, paragraph(page, following.id)].map((one) => one.boundingBox()),
    );
    expect(box!.y).toBeGreaterThanOrEqual(asked!.y + asked!.height);
    expect(box!.y + box!.height).toBeLessThanOrEqual(next!.y);
  }).toPass({ timeout: 5_000 });
}
