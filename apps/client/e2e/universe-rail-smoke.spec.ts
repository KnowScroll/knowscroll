import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { tapOrbitingTarget } from './orbiting-target';
import { landed, openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * The level rail of the Universe's Round 7.3 look on trial (#811): at the right edge, one dot per stop you can go to
 * from where you are, the current one named; each is a button "Go to …" that flies there. With the switch off there is
 * no rail.
 */
const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const stop = (page: Page, name: string) => rail(page).getByRole('button', { name: `Go to ${name}`, exact: true });
const listed = (page: Page): Promise<(string | null)[]> =>
  rail(page)
    .getByRole('button')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
const current = (page: Page) => rail(page).locator('[aria-current="true"]');

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ rule: v.id, nodes: v.nodes.map((node) => node.target.join(' ')) }));
}

for (const size of [
  { name: 'a phone', width: 390, height: 844, calm: false },
  // The same journey in the desktop's layout: the flights are the phone's, and here each stop is drawn at once.
  { name: 'a desktop', width: 1440, height: 900, calm: true },
] as const)
  test(`on ${size.name} the rail lists the stops you can reach, names the current one and flies to the one tapped`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const paths: string[] = [];
    await openVoyage(page, paths, { size, rooms: true, calm: size.calm });
    const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
    await expect(system).toBeVisible({ timeout: 60_000 });
    await landed(page);
    // Your own universe has the whole web as a stop above your first stars ("Universe" is the web).
    expect(await listed(page)).toEqual(['Go to Other universes', 'Go to Universe', 'Go to First stars']);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
    await expect(current(page)).toContainText('First stars');
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, `rail-${String(size.width)}-1-universe`);

    await system.click();
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star', { timeout: 30_000 });
    await landed(page);
    expect(await listed(page)).toEqual(['Go to Other universes', 'Go to Universe', 'Go to First stars', 'Go to Star']);

    const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
    await tapOrbitingTarget(planet);
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Planet', { timeout: 30_000 });
    await landed(page);
    // At a planet of your own the ground is one stop down, and the rail goes there.
    expect(await listed(page)).toEqual([
      'Go to Other universes',
      'Go to Universe',
      'Go to First stars',
      'Go to Star',
      'Go to Planet',
      'Go to Ground',
    ]);
    await shot(page, `rail-${String(size.width)}-2-planet`);
    await stop(page, 'Ground').click();
    await expect(page.getByRole('button', { name: 'Map of CI planet 2' })).toBeVisible({ timeout: 30_000 });
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Ground');
    await landed(page);
    // The rail keeps names off what it draws, never off the pill under the landed ship.
    await expect(page.getByText('CI region 4 · you are here')).toBeVisible({ timeout: 30_000 });

    // From the ground, the star in one flight; then the whole universe.
    await stop(page, 'Star').click();
    await expect(page.getByRole('heading', { name: 'CI system 0' })).toBeVisible({ timeout: 30_000 });
    await landed(page);
    await stop(page, 'First stars').click();
    await expect(page.getByRole('heading', { name: 'Your universe' })).toBeVisible({ timeout: 30_000 });
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
    await landed(page);
    expect(await listed(page)).toEqual(['Go to Other universes', 'Go to Universe', 'Go to First stars']);
    await shot(page, `rail-${String(size.width)}-3-universe-again`);

    // Looking around writes nothing.
    expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  });

test('with reduced motion the rail goes to a stop at once', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { calm: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await system.click();
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star', { timeout: 30_000 });
  await stop(page, 'First stars').click();
  await expect(page.getByRole('heading', { name: 'Your universe' })).toBeVisible({ timeout: 30_000 });
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars');
});

test('with the switch off there is no rail', async ({ page }) => {
  test.setTimeout(120_000);
  await openVoyage(page, [], { trial: false });
  await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('voyage-rail')).toHaveCount(0);
});

test('the Universe keys still work after a click on the rail, and leave a field being typed in alone (#932)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { size: { width: 1440, height: 900 }, calm: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await system.click();
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star', { timeout: 30_000 });
  await landed(page);
  // Focus is now on a button of the Universe's own, not the stage: `-` still climbs one stop, and `+` goes back in.
  await stop(page, 'Star').click();
  await expect(stop(page, 'Star')).toBeFocused();
  await page.keyboard.press('-');
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to First stars', { timeout: 30_000 });
  await landed(page);
  await expect(page.getByRole('heading', { name: 'Your universe' })).toBeVisible();

  // Enter on a focused button still presses it: the rail's stop flies there.
  await stop(page, 'Universe').focus();
  await page.keyboard.press('Enter');
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe', { timeout: 30_000 });
  await landed(page);

  // Typing in the search field is the person's: letters and `-` reach the field, and the camera stays where it is.
  await page.keyboard.press('/');
  const field = page.getByRole('searchbox');
  await expect(field).toBeVisible();
  await field.focus();
  await page.keyboard.type('w-s');
  await expect(field).toHaveValue('w-s');
  await expect(current(page)).toHaveAttribute('aria-label', 'Go to Universe');
});

/** Every control the person presses to move around the Universe, which is drawn 44 px tall, answers a 48 px press area. */
for (const size of [
  // The narrowest is measured while everything moves; the other stands still.
  { width: 320, height: 640, calm: false },
  { width: 390, height: 844, calm: true },
] as const)
  test(`at ${String(size.width)} wide the rail, the header pills and the chips have a 48 px press area, drawn as before (#932)`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openVoyage(page, [], { size, calm: size.calm, left: 'at CI system 0' });
    await expect(current(page)).toHaveAttribute('aria-label', 'Go to Star', { timeout: 60_000 });
    await landed(page);
    // For each button: the drawn box, and the box that answers a press (the drawing plus the unseen reach inside it).
    const pressAreas = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="press-reach"]')].map((reach) => {
        const button = reach.parentElement!;
        const drawn = button.getBoundingClientRect();
        const press = reach.getBoundingClientRect();
        const top = Math.min(drawn.top, press.top);
        const bottom = Math.max(drawn.bottom, press.bottom);
        // A press anywhere in the reach, just outside the drawing, lands on this button.
        const probe = document.elementFromPoint(drawn.left + drawn.width / 2, drawn.top - 1.5);
        return {
          name: button.getAttribute('aria-label') ?? button.textContent ?? '',
          drawnHeight: Math.round(drawn.height),
          pressHeight: Math.round(bottom - top),
          reachLandsOnButton: probe !== null && button.contains(probe),
        };
      }),
    );
    expect(pressAreas.length).toBeGreaterThanOrEqual(5);
    for (const area of pressAreas) {
      expect(area.pressHeight, area.name).toBeGreaterThanOrEqual(48);
      expect(area.drawnHeight, area.name).toBeLessThan(48);
      expect(area.reachLandsOnButton, area.name).toBe(true);
    }
    for (const name of ['Go to Star', 'Go to First stars', 'List view'])
      expect(pressAreas.map((area) => area.name)).toContain(name);
  });
