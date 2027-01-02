import { expect, type Page } from '@playwright/test';

/** The entries the app puts in the browser's history itself: a sheet or menu, and a level of the Universe. */
const OWN = ['__ksOverlay', 'ksUniverse'];

/**
 * Waits until the app has no entry of its own in the browser's history any more. What closes takes its entry off with a
 * Back, a moment after it is out of sight, and that Back cuts off a page that a test opens or reloads meanwhile
 * (`net::ERR_ABORTED`).
 */
export const historySettled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate((own) => {
        const state = window.history.state as Record<string, unknown> | null;
        return own.filter((key) => state?.[key] !== undefined);
      }, OWN),
    )
    .toEqual([]);
