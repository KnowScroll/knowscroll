import { expect, test, type Page } from '@playwright/test';
import { historySettled } from './history-settled';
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
const topic = (page: Page, name: string) => page.getByRole('button', { name: `${name}, a star`, exact: true });
const hole = (page: Page) => page.getByRole('button', { name: 'The heart of CI system 0, a black hole', exact: true });
const card = (page: Page) => page.getByTestId('galaxy-hole-card');
const fallIn = (page: Page) => page.getByTestId('galaxy-fall-in');
const skip = (page: Page) => page.getByTestId('galaxy-fall-skip');
const leave = (page: Page) => page.getByTestId('galaxy-fall-leave');
const layer = (page: Page) => page.getByTestId('galaxy-fall');
const backTo = (page: Page, name: string) => page.getByRole('button', { name: `Back to ${name}`, exact: true });

/** A key pressed after the stage has been given the keyboard: for the way to the galaxy, before any fall. */
const press = async (page: Page, key: string): Promise<void> => {
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press(key);
};
/** A key pressed where the keyboard is, as a person's is: it must not be given to the stage first, or a fall that lost it would not show. */
const pressWhereItIs = (page: Page, key: string): Promise<void> => page.keyboard.press(key);

/** Where a stop is: the rail's current stop, once the flight there has landed. */
async function at(page: Page, stop: string): Promise<void> {
  await expect(current(page)).toHaveAttribute('aria-label', `Go to ${stop}`, { timeout: 30_000 });
  await landed(page);
}

/** Opens the Universe at the galaxy CI system 0, where the person left it, and its black hole's card. */
async function toCard(page: Page, size: { width: number; height: number }, calm = false): Promise<string[]> {
  const paths: string[] = [];
  await openVoyage(page, paths, { size, groups: true, galaxy: true, calm, left: 'at CI system 0' });
  await expect(heading(page, 'CI system 0')).toBeVisible({ timeout: 60_000 });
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
  for (let presses = 0; presses < 8; presses += 1) {
    await expect(skip(page).or(leave(page))).toBeVisible({ timeout: 30_000 });
    if (await leave(page).isVisible()) return;
    try {
      await skip(page).click({ timeout: 10_000 });
    } catch (error) {
      // Each step also ends by itself: the plunge can run out as the press is on its way, and "Skip" goes with it.
      if (!(await leave(page).isVisible())) throw error;
    }
  }
  await expect(leave(page)).toBeVisible({ timeout: 30_000 });
}

/** The file the fall's stage comes in: the export names it after its module. */
const FALL_CODE = /\/galaxy-fall-stage-[\da-f]+\.js$/;

/** Every request for the fall's code. While `arrives` says no it fails, as it would offline or after a newer deploy. */
async function fallCodeRequests(page: Page, arrives: () => boolean = () => true): Promise<string[]> {
  const asked: string[] = [];
  await page.route(FALL_CODE, (route) => {
    asked.push(route.request().url());
    return arrives() ? route.continue() : route.abort();
  });
  return asked;
}

const PHONE = { width: 390, height: 844 };

for (const [label, size] of [
  ['on a phone', PHONE],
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
      // A wheel notch (and a trackpad's pinch, the wheel with Ctrl) is no stop's to take while it falls: the fall is not dropped.
      await page.mouse.move(size.width / 2, size.height / 2);
      await page.mouse.wheel(0, 300);
      await page.mouse.wheel(0, 300);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -300);
      await page.keyboard.up('Control');
      await expect(layer(page)).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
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
      // The keyboard is the stage's again with no click on it: a key goes in a stop and another comes back, straight after the fall.
      await pressWhereItIs(page, '+');
      await at(page, 'Star');
      await pressWhereItIs(page, '-');
      await at(page, 'Galaxy');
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
  });
}

// Where Back and Escape go is the same code at every size, so the whole journey is on the phone; the desktop's card, which stands
// elsewhere, has the short one after it.
test('Back and Escape go back before the plunge, to the hole’s card with the keyboard in it; Escape leaves from inside overhead, to the galaxy with the keys live', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await toCard(page, PHONE);
  await fallIn(page).click();
  await expect(layer(page)).toBeVisible();
  // Back (the header's pill) before the plunge: the fall ends, the person is at the hole stop, its card comes back and has the keyboard.
  await backTo(page, 'CI system 0').click();
  await expect(layer(page)).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toBeFocused();
  await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
  await landed(page);
  await at(page, 'Galaxy');
  // Again, and Escape from the keyboard in the pull does the same.
  await fallIn(page).click();
  await expect(layer(page)).toBeVisible();
  await expect(skip(page)).toBeVisible();
  await pressWhereItIs(page, 'Escape');
  await expect(layer(page)).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toBeFocused();
  await at(page, 'Galaxy');
  // And once more, to the inside; Escape leaves overhead: out by the jet, to the galaxy, where a key is heard at once.
  await fallIn(page).click();
  await expect(layer(page)).toBeVisible();
  await skipToInside(page);
  await pressWhereItIs(page, 'Escape');
  await expect(layer(page)).toHaveCount(0, { timeout: 60_000 });
  await at(page, 'Galaxy');
  await expect(heading(page, 'CI system 0')).toBeVisible();
  await expect(hole(page)).toBeVisible();
  await pressWhereItIs(page, '-');
  await at(page, 'Cluster');
});

