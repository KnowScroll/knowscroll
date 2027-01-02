import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import manchester from '@knowscroll/scroll-model/fixtures/manchester.json';
import { encounterFixture, type EncounterFixtureOptions } from './encounter-fixture';
import type { Point } from './finger';

/** The screens a finger swipes on, over labelled HTTP fixtures, and what was asked of the server there. */
export const phone = { width: 360, height: 692 };
const playableVideo = readFileSync(join(__dirname, 'fixtures', 'blue-60s.webm'));

export type Commands = { path: string; body: Record<string, unknown> }[];
export const to = (commands: Commands, path: string) =>
  commands.filter((call) => call.path === `/v1/experience/${path}`);
export const intents = (commands: Commands) => to(commands, 'navigate').map((call) => call.body['intent']);
export const opened = (commands: Commands) => to(commands, 'activate').length;

export const up = { y: -260 };
export const down = { y: 260 };
export const left = { x: -150 };
export const right = { x: 150 };
/** Of the screen, not of a picture: that may still be sliding in. */
export const middle: Point = { x: 180, y: 346 };

/** With no `video` the player says it cannot play, and the stage is still there to swipe on. */
export async function serveReel(page: Page, options: EncounterFixtureOptions = {}, video?: 'plays') {
  const served = await encounterFixture(page, 'reel', { viewport: phone, ...options });
  await page.route('**/media/gesture-fixture', (route) =>
    route.fulfill(
      video === 'plays'
        ? { status: 200, contentType: 'video/webm', body: playableVideo }
        : { status: 404, body: 'fixture only' },
    ),
  );
  return served;
}

/** The screen under it stays in the page when a Reel is opened by its address, so the last one is the one on screen. */
export const stage = (page: Page) => page.getByTestId('reel-navigation-stage').last();
export const caption = (page: Page) => page.getByTestId('encounter-reel-caption');
export const reelIs = (page: Page, n: number) =>
  expect(caption(page)).toContainText(`CI encounter fixture ${String(n)}`);

export async function exploreReels(page: Page, options: EncounterFixtureOptions = {}, video?: 'plays') {
  const served = await serveReel(page, options, video);
  await page.goto('/explore');
  await reelIs(page, 1);
  await page.getByRole('button', { name: 'Got it' }).click();
  return served;
}

/** Not the one that a finger brings in beside it: that is `inert`. */
export const cover = (page: Page) => page.locator('[data-testid="story-cover"]:not([inert] *)');
export const coverIs = (page: Page, name: string) =>
  expect(cover(page).getByRole('heading', { level: 1 })).toHaveText(name);

export async function exploreCovers(page: Page) {
  const served = await encounterFixture(page, 'scroll', {
    viewport: phone,
    scrollDocument: manchester,
    covers: { hand: 3 },
  });
  await page.goto('/explore');
  await expect(cover(page)).toBeVisible();
  return served;
}

export const pageOf = (page: Page) => page.getByTestId('story-page');
export const topOf = (page: Page) => pageOf(page).evaluate((node) => node.scrollTop);
export const leftOf = (page: Page) =>
  pageOf(page).evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop);

export async function toTheVeryEnd(page: Page) {
  await page.getByTestId('scroll-reader').last().press('End');
  await expect.poll(() => leftOf(page)).toBeLessThan(2);
}
