import { expect, test, type Locator, type Page } from '@playwright/test';
import { landed, MEMBER_ROOM_ID, openVoyage, shot, VOYAGE_READS } from './voyage-fixture';

/**
 * The mock's play in your own Universe on trial (Wave 4, #879): at a star, a finger on the sun drags it and its planets
 * trail after it on springs, and it glides home when let go; a finger on a planet pulls it on a rubber band that snaps
 * back; a finger held still on empty sky, then moved, stirs the dust instead of turning the view; a press on a station
 * flies the ship to its side and then opens the room. The keys do the same on a desktop. It is play: nothing is stored,
 * every request is a read, and a body let go is back where the scene built it.
 *
 * The bodies have no buttons of their own beyond their places' (a star's sun has none at its stop), so the specs follow a
 * planet's named button, which stands where the planet is drawn, and wait on where it is, never on a moment of a spring.
 */

const planetButton = (page: Page, n: number) =>
  page.getByRole('button', { name: `CI planet ${String(n)}, a planet`, exact: true });
const centreOf = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** Where a planet is drawn: just above its written name (the button is kept clear of its neighbours and may stand aside). */
const planetAt = async (page: Page, n: number) => {
  const name = (await page.getByText(`CI planet ${String(n)}`, { exact: true }).boundingBox())!;
  return { x: name.x + name.width / 2, y: name.y - 16 };
};

async function openAtStar(
  page: Page,
  paths: string[],
  options: { size?: { width: number; height: number }; calm?: boolean; rooms?: boolean } = {},
) {
  await openVoyage(page, paths, {
    ...(options.size ? { size: options.size } : {}),
    ...(options.calm ? { calm: true } : {}),
    ...(options.rooms ? { rooms: true } : {}),
  });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await landed(page);
  await system.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  await landed(page);
  await expect(planetButton(page, 3)).toBeVisible({ timeout: 30_000 });
}

/** The middle of the stage, where a star's sun stands at its stop (`STOPS.star.heldAt`, half the height). */
const sunOf = async (page: Page) => {
  const stage = (await page.getByTestId('voyage-stage').boundingBox())!;
  return { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
};

test('at a star a finger drags the sun, its planets follow, and it glides home when let go', async ({ page }) => {
  test.setTimeout(180_000);
  const paths: string[] = [];
  await openAtStar(page, paths);
  const sun = await sunOf(page);
  const before = await centreOf(planetButton(page, 3));
  await page.mouse.move(sun.x, sun.y);
  await page.mouse.down();
  await page.mouse.move(sun.x + 90, sun.y + 60, { steps: 10 });
  // The planets trail on springs: once they have caught up, the planet has come the hand's way with its sun.
  await expect
    .poll(async () => {
      const now = await centreOf(planetButton(page, 3));
      return now.x - before.x > 45 && now.y - before.y > 30;
    })
    .toBe(true);
  await shot(page, 'play-1-sun-held');
  await page.mouse.up();
  // Let go, the sun glides home and the planet with it, to where it was (it orbits slowly meanwhile).
  await expect
    .poll(async () => {
      const now = await centreOf(planetButton(page, 3));
      return Math.hypot(now.x - before.x, now.y - before.y) < 24;
    })
    .toBe(true);
  await shot(page, 'play-2-sun-home');
  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
});

test('a planet pulled on its rubber band snaps back to its lane, and the view does not turn', async ({ page }) => {
  test.setTimeout(180_000);
  await openAtStar(page, []);
  const from = await planetAt(page, 3);
  const before = await centreOf(planetButton(page, 3));
  const other = await centreOf(planetButton(page, 2));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 100, from.y + 80, { steps: 10 });
  // A pull is not a turn: the other planet is where it was a moment ago (it only orbits on, slowly).
  const otherNow = await centreOf(planetButton(page, 2));
  expect(Math.hypot(otherNow.x - other.x, otherNow.y - other.y)).toBeLessThan(12);
  // The band gives less the further it is pulled: the planet comes some of the way, never all of it.
  await expect
    .poll(async () => {
      const now = await centreOf(planetButton(page, 3));
      return before.x - now.x > 20 && now.y - before.y > 15 && before.x - now.x < 100;
    })
    .toBe(true);
  const held = await centreOf(planetButton(page, 3));
  await shot(page, 'play-3-planet-pulled');
  await page.mouse.up();
  // Let go, it snaps back to its lane: most of the way back to where it was, which it has meanwhile orbited on from
  // (on a slow runner by twenty points or more; with reduced motion, below, it is back exactly).
  const pulled = Math.hypot(held.x - before.x, held.y - before.y);
  await expect
    .poll(async () => {
      const now = await centreOf(planetButton(page, 3));
      return Math.hypot(now.x - before.x, now.y - before.y) < pulled / 2;
    })
    .toBe(true);
});

