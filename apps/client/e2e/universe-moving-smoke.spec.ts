import { expect, test, type Page } from '@playwright/test';
import { landed, openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * Moving between stops in the Universe's new look on trial (Wave 4, part 2, #880): a long pinch crosses several stops,
 * one after another, and an ordinary one still moves one; a trackpad's scroll is followed by the camera and moves a stop
 * once it has turned a step, and a mouse notch is one stop. Each stop crossed is one Back step. The specs wait on what
 * the screen reports (the rail's current stop, the header), never on a moment inside a flight.
 */

const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const current = (page: Page) => rail(page).locator('[aria-current="true"]');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
/**
 * A trackpad's scroll: `count` small wheel events of `deltaY` on the stage, sent in one go as a trackpad sends them
 * (Playwright's own wheel waits between events, and in software drawing the wheel would rest between them).
 */
const scroll = (page: Page, count: number, deltaY: number) =>
  page.getByTestId('voyage-stage').evaluate(
    (stage, [n, dy]) => {
      const box = stage.getBoundingClientRect();
      for (let event = 0; event < n; event += 1)
        stage.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: dy,
            clientX: box.x + box.width / 2,
            clientY: box.y + box.height / 2,
            bubbles: true,
            cancelable: true,
          }),
        );
    },
    [count, deltaY] as const,
  );
const star = (page: Page, n: number) =>
  page.getByRole('button', { name: `CI system ${String(n)}, a star`, exact: true });

async function openAtFirstStars(
  page: Page,
  paths: string[],
  options: { calm?: boolean; size?: { width: number; height: number } } = {},
) {
  await openVoyage(page, paths, {
    ...(options.calm ? { calm: true } : {}),
    ...(options.size ? { size: options.size } : {}),
  });
  await expect(star(page, 0)).toBeVisible({ timeout: 60_000 });
  await landed(page);
}

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });

  /** Two fingers on the stage, `from` px apart, spread or closed to `to` px about a point, then lifted. */
  async function pinch(page: Page, at: { x: number; y: number }, from: number, to: number): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const fingers = (spread: number) => [
      { x: at.x - spread / 2, y: at.y, id: 0 },
      { x: at.x + spread / 2, y: at.y, id: 1 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(from) });
    for (let step = 1; step <= 10; step += 1)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: fingers(from + ((to - from) * step) / 10),
      });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  const over = async (page: Page) => {
    const box = (await star(page, 0).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  test('a long pinch over a star crosses two stops, to one of its planets, and Back comes back one stop at a time', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const paths: string[] = [];
    await openAtFirstStars(page, paths);
    // ×7.5: a step and a span, two stops in: the star, then a planet of it.
    await pinch(page, await over(page), 40, 300);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Planet', { timeout: 30_000 });
    await expect(heading(page, 'CI system 0')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: /^CI planet \d$/ })).toBeVisible();
    await landed(page);
    await shot(page, 'moving-1-two-stops-in');
    // Each stop crossed is one Back step: the planet's Back pill goes to its star, the star's to your universe.
    await page.getByRole('button', { name: 'Back to CI system 0', exact: true }).click();
    await expect(heading(page, 'CI system 0')).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
    expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  });

  test('an ordinary pinch still moves one stop', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtFirstStars(page, []);
    // ×3.7, as the touch-screen spec in the voyage smoke spreads: one stop, the star.
    await pinch(page, await over(page), 60, 220);
    await expect(heading(page, 'CI system 0')).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await page.waitForTimeout(1500);
    await expect(heading(page, 'CI system 0')).toBeVisible();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star');
  });

  test('with reduced motion a long pinch moves one stop, as a key does', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtFirstStars(page, [], { calm: true });
    await pinch(page, await over(page), 40, 300);
    await expect(heading(page, 'CI system 0')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star');
  });
});

test.describe('a desktop, 1440 x 900', () => {
  const size = { width: 1440, height: 900 };

  test('a trackpad’s short scroll moves nothing, and one of a step moves one stop out', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtFirstStars(page, [], { size });
    await star(page, 0).click();
    await expect(heading(page, 'CI system 0')).toBeVisible();
    await landed(page);
    await page.mouse.move(720, 450);
    // Half a step: the camera follows and eases back, and the star stays.
    await scroll(page, 3, 15);
    await page.waitForTimeout(1200);
    await expect(heading(page, 'CI system 0')).toBeVisible();
    // A step's worth of small deltas: one stop out, to your first stars.
    await scroll(page, 10, 20);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
    await expect(heading(page, 'CI system 0')).toHaveCount(0);
  });

  test('two quick mouse notches out from a star move two stops, one after the other', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtFirstStars(page, [], { size });
    await star(page, 0).click();
    await expect(heading(page, 'CI system 0')).toBeVisible();
    await landed(page);
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 120);
    await page.mouse.wheel(0, 120);
    // The star, your first stars, then the whole web.
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe', { timeout: 30_000 });
    await landed(page);
    await shot(page, 'moving-2-two-notches-out');
  });

  test('a mouse button down on the stage ends notches still to move: two quick notches and a click move one stop', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openAtFirstStars(page, [], { size });
    await star(page, 0).click();
    await expect(heading(page, 'CI system 0')).toBeVisible();
    await landed(page);
    // Two notches and a button down in one go, as a quick hand sends them: the second notch is still waiting for the
    // screen to take the first stop when the button comes down.
    await page.getByTestId('voyage-stage').evaluate((stage) => {
      const box = stage.getBoundingClientRect();
      const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height * 0.8, bubbles: true, cancelable: true };
      stage.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 120 }));
      stage.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 120 }));
      stage.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse' }));
    });
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
    await landed(page);
    await page.waitForTimeout(1500);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
  });
});
