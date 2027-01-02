import { test } from '@playwright/test';

/**
 * For a spec that opens browser contexts of its own, one for each person or device: closes them after each test. A page that
 * is left open goes on asking and drawing beside the next tests of that worker, and it is the page that stands in the report
 * when one of those fails.
 */
export function closesItsPages(): void {
  test.afterEach(async ({ browser, context }) => {
    for (const own of browser.contexts()) if (own !== context) await own.close();
  });
}
