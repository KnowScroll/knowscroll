import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixtureAccount, fixtureId } from '../features/universe/universe.fixture';
import { frameStamps, landed, openVoyage, shot, type VoyageOptions } from './voyage-fixture';

/**
 * The web stop of the Universe's Round 7.3 look on trial (#811): between "Other universes" and your first stars, your
 * universe is the whole web, with one warm glow named "You are here" where your stars are. It is a place on the ladder
 * with no data of its own, reached the ways the outer stop is, and "You are here" flies the camera in to your stars.
 * Frames go to `KS_UNIVERSE_SHOTS` when it names a folder.
 */

const stageOf = (page: Page) => page.getByTestId('voyage-stage');
const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const current = (page: Page) => rail(page).locator('[aria-current="true"]');
const stopButton = (page: Page, name: string) => rail(page).getByRole('button', { name: `Go to ${name}`, exact: true });
const here = (page: Page) => page.getByRole('button', { name: 'You are here: your first stars', exact: true });
const system = (page: Page) => page.getByRole('button', { name: 'CI system 0, a star', exact: true });
const oldSystem = (page: Page) => page.getByRole('button', { name: 'CI system 0, a system', exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const friendButtons = (page: Page) => page.locator('[data-testid^="outer-friend-"]');

const rosterOf = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    state: 'friends',
    peer: {
      kind: 'person',
      personId: fixtureId(2000 + index),
      handle: `friend${index}`,
      displayName: `Friend ${index}`,
    },
    pairRevision: 1,
    availability: { state: 'unknown' },
  }));