test('on a desktop Escape before the plunge brings the hole’s card back with the keyboard in it', async ({ page }) => {
  test.setTimeout(300_000);
  // The way to the card is drawn at once; the fall itself moves, or there would be nothing to call off.
  await toCard(page, { width: 1440, height: 900 }, true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await fallIn(page).click();
  await expect(skip(page)).toBeVisible();
  await pressWhereItIs(page, 'Escape');
  await expect(layer(page)).toHaveCount(0);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toBeFocused();
  await expect(heading(page, 'The heart of CI system 0')).toBeVisible();
});

test.describe('with motion reduced', () => {
  // No loop draws there: a frame is drawn only when asked for, and the fall begins from a drawn frame.
  test('"Fall in" shows the inside at once, with no step to skip, and leaving cuts to the galaxy', async ({ page }) => {
    test.setTimeout(300_000);
    await toCard(page, PHONE, true);
    await fallIn(page).click();
    await expect(leave(page)).toBeInViewport();
    await expect(skip(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByTestId('universe-galaxy-line')).toHaveText(
      'Inside the black hole of CI system 0 · drag to look round',
    );
    await leave(page).click();
    await expect(layer(page)).toHaveCount(0);
    await at(page, 'Galaxy');
    await expect(heading(page, 'CI system 0')).toBeVisible();
    await expect(hole(page)).toBeVisible();
  });
});

test.describe('the fall’s code, fetched on demand', () => {
  test('where it does not arrive the card offers no fall and the Universe works on; a later visit to the hole gets it, once', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    let arrives = false;
    const asked = await fallCodeRequests(page, () => arrives);
    await toCard(page, PHONE);
    // Asked for as the Universe came and again at the hole, and not to be had: the card is the one with no fall in it.
    await expect.poll(() => asked.length).toBeGreaterThanOrEqual(2);
    await expect(fallIn(page)).toHaveCount(0);
    await expect(card(page)).not.toContainText('Fall in');
    // The Universe works on: the card closes, and the hole is still a button.
    await card(page).getByRole('button', { name: 'Close' }).click();
    await expect(card(page)).toHaveCount(0);
    await at(page, 'Galaxy');
    await expect(topic(page, 'CI planet 2')).toBeInViewport();
    // The connection is back: the next visit to the hole gets the code, and the fall plays.
    arrives = true;
    await hole(page).click();
    await expect(card(page)).toBeVisible();
    await expect(fallIn(page)).toBeVisible();
    const fetched = asked.length;
    await fallIn(page).click();
    await expect(layer(page)).toBeVisible();
    await backTo(page, 'CI system 0').click();
    await expect(layer(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible();
    // Once it is here, leaving the hole and coming back fetches nothing.
    await card(page).getByRole('button', { name: 'Close' }).click();
    await at(page, 'Galaxy');
    await hole(page).click();
    await expect(fallIn(page)).toBeVisible();
    expect(asked).toHaveLength(fetched);
  });

  test('it is fetched once though the stage goes and comes back, and never where Simple drawing stands', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const asked = await fallCodeRequests(page);
    await openVoyage(page, [], { size: { width: 1440, height: 900 }, groups: true, galaxy: true });
    await expect(heading(page, 'CI supercluster B')).toBeVisible({ timeout: 60_000 });
    // The new look with a galaxy fetches it: without this the check below could pass by looking for the wrong file.
    await expect.poll(() => asked.length).toBe(1);
    const simpleDrawing = async () => {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('switch', { name: 'Simple drawing', exact: true }).click();
    };
    // On and off again: the voyage stage goes and comes back, and has the code already.
    await simpleDrawing();
    await page.getByRole('button', { name: 'Return to map', exact: true }).click();
    await expect(page.getByTestId('voyage-stage')).toHaveCount(0);
    await simpleDrawing();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('voyage-stage')).toBeVisible();
    await expect(heading(page, 'CI supercluster B')).toBeVisible();
    // Simple drawing is remembered on the device: the page opens as the plain lists, and asks for nothing of the fall's.
    await simpleDrawing();
    await page.getByRole('button', { name: 'Return to map', exact: true }).click();
    await expect(page.getByTestId('universe-simple')).toBeVisible();
    expect(asked).toHaveLength(1);
    await historySettled(page);
    await page.reload();
    await expect(page.getByTestId('universe-simple')).toBeVisible({ timeout: 60_000 });
    expect(asked).toHaveLength(1);
  });

  test('it is not fetched in the old look, which has no fall', async ({ page }) => {
    test.setTimeout(300_000);
    const asked = await fallCodeRequests(page);
    await openVoyage(page, [], { size: PHONE, trial: false, groups: true, galaxy: true });
    await expect(page.getByTestId('universe-map')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible();
    await expect(page.getByTestId('voyage-stage')).toHaveCount(0);
    expect(asked).toEqual([]);
  });
});