test('a finger held still on empty sky then moved stirs the dust instead of turning the view', async ({ page }) => {
  test.setTimeout(180_000);
  const paths: string[] = [];
  await openVoyage(page, paths, {});
  // A star off the middle: a turn of the view swings it round, where the star in the middle would barely move.
  const star = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(star).toBeVisible({ timeout: 60_000 });
  await landed(page);
  const stage = (await page.getByTestId('voyage-stage').boundingBox())!;
  // Empty sky between the stars and the ship.
  const sky = { x: stage.x + stage.width * 0.5, y: stage.y + stage.height * 0.6 };
  const before = await centreOf(star);
  await page.mouse.move(sky.x, sky.y);
  await page.mouse.down();
  await page.waitForTimeout(450);
  for (let step = 1; step <= 24; step += 1) {
    const turn = (step / 24) * Math.PI * 2;
    await page.mouse.move(sky.x + Math.cos(turn) * 70, sky.y + Math.sin(turn) * 70);
  }
  await shot(page, 'play-4-stirring');
  await page.mouse.up();
  const after = await centreOf(star);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(6);

  // The same move made at once (no rest) turns the view, as it always has.
  await page.mouse.move(sky.x, sky.y);
  await page.mouse.down();
  await page.mouse.move(sky.x + 120, sky.y, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const now = await centreOf(star);
      return Math.hypot(now.x - before.x, now.y - before.y);
    })
    .toBeGreaterThan(15);
  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
});

test('a press on a station flies the ship to its side, then opens the room', async ({ page }) => {
  test.setTimeout(180_000);
  await openAtStar(page, [], { rooms: true });
  const member = page.getByRole('button', { name: 'CI room, a room', exact: true });
  await expect(member).toBeVisible({ timeout: 30_000 });
  // The room's own screen reads what this Universe fixture does not answer: those reads are turned away, not failed.
  await page.route('**/v1/**', (route) =>
    VOYAGE_READS.has(new URL(route.request().url()).pathname) ? route.fallback() : route.abort(),
  );
  await member.click();
  // The room is not kept waiting: it opens once the ship has docked, and at the latest a little over a second on.
  await expect(page).toHaveURL(new RegExp(MEMBER_ROOM_ID), { timeout: 5_000 });
});

test.describe('a desktop, 1440 x 900', () => {
  const size = { width: 1440, height: 900 };

  test('I J K L move the sun and the hints name the play’s keys at a star', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtStar(page, [], { size });
    const hints = page.getByTestId('universe-key-hints');
    await expect(hints).toContainText('move the sun');
    await expect(hints).toContainText('pull a planet');
    await expect(hints).toContainText('stir the dust');
    const before = await centreOf(planetButton(page, 3));
    await page.getByTestId('voyage-stage').focus();
    for (let press = 0; press < 4; press += 1) await page.keyboard.press('l');
    await expect.poll(async () => (await centreOf(planetButton(page, 3))).x - before.x).toBeGreaterThan(40);
  });

  test('with reduced motion the keys move the sun and pull a planet in still frames, each home once the keys rest', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    // Under reduced motion nothing orbits, so home is exactly where each planet was.
    await openAtStar(page, [], { size, calm: true });
    const before = [await centreOf(planetButton(page, 2)), await centreOf(planetButton(page, 3))];
    const away = async () => {
      const now = [await centreOf(planetButton(page, 2)), await centreOf(planetButton(page, 3))];
      return Math.max(...now.map((at, index) => Math.hypot(at.x - before[index]!.x, at.y - before[index]!.y)));
    };
    await page.getByTestId('voyage-stage').focus();
    for (let press = 0; press < 4; press += 1) await page.keyboard.press('l');
    // Four presses of 22 points: the planets go with their sun, as one.
    await expect.poll(async () => (await centreOf(planetButton(page, 3))).x - before[1]!.x).toBeGreaterThan(80);
    await expect.poll(away).toBeLessThan(2);
    await page.keyboard.press('p');
    await expect.poll(away).toBeGreaterThan(20);
    await expect.poll(away).toBeLessThan(2);
  });

  test('at your first stars only T is offered, and it stirs the dust without turning the view', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], { size });
    const star = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
    await expect(star).toBeVisible({ timeout: 60_000 });
    await landed(page);
    const hints = page.getByTestId('universe-key-hints');
    await expect(hints).toContainText('stir the dust');
    await expect(hints).not.toContainText('move the sun');
    const before = await centreOf(star);
    await page.getByTestId('voyage-stage').focus();
    await page.keyboard.press('t');
    // The frame-rate readout's touch line (on in this fixture) says what the keys did.
    await expect(page.getByTestId('universe-frame-rate')).toContainText('dust stirred by the key');
    const after = await centreOf(star);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(4);
  });
});

test.describe('with reduced motion', () => {
  test('the sun moves with the hand and is home the moment it is let go, with no springs', async ({ page }) => {
    test.setTimeout(180_000);
    await openAtStar(page, [], { calm: true });
    const sun = await sunOf(page);
    const before = await centreOf(planetButton(page, 3));
    await page.mouse.move(sun.x, sun.y);
    await page.mouse.down();
    await page.mouse.move(sun.x + 90, sun.y + 60, { steps: 8 });
    // No springs: the planet is already where the hand took the sun, in the still frame.
    await expect
      .poll(async () => {
        const now = await centreOf(planetButton(page, 3));
        return Math.hypot(now.x - before.x - 90, now.y - before.y - 60);
      })
      .toBeLessThan(16);
    await page.mouse.up();
    await expect
      .poll(async () => {
        const now = await centreOf(planetButton(page, 3));
        return Math.hypot(now.x - before.x, now.y - before.y);
      })
      .toBeLessThan(4);
  });
});