/** Opens the Universe with the trial on and the friends' roster answered. */
async function open(page: Page, options: VoyageOptions = {}): Promise<void> {
  await openVoyage(page, [], options);
  await page.route('**/v1/social/**', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    if (new URL(route.request().url()).pathname.endsWith('/friends/page'))
      return route.fulfill({
        json: {
          version: 'friend-pages.v2',
          requestId: body['requestId'],
          scope: { accountId: fixtureAccount.accountId, privacyEpoch: fixtureAccount.privacyEpoch },
          filter: body['filter'],
          snapshotRevision: 1,
          items: body['filter'] === 'friends' ? rosterOf(14) : [],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  // With the switch off the old map's button says "a system": only the new look says "a star".
  await expect(options.trial === false ? oldSystem(page) : system(page)).toBeVisible({ timeout: 60_000 });
  await landed(page);
}

/** Gives the stage the keyboard, so a key reaches it. */
const onStage = (page: Page): Promise<void> => stageOf(page).focus();

/** One stop out, by the zoom-out key. */
async function stepOut(page: Page): Promise<void> {
  await onStage(page);
  await page.keyboard.press('-');
}

async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

/** Where a locator's box is. */
async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('No box');
  return box;
}

test.describe('on a phone', () => {
  const size = { width: 390, height: 844 };

  test('the zoom-out key goes out to the web, then past it among the friends, and Back comes down a stop at a time', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await open(page, { size });
    // Your first stars: today's universe stop, with the web a stop above it.
    await expect(rail(page).getByRole('button')).toHaveCount(3);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
    await expect(here(page)).toHaveCount(0);
    await shot(page, '1-first-stars-before');

    // One stop out is the web: "You are here", no star's name or button, the line that counts them.
    await stepOut(page);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    await expect(here(page)).toBeVisible();
    await expect(heading(page, 'Your universe')).toBeVisible();
    await expect(page.getByTestId('universe-line')).toHaveText(/^All of it · \d+ stars?$/);
    await expect(system(page)).toHaveCount(0);
    await expect(page.getByText('You are here', { exact: true })).toBeVisible();
    const target = await boxOf(here(page));
    expect(target.width).toBeGreaterThanOrEqual(48);
    expect(target.height).toBeGreaterThanOrEqual(48);
    await expect(friendButtons(page)).toHaveCount(0);
    await shot(page, '3-web-phone');
    await page.waitForTimeout(600);
    expect(await seriousViolations(page)).toEqual([]);

    // One more is past the rim: "Your universe" is a bubble among the friends', with no star's name or button.
    await stepOut(page);
    await expect(heading(page, 'Beyond your universe')).toBeVisible();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Other universes');
    await landed(page);
    await expect(friendButtons(page).first()).toBeVisible({ timeout: 30_000 });
    await expect(here(page)).toHaveCount(0);
    // "You are here" is the web stop's: past it, the words are gone too and your universe is a bubble named "Your universe".
    await expect(page.getByText('You are here', { exact: true })).toHaveCount(0);
    await expect(system(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /, a star$/ })).toHaveCount(0);
    // Your bubble is named under it, in the drawing; the Back pill is "Your universe" too.
    await expect(page.getByTestId('outer-drawing').getByText('Your universe', { exact: true })).toBeVisible();
    await shot(page, '2-outer-phone');

    // The Back pill "Your universe" comes down to the web, not to your stars.
    await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    await expect(here(page)).toBeVisible();
    await expect(friendButtons(page)).toHaveCount(0);

    // Escape is one stop more: your first stars.
    await onStage(page);
    await page.keyboard.press('Escape');
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await landed(page);
    await expect(system(page)).toBeVisible();
    await expect(here(page)).toHaveCount(0);
    // The button went with the stop it stood in: the keyboard is back on the stage, so a key still reaches it.
    await expect(stageOf(page)).toBeFocused();
    await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
  });

  test('"You are here" flies in to your stars, and your stars are as they were', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, { size });
    await stepOut(page);
    await landed(page);
    await expect(here(page)).toBeVisible();
    // Frames of the dive are written only when `KS_UNIVERSE_SHOTS` names a folder. They are taken as fast as the browser can
    // take a picture (the flight is a second or two, and the browser draws in software), and the second, fourth and fifth
    // of nine are kept as the start, the middle and the end of the dive. `KS_DIVE_FRAMES` also keeps all nine.
    const folder = process.env['KS_UNIVERSE_SHOTS'];
    await here(page).click();
    if (folder !== undefined) {
      mkdirSync(folder, { recursive: true });
      const taken: Buffer[] = [];
      for (let moment = 0; moment < 9; moment += 1) taken.push(await page.screenshot());
      for (const [name, moment] of [
        ['4-dive-1', 1],
        ['4-dive-2', 3],
        ['4-dive-3', 4],
      ] as const)
        writeFileSync(join(folder, `${name}.png`), taken[moment]!);
      const every = process.env['KS_DIVE_FRAMES'];
      if (every !== undefined) {
        mkdirSync(every, { recursive: true });
        for (const [moment, buffer] of taken.entries())
          writeFileSync(join(every, `dive-${String(moment)}.png`), buffer);
      }
    }
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await landed(page);
    await expect(system(page)).toBeVisible();
    await expect(here(page)).toHaveCount(0);
    await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
    await shot(page, '5-first-stars-after');
    // A star is still a place to go to.
    await system(page).click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star', { timeout: 30_000 });
  });

  test('the rail goes to the web, past it, and in again', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, { size });
    await stopButton(page, 'Universe').click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    await expect(here(page)).toBeVisible();
    expect(
      await rail(page)
        .getByRole('button')
        .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))),
    ).toEqual(['Go to Other universes', 'Go to Universe', 'Go to First stars']);
    await stopButton(page, 'Other universes').click();
    await expect(heading(page, 'Beyond your universe')).toBeVisible();
    await landed(page);
    await stopButton(page, 'Universe').click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    await expect(here(page)).toBeVisible();
    await stopButton(page, 'First stars').click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await landed(page);
    await expect(system(page)).toBeVisible();
  });

  test('the web has no accessibility violations, and its drawing is not in the tree', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, { size });
    await stepOut(page);
    await landed(page);
    await expect(here(page)).toBeVisible();
    await page.waitForTimeout(800);
    expect(await seriousViolations(page)).toEqual([]);
    // "You are here" is heard once: as its button, not again as the words drawn under it.
    const tree = await page.locator('body').ariaSnapshot();
    expect(tree.split('You are here').length - 1).toBe(1);
  });
});

test.describe('with something open over the web', () => {
  test('Escape puts the ship’s sheet away first, and only the next one leaves the web', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, { size: { width: 1440, height: 900 }, calm: true });
    await stepOut(page);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    const sheet = page.getByRole('dialog', { name: 'Your ship' });
    await onStage(page);
    await page.keyboard.press('y');
    await expect(sheet).toBeVisible();
    // Escape with the focus in the sheet puts only the sheet away.
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    // With the focus back on the stage the sheet is put away first as well, and the next Escape leaves the web.
    await onStage(page);
    await page.keyboard.press('y');
    await expect(sheet).toBeVisible();
    await onStage(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await page.keyboard.press('Escape');
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
  });
});

