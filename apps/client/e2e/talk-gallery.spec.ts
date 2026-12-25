import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Talk's shared pieces in a real browser (the gallery export, `/gallery-talk`, D-502). Reanimated's web side writes
 * styles itself, so this proves there what the Jest tests prove on native: a piece arrives, ends at rest, and only
 * fades for a person who turned motion down.
 */

interface Pose {
  readonly opacity: number;
  readonly transform: string;
}

/** Presses Play and records the pose of the piece on every frame for `time` ms. */
async function play(page: Page, move: string, time: number): Promise<Pose[]> {
  return page.evaluate(
    async ([name, length]) => {
      const button = [...document.querySelectorAll('[role="button"], button')].find(
        (candidate) => candidate.textContent === `Play ${name}`,
      ) as HTMLElement;
      const before = document.querySelector(`[data-testid^="talk-gallery-move-${name}-"]`)?.getAttribute('data-testid');
      button.click();
      const poses: { opacity: number; transform: string }[] = [];
      const started = performance.now();
      while (performance.now() - started < Number(length)) {
        await new Promise(requestAnimationFrame);
        const piece = document.querySelector(`[data-testid^="talk-gallery-move-${name}-"]`);
        if (piece === null || piece.getAttribute('data-testid') === before) continue;
        const { opacity, transform } = getComputedStyle(piece);
        poses.push({ opacity: Number(opacity), transform });
      }
      return poses;
    },
    [move, String(time)] as const,
  );
}

const still = ['none', 'matrix(1, 0, 0, 1, 0, 0)'];
const open = async (page: Page, query = ''): Promise<Locator> => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/gallery-talk${query}`);
  const gallery = page.getByTestId('ks-talk-gallery');
  await expect(gallery).toBeVisible();
  return gallery;
};

for (const move of ['pop', 'slide']) {
  test(`${move} moves, and ends at rest`, async ({ page }) => {
    await open(page);
    const poses = await play(page, move, 900);
    expect(poses.some(({ transform }) => !still.includes(transform))).toBe(true);
    expect(poses.at(-1)?.opacity).toBe(1);
    expect(still).toContain(poses.at(-1)?.transform);
  });
}

test('everything only fades when the system asks for less motion', async ({ page }) => {
  // The gallery pins the setting from its address, so the system's own setting is turned down too: Reanimated reads
  // that one by itself, and it must not turn our fade into a jump.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '?motion=reduce');
  for (const move of ['pop', 'slide', 'fade']) {
    const poses = await play(page, move, 600);
    for (const { transform } of poses) expect(still).toContain(transform);
    expect(
      poses.some(({ opacity }) => opacity > 0 && opacity < 1),
      `${move} fades`,
    ).toBe(true);
    expect(poses.at(-1)?.opacity).toBe(1);
  }
});

test('every reaction drawing keeps its own colours', async ({ page }) => {
  const gallery = await open(page);
  const names = await gallery.locator('radialGradient').evaluateAll((all) => all.map((one) => one.id));
  expect(names.length).toBeGreaterThan(0);
  expect(new Set(names).size).toBe(names.length);
  const lost = await gallery.locator('svg [fill^="url("]').evaluateAll((shapes) =>
    shapes.flatMap((shape) => {
      const name = /#([^)"']+)/.exec(shape.getAttribute('fill') ?? '')?.[1];
      return name !== undefined && document.getElementById(name) !== null ? [] : [shape.outerHTML];
    }),
  );
  expect(lost).toEqual([]);
});
