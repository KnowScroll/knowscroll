import { expect, test, type Page } from '@playwright/test';
import { landed, openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * The fall into a galaxy's black hole, in the person's own Universe (#983, part of #928): from the hole's card, "Fall in" plays
 * the edge, the pull, the dive and the plunge, then the inside; leaving comes out at the galaxy, and the stage is the person's again.
 * CI system 0 has become a galaxy (the fixture's `galaxy`). The real data gives the hole and its stars no question yet, so the inside
 * shows none. The specs wait on what the screen says (the header, a button), never on a moment inside the animation, and press
 * "Skip" to go ahead where the next step is not what they check.
 */

const rail = (page: Page) => page.getByRole('toolbar', { name: /^Where you are/ });
const current = (page: Page) => rail(page).locator('[aria-current="true"]');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const groupButton = (page: Page, name: string, level: 'supercluster' | 'cluster') =>
  page.getByRole('button', { name: `${name}, a ${level}`, exact: true });
const star = (page: Page, n: number) =>
  page.getByRole('button', { name: `CI system ${String(n)}, a star`, exact: true });
const topic = (page: Page, name: string) => page.getByRole('button', { name: `${name}, a star`, exact: true });
const hole = (page: Page) => page.getByRole('button', { name: 'The heart of CI system 0, a black hole', exact: true });
const card = (page: Page) => page.getByTestId('galaxy-hole-card');
const fallIn = (page: Page) => page.getByTestId('galaxy-fall-in');
const skip = (page: Page) => page.getByTestId('galaxy-fall-skip');
const leave = (page: Page) => page.getByTestId('galaxy-fall-leave');
const layer = (page: Page) => page.getByTestId('galaxy-fall');
const backTo = (page: Page, name: string) => page.getByRole('button', { name: `Back to ${name}`, exact: true });

const press = async (page: Page, key: string): Promise<void> => {
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press(key);
};

/** Where a stop is: the rail's current stop, once the flight there has landed. */
async function at(page: Page, stop: string): Promise<void> {
  await expect(current(page)).toHaveAttribute('aria-label', `Go to ${stop}`, { timeout: 30_000 });
  await landed(page);
}

/** From the home supercluster to the galaxy CI system 0, and its black hole's card: out to the universe, in by its groups. */
async function toCard(page: Page, size: { width: number; height: number }): Promise<string[]> {
  const paths: string[] = [];
  await openVoyage(page, paths, { size, groups: true, galaxy: true });
  await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
  await landed(page);
  await press(page, '-');
  await at(page, 'Universe');
  await groupButton(page, 'CI supercluster A', 'supercluster').click();
  await at(page, 'Supercluster');
  await groupButton(page, 'CI cluster A1', 'cluster').click();
  await at(page, 'Cluster');
  await expect(star(page, 0)).toBeVisible();
  await star(page, 0).click();
  await at(page, 'Galaxy');
  await expect(hole(page)).toBeInViewport();
  await hole(page).click();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toBeInViewport();
  await at(page, 'Galaxy');
  return paths;
}

/** Presses "Skip" until the inside stands (the plunge is the last step it goes ahead from). */
async function skipToInside(page: Page): Promise<void> {
  for (let tries = 0; tries < 8 && (await leave(page).count()) === 0; tries += 1) {
    if (await skip(page).count()) await skip(page).click({ timeout: 10_000 });
    else await page.waitForTimeout(250);
  }
  await expect(leave(page)).toBeVisible({ timeout: 30_000 });
}

for (const [label, size] of [
  ['on a phone', { width: 390, height: 844 }],
  ['on a desktop', { width: 1440, height: 900 }],
] as const) {
  test.describe(label, () => {
    test('"Fall in" goes through the pull and the plunge to the inside, and leaving comes out at the galaxy with the stage live', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      const paths = await toCard(page, size);
      // The card offers the fall, and says nothing is unbuilt.
      await expect(page.getByText(/not built yet|next session/i)).toHaveCount(0);
      await expect(fallIn(page)).toBeVisible();
      await fallIn(page).click();
      // The card and the rail are put away and the fall's layer is over the sky, on its first step with a way to go ahead.
      await expect(card(page)).toHaveCount(0);
      await expect(layer(page)).toBeVisible();
      await expect(skip(page)).toBeVisible();
      await expect(skip(page)).toBeInViewport();
      await expect(rail(page)).toHaveCount(0);
      await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
      await shot(page, `fall-1-edge-${label.replace(/\W+/g, '-')}`);
      await skipToInside(page);
      // Inside: the header says where you are, there is no question to take (the real data gives none), and the way out is a button.
      await expect(page.getByTestId('universe-galaxy-line')).toHaveText(
        'Inside the black hole of CI system 0 · drag to look round',
      );
      await expect(page.getByTestId(/^galaxy-question-/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'The way out, overhead' })).toBeVisible();
      await expect(leave(page)).toBeInViewport();
      await shot(page, `fall-2-inside-${label.replace(/\W+/g, '-')}`);
      // Leaving flies out through the jet to the galaxy; the layer is gone and the card with it.
      await leave(page).click();
      await expect(layer(page)).toHaveCount(0, { timeout: 60_000 });
      await at(page, 'Galaxy');
      await expect(card(page)).toHaveCount(0);
      await expect(heading(page, 'CI system 0')).toBeVisible();
      await expect(page.getByTestId('universe-galaxy-line')).toHaveText(
        'A galaxy · 2 stars turning round one black hole',
      );
      // The stage is live: the hole is a button again, a star is taken by its button, Back comes up, and the keys move a stop.
      await expect(hole(page)).toBeVisible();
      await expect(topic(page, 'CI planet 2')).toBeInViewport();
      await topic(page, 'CI planet 2').click();
      await at(page, 'Star');
      await expect(heading(page, 'CI planet 2')).toBeVisible();
      await backTo(page, 'CI system 0').click();
      await at(page, 'Galaxy');
      await press(page, '-');
      await at(page, 'Cluster');
      // Nothing but the fixture's own reads was asked of the server.
      expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
    });

    test('Back goes back before the plunge, to the hole’s card; Escape leaves from inside overhead, to the galaxy', async ({
      page,
    }) => {
      test.setTimeout(300_000);
      await toCard(page, size);
      await fallIn(page).click();
      await expect(layer(page)).toBeVisible();
      // Back (the header's pill) before the plunge: the fall ends, the person is at the hole stop and its card comes back.
      await backTo(page, 'CI system 0').click();
      await expect(layer(page)).toHaveCount(0);
      await expect(card(page)).toBeVisible();
      await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
      await landed(page);
      await at(page, 'Galaxy');
      // Again, to the inside; Escape leaves overhead: out by the jet, to the galaxy.
      await fallIn(page).click();
      await expect(layer(page)).toBeVisible();
      await skipToInside(page);
      await page.keyboard.press('Escape');
      await expect(layer(page)).toHaveCount(0, { timeout: 60_000 });
      await at(page, 'Galaxy');
      await expect(heading(page, 'CI system 0')).toBeVisible();
      await expect(hole(page)).toBeVisible();
    });
  });
}