test.describe('by a pinch on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });
  const size = { width: 390, height: 844 };

  /** Two fingers on the stage, `from` px apart, taken to `to`; with `hold`, the frame is taken (by it) before they lift. */
  async function pinch(page: Page, from: number, to: number, hold?: () => Promise<void>): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const at = { x: 195, y: 422 };
    const fingers = (spread: number) => [
      { x: at.x - spread / 2, y: at.y, id: 0 },
      { x: at.x + spread / 2, y: at.y, id: 1 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(from) });
    for (let step = 1; step <= 8; step += 1)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: fingers(from + ((to - from) * step) / 8),
      });
    await hold?.();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }

  test('a pinch held between your first stars and the web shows both, with no name or button on a star that has shrunk away', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await open(page, { size });
    const folder = process.env['KS_UNIVERSE_SHOTS'];
    const named = (): Promise<number> => page.getByRole('button', { name: /, a star$/ }).count();
    expect(await named()).toBeGreaterThan(0);
    // The camera held at 1.35, 1.6 and 1.9 times as far from your stars as their stop: the web comes in as the stars shrink.
    const held: Record<string, number> = {};
    for (const [label, spread] of [
      ['1.35', 163],
      ['1.6', 138],
      ['1.9', 116],
    ] as const) {
      await pinch(page, 220, spread, async () => {
        await page.waitForTimeout(700);
        held[label] = await named();
        if (folder !== undefined) {
          mkdirSync(folder, { recursive: true });
          writeFileSync(join(folder, `4b-pinch-held-${label}.png`), await page.screenshot());
        }
      });
      if (label === '1.35') {
        // Short of a step (a ratio under 1.4): the camera eases back to your first stars.
        await expect.poll(named, { timeout: 30_000 }).toBeGreaterThan(0);
        await landed(page);
      } else {
        // Past a step: it goes to the web, and comes back to your first stars for the next.
        await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe', { timeout: 30_000 });
        await landed(page);
        await page.keyboard.press('Escape');
        await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
        await landed(page);
        await expect(system(page)).toBeVisible();
      }
    }
    // Held a little out, the stars are still named; held far out, where they have shrunk away, they are not.
    expect(held['1.35']).toBeGreaterThan(0);
    expect(held['1.9']).toBe(0);
  });

  test('closing two fingers goes to the web, then past it; spreading them comes back down the same way', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await open(page, { size });
    await pinch(page, 220, 60);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe', { timeout: 30_000 });
    await landed(page);
    await expect(here(page)).toBeVisible();
    await pinch(page, 220, 60);
    await expect(heading(page, 'Beyond your universe')).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await pinch(page, 60, 220);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe', { timeout: 30_000 });
    await landed(page);
    await expect(here(page)).toBeVisible();
    await pinch(page, 60, 220);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
    await landed(page);
    await expect(system(page)).toBeVisible();
  });
});

test.describe('on a desktop', () => {
  const size = { width: 1440, height: 900 };

  test('the web stands in the middle, "You are here" is a button that flies in, and the wheel goes out and in', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await open(page, { size });
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 120);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await landed(page);
    await expect(here(page)).toBeVisible();
    await shot(page, '6-web-desktop');
    const at = await boxOf(here(page));
    // Near the middle of the stage, clear of the rail at the right edge.
    expect(at.x + at.width / 2).toBeGreaterThan(500);
    expect(at.x + at.width / 2).toBeLessThan(1000);
    expect(await seriousViolations(page)).toEqual([]);
    await page.mouse.wheel(0, -120);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await landed(page);
    await expect(system(page)).toBeVisible();
  });
});

/**
 * Tabs through the stage's tab stops, starting on the stage itself, and checks after every press what a far-off focus used
 * to break (#995): the browser scrolled the stage to a button nobody could see, the 3D canvas left the screen and the frame
 * loop paused for good. The stage and everything above it must not have scrolled, the canvas must stand on the stage's own
 * corner, and a button the keyboard reaches inside the stage must have part of its box on the stage. The round ends at a
 * stable marker: the first press whose focus is outside the stage (it must come within the cap, or Tab is trapped). Focus
 * lost to the page's body before any stop of the stage was reached fails. At the end the frame loop must still be drawing:
 * the count of frames taken after the round must grow within 1.5 s, so a loop that paused fails.
 * Returns how many tab stops of the stage it reached.
 */
async function tabRound(page: Page): Promise<number> {
  const stage = await boxOf(stageOf(page));
  await expect(stageOf(page)).toBeFocused();
  let reached = 0;
  let left = false;
  for (let press = 0; press < 80 && !left; press += 1) {
    await page.keyboard.press('Tab');
    const seen = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      const stageElement = document.querySelector('[data-testid="voyage-stage"]');
      let scrolled = 0;
      for (let node: Element | null = stageElement; node !== null; node = node.parentElement)
        scrolled = Math.max(scrolled, node.scrollTop, node.scrollLeft);
      const box = element?.getBoundingClientRect();
      const canvas = document.querySelector('canvas')?.getBoundingClientRect();
      return {
        id: element?.getAttribute('data-testid') ?? element?.getAttribute('aria-label') ?? element?.tagName ?? null,
        body: element === document.body || element === null,
        inside: element !== null && stageElement !== null && stageElement.contains(element) && element !== stageElement,
        box: box === undefined ? null : { x: box.x, y: box.y, width: box.width, height: box.height },
        scrolled,
        canvas: canvas === undefined ? null : { x: canvas.x, y: canvas.y },
      };
    });
    const where = seen.id ?? 'a tab stop';
    expect(seen.scrolled, `the stage scrolled at ${where}`).toBe(0);
    if (seen.canvas !== null) {
      expect(Math.abs(seen.canvas.x - stage.x), `the canvas moved at ${where}`).toBeLessThan(1);
      expect(Math.abs(seen.canvas.y - stage.y), `the canvas moved at ${where}`).toBeLessThan(1);
    }
    if (seen.inside && seen.box !== null) {
      reached += 1;
      const { x, y, width, height } = seen.box;
      expect(x + width, `${where} is off the stage`).toBeGreaterThanOrEqual(stage.x - 1);
      expect(x, `${where} is off the stage`).toBeLessThanOrEqual(stage.x + stage.width + 1);
      expect(y + height, `${where} is off the stage`).toBeGreaterThanOrEqual(stage.y - 1);
      expect(y, `${where} is off the stage`).toBeLessThanOrEqual(stage.y + stage.height + 1);
    } else {
      expect(seen.body && reached === 0, 'focus fell on the body before any tab stop of the stage').toBe(false);
      left = true;
    }
  }
  expect(left, 'Tab never left the stage within 80 presses').toBe(true);
  const after = (await frameStamps(page)).length;
  await expect
    .poll(async () => (await frameStamps(page)).length, {
      message: 'the frame loop paused',
      timeout: 1500,
      intervals: [100],
    })
    .toBeGreaterThan(after);
  return reached;
}

test.describe('with the keyboard on a desktop', () => {
  const size = { width: 1440, height: 900 };

  test('tabbing through every name at the web stop never scrolls the stage, and frames keep coming', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await open(page, { size, stamps: true });
    await stepOut(page);
    await landed(page);
    await expect(here(page)).toBeVisible();
    await onStage(page);
    expect(await tabRound(page)).toBeGreaterThan(0);
    await expect(here(page)).toBeVisible();
  });

  test('and so does a round at your first stars', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, { size, stamps: true });
    await landed(page);
    await onStage(page);
    expect(await tabRound(page)).toBeGreaterThan(0);
    await expect(system(page)).toBeVisible();
  });
});

test.describe('with reduced motion', () => {
  test('there is no flight: each stop is a still frame', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, { size: { width: 390, height: 844 }, calm: true });
    await stepOut(page);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
    await expect(here(page)).toBeVisible({ timeout: 30_000 });
    await here(page).click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await expect(system(page)).toBeVisible({ timeout: 30_000 });
  });
});

test.describe('with the switch off', () => {
  test('there is no web stop and no "You are here"', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, { size: { width: 390, height: 844 }, trial: false });
    await page.getByTestId('universe-map').focus();
    await page.keyboard.press('-');
    await page.mouse.move(195, 422);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(1500);
    await expect(page.getByText('You are here')).toHaveCount(0);
    await expect(page.getByTestId('voyage-rail')).toHaveCount(0);
    await expect(page.getByTestId('universe-line')).toHaveCount(0);
  });
});
