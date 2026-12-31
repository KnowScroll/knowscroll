import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixtureAccount, fixtureId } from '../features/universe/universe.fixture';
import { tapOrbitingTarget } from './orbiting-target';
import {
  flightLines,
  frameLine,
  frameStamps,
  keepNoteLines,
  landed,
  MEMBER_ROOM_ID,
  notesSeen,
  openVoyage,
  SECOND_ROOM_ID,
  programCounts,
  readoutOf,
  serveStationRoom,
  shot,
  VOYAGE_READS,
} from './voyage-fixture';

/** How much of each flight is measured: its first 3 s, about the longest flight between two neighbouring stops. */
const FLIGHT_MS = 3000;

/** The frames of the flight that started after stamp number `from`. */
async function flightFrom(page: Page, from: number): Promise<string> {
  const stamps = (await frameStamps(page)).slice(from);
  const start = stamps[0] ?? 0;
  return frameLine(stamps.filter((stamp) => stamp - start <= FLIGHT_MS));
}

/**
 * The Universe's Round 7.3 look on trial (#811), in a real browser with a real WebGL 2 context over authored HTTP
 * fixtures: with "Try the new Universe" on, one camera flies from the whole universe to a star, a planet and its
 * ground; every place is still a named button over the canvas; the Back pill climbs one stop at a time; land not
 * reached yet is never read out; and browsing sends no write. With the switch off the Universe is as it was.
 */
test('flies from the whole universe to a star, a planet and its ground, and climbs back one stop at a time', async ({
  page,
}, testInfo) => {
  // Every flight is drawn in software here, at a few frames a second when the runner is busy.
  test.setTimeout(240_000);
  const paths: string[] = [];
  await openVoyage(page, paths, { stamps: true, programs: true });
  await expect(page.getByTestId('voyage-stage')).toBeVisible({ timeout: 60_000 });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('universe-simple')).toHaveCount(0);
  await page.waitForTimeout(2500);
  const programsAtRest = await programCounts(page);
  const numbers = [`universe: ${await readoutOf(page)}`];
  await shot(page, 'voyage-1-universe');

  const flights: string[] = [];
  let from = (await frameStamps(page)).length;
  await system.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
  await expect(planet).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3500);
  flights.push(`to the star: ${await flightFrom(page, from)}`);
  numbers.push(`star: ${await readoutOf(page)}`);
  await shot(page, 'voyage-2-star');

  from = (await frameStamps(page)).length;
  await landed(page);
  await tapOrbitingTarget(planet);
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
  await page.waitForTimeout(3500);
  flights.push(`to the planet: ${await flightFrom(page, from)}`);
  await shot(page, 'voyage-3-planet');
  // The globe turns slowly: some of its regions face you, each a named button.
  await expect(page.getByRole('button', { name: /^CI region \d, a region$/ }).first()).toBeVisible({ timeout: 30_000 });
  numbers.push(`planet: ${await readoutOf(page)}`);

  // One stop in by key: the camera falls to the ground on the same world.
  await page.getByTestId('voyage-stage').focus();
  from = (await frameStamps(page)).length;
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'Back to CI planet 2', exact: true })).toBeVisible();
  await page.waitForTimeout(3500);
  flights.push(`to the ground: ${await flightFrom(page, from)}`);
  numbers.push(`ground: ${await readoutOf(page)}`);
  await shot(page, 'voyage-4-ground');
  // On the ground the camera has come down over the first formed region.
  await expect(page.getByRole('button', { name: 'CI region 4, a region', exact: true })).toBeVisible();
  // The ship is landed on that region, and the pill says so (the screen shows it once the ship has come back from the flight).
  await expect(page.getByText('CI region 4 · you are here', { exact: true })).toBeVisible({ timeout: 30_000 });

  // Land not reached yet is drawn grey but never named, read out or given a button: the only regions are the formed ones.
  const tree = await page.locator('body').ariaSnapshot();
  expect(tree).not.toMatch(/uncharted|not reached|unreached|locked|grey|gray/i);
  const regions = await page
    .getByRole('button', { name: /, a region$/ })
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
  expect(regions.length).toBeGreaterThan(0);
  for (const name of regions) expect(name).toMatch(/^CI region [4-7], a region$/);

  // The Back pill climbs one stop: the ground to the planet, the planet to the star, the star to the universe.
  from = (await frameStamps(page)).length;
  await page.getByRole('button', { name: 'Back to CI planet 2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to CI system 0', exact: true })).toBeVisible();
  await page.waitForTimeout(3500);
  flights.push(`up to the planet: ${await flightFrom(page, from)}`);
  await page.getByRole('button', { name: 'Back to CI system 0', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
  await expect(system).toBeVisible({ timeout: 30_000 });

  // No flight rebuilds the scene: a rebuild frees every shader program and links it again, a stall mid-flight.
  const programs = await programCounts(page);
  expect(programs.deleted - programsAtRest.deleted).toBe(0);

  expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  const linked = programs.linked - programsAtRest.linked;
  const line = `voyage (web, 390x844, software WebGL): stops ${numbers.join(' | ')}; flights ${flights.join(' | ')}; programs linked in flight ${linked}`;
  // eslint-disable-next-line no-console -- the numbers go in the pull request
  console.log(line);
  await testInfo.attach('voyage-frame-numbers', { body: line, contentType: 'text/plain' });
});

test('a flight says where it is going while it flies, and the line goes when it lands', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { flightLines: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await system.click();
  // What the line said is kept as it appears, so the test never has to catch a moment inside the flight. (Skipping a
  // flight is the driver's, tested with its unit tests.)
  await expect.poll(() => flightLines(page), { timeout: 30_000 }).toEqual(['Going to CI system 0 · tap to skip']);
  await landed(page);
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible();
});

test('with reduced motion every stop is drawn at once, and the globe’s regions are still there', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { calm: true });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click({ timeout: 60_000 });
  const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
  await expect(planet).toBeVisible({ timeout: 30_000 });
  await planet.click();
  await shot(page, 'voyage-5-planet-reduced-motion');
  await expect(page.getByRole('button', { name: /^CI region \d, a region$/ }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'CI region 4, a region', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await shot(page, 'voyage-5-ground-reduced-motion');
});

test('Escape on the ground climbs one stop, to the planet’s globe, as the Back pill does', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { calm: true });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click({ timeout: 60_000 });
  await page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }).click({ timeout: 30_000 });
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'Back to CI planet 2', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Back to CI system 0', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toBeVisible();
});

/** Ways the new look cannot draw, each prepared before the page loads; every one must end in the plain lists (D-111). */
const NO_3D: readonly (readonly [string, () => void])[] = [
  [
    'the browser has no WebGL',
    () => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called back with the right `this` below
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind === 'webgl2' || kind === 'webgl'
          ? null
          : (getContext as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as never;
    },
  ],
  ['the device is short of memory', () => Object.defineProperty(navigator, 'deviceMemory', { value: 0.5 })],
];

for (const [why, prepare] of NO_3D)
  test(`with the trial on, opens as the plain lists when ${why}`, async ({ page }) => {
    await page.addInitScript(prepare);
    await openVoyage(page, []);
    await expect(page.getByTestId('universe-simple')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('heading', { level: 2, name: 'CI system 0', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'CI planet 2, a planet in CI system 0', exact: true })).toBeVisible();
  });

test('with the trial on, a lost WebGL context at a star swaps in the plain lists of that star', async ({ page }) => {
  test.setTimeout(120_000);
  await openVoyage(page, [], { calm: true });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('Context loss extension must be available for this browser check');
    extension.loseContext();
  });
  await expect(page.getByTestId('universe-simple')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'CI system 0', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet in CI system 0', exact: true })).toBeVisible();
});

test('with the trial on, a lost WebGL context that the browser restores brings 3D back, and never turns the Simple view switch on (#932)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openVoyage(page, [], { calm: true });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('Context loss extension must be available for this browser check');
    (window as unknown as { __restore: () => void }).__restore = () => extension.restoreContext();
    extension.loseContext();
  });
  await expect(page.getByTestId('universe-simple')).toBeVisible();
  // The lists stand in, and the person's own switch does not say they chose them.
  await expect(page.getByRole('switch', { name: 'Simple view' })).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __restore: () => void }).__restore());
  await expect(page.getByTestId('universe-simple')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('voyage-stage')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
    timeout: 30_000,
  });
});

/**
 * What the Universe screen paints, in page order: the colour of each visible piece of text, each background that is not
 * transparent, each border that has a width, and each SVG shape's fill and stroke. The tab bar and the rest of the app
 * follow the appearance; the Universe screen does not (D-400). Inherited colour on an empty box is not painted, so it
 * is left out. So is the frame-rate readout: its words change with time, so two runs never read alike.
 */
const universeColours = (page: Page): Promise<string[]> =>
  page.getByTestId('voyage-stage').evaluate((stage) => {
    const screen = stage.closest('[data-ks-appearance]') ?? stage;
    const painted: string[] = [];
    for (const element of screen.querySelectorAll<HTMLElement | SVGElement>('*')) {
      if (element.closest('[data-testid="universe-frame-rate"]')) continue;
      if (!element.checkVisibility() || element.getBoundingClientRect().width === 0) continue;
      const style = getComputedStyle(element);
      const name = element.tagName.toLowerCase();
      const ownText = [...element.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? '').trim());
      if (ownText) painted.push(`${name} "${(element.textContent ?? '').trim().slice(0, 24)}" text ${style.color}`);
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') painted.push(`${name} background ${style.backgroundColor}`);
      if (parseFloat(style.borderTopWidth) > 0) painted.push(`${name} border ${style.borderTopColor}`);
      if (element instanceof SVGElement && name !== 'svg')
        painted.push(`${name} fill ${style.fill} stroke ${style.stroke}`);
    }
    return painted;
  });

test('looks the same in Light and in Dark, at every stop and in the region card (D-400)', async ({ browser }) => {
  test.setTimeout(240_000);
  const seen: Record<string, string[][]> = {};
  for (const appearance of ['light', 'dark'] as const) {
    const page = await browser.newPage();
    await openVoyage(page, [], { calm: true, appearance });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-ks-appearance')))
      .toBe(appearance);
    const stops: string[][] = [];
    const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
    await expect(system).toBeVisible({ timeout: 60_000 });
    stops.push(await universeColours(page));
    await system.click();
    await page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }).click({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /^CI region \d, a region$/ }).first()).toBeVisible({
      timeout: 30_000,
    });
    stops.push(await universeColours(page));
    await page.getByTestId('voyage-stage').focus();
    await page.keyboard.press('+');
    const region = page.getByRole('button', { name: 'CI region 4, a region', exact: true });
    await expect(region).toBeVisible({ timeout: 30_000 });
    await region.click();
    await page.waitForTimeout(1500);
    stops.push(await universeColours(page));
    await shot(page, `voyage-6-region-card-${appearance}`);
    seen[appearance] = stops;
    await page.close();
  }
  // Something was read at every stop, so the comparison below compares the screen and not two empty lists.
  for (const stop of seen['light'] ?? []) expect(stop.length).toBeGreaterThan(5);
  expect(seen['light']).toHaveLength(3);
  expect(seen['light']).toEqual(seen['dark']);
});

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
    for (let step = 1; step <= 8; step += 1)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: fingers(from + ((to - from) * step) / 8),
      });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }

  test('a two-finger pinch moves one stop and never zooms the page', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoyage(page, []);
    const stage = page.getByTestId('voyage-stage');
    // The browser leaves every touch on the stage to the Universe: no page zoom, no scroll, no pull to refresh.
    await expect(stage).toHaveCSS('touch-action', 'none');
    const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
    await expect(system).toBeVisible({ timeout: 60_000 });

    // Two fingers that rest on a system without spreading are no tap on it: the camera stays where it is.
    const box = await system.boundingBox();
    if (box === null) throw new Error('The system has no box to pinch over');
    const over = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await pinch(page, over, 60, 60);
    await page.waitForTimeout(1000);
    await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toHaveCount(0);

    // Spreading them over it goes down one stop, to its star.
    await pinch(page, over, 60, 220);
    await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
      timeout: 30_000,
    });

    // Closing them climbs one stop, back to the whole universe.
    await landed(page);
    await pinch(page, { x: 195, y: 422 }, 220, 60);
    await expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(system).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  });

  test('fingers that come down during a flight are heard to the end of the touch', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoyage(page, []);
    const system = page.getByRole('button', { name: 'CI system 2, a star', exact: true });
    await expect(system).toBeVisible({ timeout: 60_000 });
    // A browser sends the rest of a touch to the element it began on, so the flight's tap target must be there before
    // the flight and outlive it: had it gone on landing, fingers put down mid-flight would never be heard again.
    const target = await page.getByTestId('voyage-skip').elementHandle({ timeout: 5_000 });
    if (target === null) throw new Error('The stage has no tap target for a flight');
    await system.tap();
    await expect(page.getByRole('heading', { level: 1, name: 'CI system 2', exact: true })).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    const fingers = (spread: number) => [
      { x: 195 - spread / 2, y: 422, id: 0 },
      { x: 195 + spread / 2, y: 422, id: 1 },
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(220) });
    await landed(page);
    expect(await target.evaluate((element) => element.isConnected)).toBe(true);
    // Between flights it lets every touch through, is out of the accessibility tree and is no keyboard stop.
    await expect(page.getByRole('button', { name: /tap to skip/ })).toHaveCount(0);
    await expect(page.getByTestId('voyage-skip')).toHaveAttribute('tabindex', '-1');

    // Closing the fingers after the landing is heard, and so is lifting them: the pinch climbs one stop.
    for (let step = 1; step <= 8; step += 1)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(220 - step * 20) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(page.getByTestId('universe-frame-rate')).toContainText('→ out', { timeout: 10_000 });
  });
});

test('the landmarks earned on a planet stand on its globe as pennants, never as places to tap', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { landmarks: true, calm: true });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click({ timeout: 60_000 });
  await page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }).click({ timeout: 30_000 });
  const pennants = page.getByTestId('voyage-pennants');
  // The gold one and the plain one, standing where the old globe put them, on the side the camera faces.
  await expect(pennants.locator('[data-testid="landmark-mark-gold"]')).toHaveCount(1, { timeout: 30_000 });
  await expect(pennants.locator('[data-testid="landmark-mark-plain"]')).toHaveCount(1);
  // A pennant is not a place: no button for it on the map, and hidden from a screen reader, which reads it in the
  // collection (the screen's "Latest landmark" chip is the collection's, outside the map).
  await expect(pennants).toHaveAttribute('aria-hidden', 'true');
  await expect(
    page.getByTestId('voyage-stage').getByRole('button', { name: /Leaning Axis|Turning Halves/ }),
  ).toHaveCount(0);
  await shot(page, 'voyage-pennants');
});

/**
 * The new look's screen effects (#811): the edges of the sky closing in, the veils of a cut and of landing, the shades
 * behind the chrome. They are layers over the canvas, hidden from assistive technology and never a touch's target; at
 * rest they show nothing but the shades; and with the switch off they are not in the page at all. What they look like in
 * a flight is looked at in frames, never waited for here.
 */
const hiddenLayer = (page: Page, testID: string) => page.getByTestId(testID);
const opacityOf = (locator: Locator) => locator.evaluate((node) => Number(getComputedStyle(node).opacity));

test('the new look has its screen layers, hidden from assistive technology, and at rest only the shades show', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openVoyage(page, []);
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  for (const id of ['voyage-effects', 'voyage-scene-effects']) {
    const layer = hiddenLayer(page, id);
    await expect(layer).toHaveCount(1);
    await expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(await layer.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
  }
  // Nothing in them is a button, a link or a tab stop.
  await expect(page.getByTestId('voyage-effects').locator('button, a, [tabindex]')).toHaveCount(0);
  await expect(page.getByTestId('voyage-scene-effects').locator('button, a, [tabindex]')).toHaveCount(0);
  // At rest at the whole universe: no thrust, no veil of a cut or of landing; the shades are in.
  expect(await opacityOf(page.getByTestId('voyage-vignette'))).toBe(0);
  expect(await opacityOf(page.getByTestId('voyage-cut-veil'))).toBe(0);
  expect(await opacityOf(page.getByTestId('voyage-pale-veil'))).toBe(0);
  await expect.poll(() => opacityOf(page.getByTestId('voyage-shades'))).toBe(1);
  // Your own Universe is not tinted.
  await expect(page.getByTestId('voyage-friend-tint')).toHaveCount(0);
});

test('under reduced motion the edges of the sky never close in: there is no vignette to show', async ({ page }) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { calm: true });
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('voyage-vignette')).toHaveCount(0);
  await expect(page.getByTestId('voyage-effects')).toHaveCount(1);
});

test('the shades come in at a star and go at the planet, easing, and the names go on being buttons', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { calm: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => opacityOf(page.getByTestId('voyage-shades'))).toBe(1);
  await system.click();
  const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
  await expect(planet).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => opacityOf(page.getByTestId('voyage-shades'))).toBe(1);
  await planet.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
  await expect.poll(() => opacityOf(page.getByTestId('voyage-shades'))).toBe(0);
});

test('with the trial switch off the Universe is the one that ships', async ({ page }) => {
  await openVoyage(page, [], { trial: false });
  await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('voyage-stage')).toHaveCount(0);
  // None of the new look's screen layers is in the page.
  for (const id of ['voyage-effects', 'voyage-scene-effects', 'voyage-vignette', 'voyage-shades', 'voyage-pale-veil'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  // Search has its one magnifier, at the whole universe, as it always had.
  await expect(page.getByRole('button', { name: 'Search your universe', exact: true })).toBeVisible();
});

/**
 * The new look's finishing (#811, phase 3), in a real browser: the List view chip wears a dark glass fill, Lately dims
 * the written names of quiet systems to 0.7, and Back from a planet does not at once offer "Return to" that planet at its
 * star. With the switch off none of it changes. The checks are soft, so one that fails does not hide the frames after it.
 */
const GLASS = 'rgba(10, 20, 28, 0.55)';
const colourOf = (locator: Locator) => locator.evaluate((node) => getComputedStyle(node).color);
const backgroundOf = (locator: Locator) => locator.evaluate((node) => getComputedStyle(node).backgroundColor);

test('the List view chip has a glass fill, and Return waits for a planet you have left', async ({ page }) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  const list = page.getByTestId('universe-list');
  expect.soft(await backgroundOf(list)).toBe(GLASS);
  await shot(page, 'leftovers-1-universe');
  await system.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
  await expect(planet).toBeVisible({ timeout: 30_000 });
  await planet.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^CI region \d, a region$/ }).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  expect.soft(await backgroundOf(list)).toBe(GLASS);
  await shot(page, 'leftovers-3-planet');
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'Back to CI planet 2', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'CI region 4, a region', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(800);
  expect.soft(await backgroundOf(list)).toBe(GLASS);
  await shot(page, 'leftovers-4-ground');

  // Back, Back: the star does not offer the planet you just left, and the whole universe does.
  await page.getByRole('button', { name: 'Back to CI planet 2', exact: true }).click();
  await page.getByRole('button', { name: 'Back to CI system 0', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toBeVisible();
  await expect(page.getByTestId('universe-list')).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, 'leftovers-5-star-after-back');
  expect.soft(await page.getByTestId('universe-return').count()).toBe(0);
  await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Return to CI planet 2', exact: true })).toBeVisible();
  await shot(page, 'leftovers-6-universe-return');
});

test('Lately dims the written names of quiet systems to 0.7, and they are whole again when it goes off', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true, quiet: true });
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const name = page.getByText('CI system 0', { exact: true });
  await expect(name).toBeVisible();
  const cream = await colourOf(name);
  await shot(page, 'leftovers-2a-universe');
  await page.getByRole('button', { name: 'Lately', exact: true }).click();
  await page.waitForTimeout(600);
  await shot(page, 'leftovers-2b-lately');
  expect.soft(await colourOf(name)).toBe('rgba(255, 251, 240, 0.72)');
  await page.getByRole('button', { name: 'Lately', exact: true }).click();
  await expect.poll(() => colourOf(name)).toBe(cream);
});

test('the new look calls a system a star in its header lines, its List view and its search', async ({ page }) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true, size: { width: 390, height: 844 } });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  // The place's button says star to a screen reader too, and nothing is still called a system.
  await expect(page.getByRole('button', { name: /, a system(,|$)/ })).toHaveCount(0);
  // Your first stars say what they are, and the whole universe above them (the web stop) says the count: the stars on the map.
  await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('-');
  await expect(page.getByTestId('universe-line')).toHaveText(/^All of it · \d+ stars$/);
  await page.keyboard.press('+');
  await expect(page.getByTestId('universe-line')).toHaveText('Your first stars');
  await shot(page, 'words-1-universe');
  await system.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  await expect(page.getByTestId('universe-star-line')).toHaveText(/^A star · \d+ planets?( · \d+ rooms?)?$/);
  await shot(page, 'words-2-star');
  // Back names your own map as the title does.
  await expect(page.getByTestId('universe-up')).toHaveText('Your universe');
  await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
  await expect(page.getByTestId('universe-line')).toBeVisible();

  // The List view: the wheel, the filter and the position all say star.
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.getByTestId('universe-dial')).toBeVisible();
  await shot(page, 'words-3-list-at-rest');
  await expect(page.getByRole('button', { name: /^CI system 0, choose another star/ })).toBeVisible();
  await page.getByTestId('dial-system-pill').click();
  await expect(page.getByTestId('dial-system-facts')).toContainText(/^Star \d+ of \d+/);
  await expect(page.getByRole('button', { name: /^CI system 0, a star, \d+ planets?$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter stars', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search stars', exact: true })).toBeVisible();
  await expect(page.getByText(/^System \d+ of /)).toHaveCount(0);
  await shot(page, 'words-4-list-wheel');
  await page.getByRole('button', { name: 'Search stars', exact: true }).click();
  await expect(page.getByLabel('Search your stars')).toBeVisible();
  await page.getByLabel('Search your stars').fill('zzz');
  await expect(page.getByText('No star has that name.')).toBeVisible();
  await shot(page, 'words-5-list-search');
});

/**
 * "While you were away" (#811): the Universe was last on show three weeks ago, with the ship at CI system 0, and every
 * star is quiet. The stored view is seeded before the page loads, in the account's own storage keys.
 */
const seedAway = (page: Page, days: number) =>
  page.addInitScript(
    ([key, placeId, ago]) =>
      window.localStorage.setItem(
        key as string,
        JSON.stringify({
          focusId: null,
          landed: false,
          frame: { x: 0, y: 0, scale: 1 },
          lately: false,
          simple: false,
          lastPlace: { id: placeId, label: 'CI system 0', kind: 'system' },
          seenAt: Date.now() - (ago as number) * 24 * 60 * 60 * 1000,
        }),
      ),
    [
      `ks.scope.${fixtureAccount.accountId}:${String(fixtureAccount.privacyEpoch)}.universe.view.v1`,
      fixtureId(10),
      days,
    ],
  );

test('a return after three weeks opens "While you were away", and Carry on where I was goes to the ship’s star', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await seedAway(page, 21);
  await openVoyage(page, [], { calm: true, quiet: true, size: { width: 390, height: 844 } });
  const card = page.getByTestId('universe-away-card');
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card).toHaveAttribute('role', 'dialog');
  await expect(card.getByText('While you were away', { exact: true })).toBeVisible();
  await expect(page.getByTestId('universe-away-title')).toHaveText('It has been three weeks');
  await expect(page.getByTestId('universe-away-line')).toHaveText(/ (is|are) quiet now$/);
  await expect(card.getByText(/^(Their|Its) light is calm, not gone$/)).toBeVisible();
  // It was three days framing everything and two weeks greeting: the older line stays.
  await expect(page.getByText('Everything is where you left it.')).toBeVisible();
  await expect(card).toBeFocused();
  await shot(page, 'away-1-card-phone');
  for (const name of ['Close', 'Carry on where I was']) {
    const box = await card.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
  // Escape puts only the card away: the person is still at the whole universe, and the way back to the ship is a chip.
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('universe-line')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Return to CI system 0', exact: true })).toBeVisible();
  // A reload is the same return, and the card is not offered twice.
  await page.reload();
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.waitForTimeout(1500);
  await expect(card).toHaveCount(0);
});

test('Carry on where I was flies to the star the ship last landed at, and the card is the new look’s only', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await seedAway(page, 30);
  await openVoyage(page, [], { calm: true, quiet: true, size: { width: 1440, height: 900 } });
  await expect(page.getByTestId('universe-away-card')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'away-2-card-desktop');
  await page.getByRole('button', { name: 'Carry on where I was', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  await expect(page.getByTestId('universe-away-card')).toHaveCount(0);
});

test('with the switch off there is no "While you were away"', async ({ page }) => {
  test.setTimeout(240_000);
  await seedAway(page, 21);
  await openVoyage(page, [], { calm: true, quiet: true, trial: false });
  await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('universe-away-card')).toHaveCount(0);
  await expect(page.getByText('While you were away')).toHaveCount(0);
});

test('with the trial switch off the List view chip is still a bare ghost and Lately is as it was', async ({ page }) => {
  await openVoyage(page, [], { trial: false, calm: true, quiet: true });
  await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const list = page.getByTestId('universe-list');
  await expect(list).toBeVisible();
  expect(await backgroundOf(list)).not.toBe(GLASS);
  await shot(page, 'leftovers-off-1-universe');
  await page.getByRole('button', { name: 'Lately', exact: true }).click();
  // Under Lately the old look dims a quiet system's name too.
  await expect.poll(() => colourOf(page.getByText('CI system 0', { exact: true }))).toBe('rgba(255, 251, 240, 0.72)');
});

/**
 * Search in the new look (#811): the search circle beside Back at every stop, and the sky's answer to what is typed:
 * the systems that hold a match keep their light under a yellow ring, and the rest of the sky dims. Reduced motion
 * draws every stop at once, so nothing here waits on a moment inside a flight.
 */
const searchCircle = (page: Page) => page.getByRole('button', { name: 'Search your universe', exact: true });
const searchField = (page: Page) => page.getByRole('searchbox', { name: 'Search your universe' });
/** The ring each lit star wears: one element per lit system, named by its id. */
const rings = (page: Page) => page.locator('[data-testid^="voyage-search-lit-"]');
const ringIds = async (page: Page): Promise<string[]> =>
  (await rings(page).evaluateAll((all) => all.map((ring) => ring.getAttribute('data-testid') ?? ''))).sort();
/** The id behind a system's button: `voyage-system-<id>`. */
const systemId = async (page: Page, name: string): Promise<string> => {
  const testId = await page.getByRole('button', { name: `${name}, a star`, exact: true }).getAttribute('data-testid');
  return (testId ?? '').replace(/^voyage-system-/, '');
};

test('the search circle opens search at a star, a planet and its ground, and Escape closes it', async ({ page }) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true });
  // At the whole universe the magnifier is the header's, as it was.
  await expect(searchCircle(page)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click();

  const stops: readonly (readonly [string, () => Promise<void>])[] = [
    [
      'a star',
      async () => expect(page.getByRole('button', { name: 'Back to Your universe', exact: true })).toBeVisible(),
    ],
    [
      'a planet',
      async () => {
        await page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }).click({ timeout: 30_000 });
        await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
      },
    ],
    [
      'the ground',
      async () => {
        await page.getByTestId('voyage-stage').focus();
        await page.keyboard.press('+');
        await expect(page.getByRole('button', { name: 'CI region 4, a region', exact: true })).toBeVisible({
          timeout: 30_000,
        });
      },
    ],
  ];
  for (const [stop, arrive] of stops) {
    await arrive();
    const circle = searchCircle(page);
    await expect(circle, `the search circle at ${stop}`).toBeVisible();
    // A 48 px target, as every control on the map.
    const box = await circle.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(48);
    expect(box?.height).toBeGreaterThanOrEqual(48);
    await circle.click();
    await expect(searchField(page)).toBeVisible();
    await expect(page.getByTestId('universe-search-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('universe-search-panel')).toHaveCount(0);
    // The stop is unchanged by opening and closing search.
    await expect(circle).toBeVisible();
  }
});

test('typing lights the systems that hold a match, dims the rest, and choosing a result flies there', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true });
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const ids = {
    first: await systemId(page, 'CI system 0'),
    second: await systemId(page, 'CI system 2'),
  };
  await searchCircle(page).click();
  // With nothing typed the sky is dimmed flat and no star is ringed.
  await expect(page.getByTestId('universe-search-dim')).toBeAttached();
  await expect(rings(page)).toHaveCount(0);

  // A system by its name lights that system alone.
  await searchField(page).fill('system 2');
  await expect.poll(() => ringIds(page)).toEqual([`voyage-search-lit-${ids.second}`]);
  await expect(page.getByTestId('voyage-search-sky')).toBeAttached();
  await shot(page, 'search-1-universe-system-2');

  // A planet lights the system it belongs to, and no other; so does a region, through its planet.
  await searchField(page).fill('planet 2.3');
  await expect.poll(() => ringIds(page)).toEqual([`voyage-search-lit-${ids.second}`]);
  await searchField(page).fill('region 4');
  await expect.poll(() => ringIds(page)).toEqual([`voyage-search-lit-${ids.first}`]);

  // Every system that holds a match is lit.
  await searchField(page).fill('system');
  await expect.poll(async () => (await ringIds(page)).length).toBe(3);

  // Nothing matches: the whole sky dims and no star wears a ring.
  await searchField(page).fill('zzz');
  await expect(rings(page)).toHaveCount(0);
  await expect(page.getByTestId('voyage-search-sky')).toBeAttached();

  // Clearing the field returns to the flat dim; closing search takes the sky's answer away.
  await searchField(page).fill('region 4');
  await expect(rings(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('universe-search-panel')).toHaveCount(0);
  await expect(page.getByTestId('voyage-search-sky')).toHaveCount(0);
  await expect(page.getByTestId('universe-search-dim')).toHaveCount(0);
  await expect(rings(page)).toHaveCount(0);

  // Choosing a result flies there: the planet's own screen, and search is closed.
  await searchCircle(page).click();
  await searchField(page).fill('planet 2.3');
  await page.getByRole('button', { name: /^CI planet 2\.3, planet, in CI system 2/ }).click();
  await landed(page);
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2.3', exact: true })).toBeVisible();
  await expect(page.getByTestId('universe-search-panel')).toHaveCount(0);
  await expect(rings(page)).toHaveCount(0);

  // From the planet, search for a system and fly to it.
  await searchCircle(page).click();
  await searchField(page).fill('system 0');
  await page.getByRole('button', { name: /^CI system 0, star/ }).click();
  await landed(page);
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
});

test('the sky answers a search made at a star: its own star is ringed when it matches', async ({ page }) => {
  test.setTimeout(240_000);
  await openVoyage(page, [], { calm: true });
  await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const first = await systemId(page, 'CI system 0');
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  // `/` opens search from the stage, at any stop.
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('/');
  await expect(searchField(page)).toBeVisible();
  await searchField(page).fill('region 4');
  await expect.poll(() => ringIds(page)).toEqual([`voyage-search-lit-${first}`]);
  await shot(page, 'search-2-star-region-4');
  // A match in a star that is not drawn here rings nothing, and the sky still dims.
  await searchField(page).fill('planet 2.3');
  await expect(rings(page)).toHaveCount(0);
  await expect(page.getByTestId('voyage-search-sky')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('universe-search-panel')).toHaveCount(0);
});

test('choosing a search result flies there, with the flight line, and the sky is clear on landing', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { flightLines: true });
  await searchCircle(page).click({ timeout: 60_000 });
  await searchField(page).fill('planet 2.3');
  await expect.poll(async () => (await ringIds(page)).length).toBe(1);
  await page.getByRole('button', { name: /^CI planet 2\.3, planet, in CI system 2/ }).click();
  await expect.poll(() => flightLines(page), { timeout: 30_000 }).toEqual(['Going to CI planet 2.3 · tap to skip']);
  await landed(page);
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2.3', exact: true })).toBeVisible();
  await expect(page.getByTestId('voyage-search-sky')).toHaveCount(0);
  await expect(rings(page)).toHaveCount(0);
});

/**
 * The new look at other sizes (#811, desktop and tablet pass). The sizes are those of the Universe's reflow checks: a
 * desktop (the product's 1024 px layout), a tablet (the phone layout beside the shell's rail) and the smallest phone.
 * Boxes are compared as the browser lays them out; every wait is on a state the screen reports.
 */
type Box = { x: number; y: number; width: number; height: number };
/** Two boxes share no pixel. */
const apart = (one: Box, other: Box) =>
  one.y >= other.y + other.height ||
  one.y + one.height <= other.y ||
  one.x >= other.x + other.width ||
  one.x + one.width <= other.x;

/**
 * The screen's own controls and words, not the sky's: every button that is not a place on the map, every heading, the
 * key hints and the notice's card. (The sky's targets are the `voyage-` ones: the readout is a dark pill over the
 * sky and lets every touch through, so it may lie over them.)
 */
async function chrome(page: Page): Promise<{ name: string; box: Box }[]> {
  return page.evaluate(() => {
    const found: { name: string; box: Box }[] = [];
    const wanted = document.querySelectorAll(
      'button, [role="button"], h1, [data-testid="universe-key-hints"], [data-testid="formation-notice"] > *',
    );
    for (const element of wanted) {
      const id = element.getAttribute('data-testid') ?? '';
      const rect = element.getBoundingClientRect();
      // The stage itself is a focusable button over the whole screen; places on the map are the sky's.
      const wholeScreen = rect.width >= window.innerWidth * 0.9 && rect.height >= window.innerHeight * 0.9;
      if (id.startsWith('voyage-') || wholeScreen || rect.width === 0 || rect.height === 0) continue;
      const name = element.getAttribute('aria-label') ?? element.textContent ?? id;
      found.push({ name: name.slice(0, 40), box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
    }
    return found;
  });
}

const boxOf = async (locator: Locator): Promise<Box> => (await locator.boundingBox())!;

/** The frame-rate readout lies over no control, heading, hint or notice, and inside the screen. */
async function expectReadoutClear(page: Page, size: { width: number; height: number }, where: string) {
  const readout = await boxOf(page.getByTestId('universe-frame-rate'));
  expect(readout.x, where).toBeGreaterThanOrEqual(0);
  expect(readout.x + readout.width, where).toBeLessThanOrEqual(size.width);
  expect(readout.y + readout.height, where).toBeLessThanOrEqual(size.height);
  for (const { name, box } of await chrome(page))
    expect(apart(readout, box), `${where}: readout over ${name}`).toBe(true);
}

/** The planet's name and hint stand clear of the globe's regions (each a 48 px target), of the notice and of every control. */
async function expectCaptionClear(page: Page, size: { width: number; height: number }, where: string) {
  const parts = [
    page.getByText('A planet in CI system 0', { exact: true }),
    page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true }),
    page.getByText('Drag to rotate · tap to land', { exact: true }),
  ];
  const regions = await page.locator('[data-testid^="voyage-region-"]').evaluateAll((all) =>
    all.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }),
  );
  // Not vacuous: the globe is drawn with regions to choose from at this size.
  expect(regions.length, `${where}: regions on the globe`).toBeGreaterThan(0);
  const notice = await boxOf(page.getByTestId('formation-notice').getByRole('status'));
  const others = await chrome(page);
  for (const part of parts) {
    const box = await boxOf(part);
    expect(box.y + box.height, `${where}: caption inside the screen`).toBeLessThanOrEqual(size.height);
    expect(apart(box, notice), `${where}: caption over the notice`).toBe(true);
    for (const region of regions) expect(apart(box, region), `${where}: caption over a region's target`).toBe(true);
    for (const { name, box: other } of others) {
      if (other.width >= size.width * 0.9 && other.height >= size.height * 0.9) continue;
      // The caption's own heading is one of the parts.
      if (name === 'CI planet 2') continue;
      expect(apart(box, other), `${where}: caption over ${name}`).toBe(true);
    }
  }
}

/** Flies the whole universe, a star, a planet and its ground, checking the readout at each; `atPlanet` runs on the globe. */
async function visitAllStops(
  page: Page,
  size: { width: number; height: number },
  atPlanet: () => Promise<void>,
): Promise<void> {
  await openVoyage(page, [], { size, flightLines: true });
  const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
  await expect(system).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('universe-frame-rate')).toBeVisible();
  await expectReadoutClear(page, size, 'whole universe');
  await system.click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  const planet = page.getByRole('button', { name: 'CI planet 2, a planet', exact: true });
  await expect(planet).toBeVisible({ timeout: 30_000 });
  // The flight has said where it goes (so it has begun) and then landed: the view changes before the flight starts.
  await expect.poll(() => flightLines(page), { timeout: 30_000 }).toHaveLength(1);
  await landed(page);
  await expectReadoutClear(page, size, 'star');
  await tapOrbitingTarget(planet);
  await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
  await expect.poll(() => flightLines(page), { timeout: 30_000 }).toHaveLength(2);
  await landed(page);
  await expect(page.getByRole('button', { name: /^CI region \d, a region$/ }).first()).toBeVisible({ timeout: 30_000 });
  await expectReadoutClear(page, size, 'planet');
  await atPlanet();
  await page.getByTestId('voyage-stage').focus();
  await page.keyboard.press('+');
  await expect(page.getByRole('button', { name: 'Back to CI planet 2', exact: true })).toBeVisible();
  await landed(page);
  await expectReadoutClear(page, size, 'ground');
}

const SIZES = [
  { name: 'a desktop', width: 1440, height: 900 },
  { name: 'a tablet', width: 820, height: 1180 },
  { name: 'the smallest phone', width: 320, height: 568 },
] as const;

for (const size of SIZES)
  test(`${size.name} (${String(size.width)} x ${String(size.height)}): the readout covers no control at any stop${size.width === 820 ? ', and the planet’s caption clears the globe’s targets and the notice' : ''}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await visitAllStops(page, size, async () => {
      // On the desktop the caption stands at the left, beside the globe; the tablet's stands under it. On the smallest phone
      // the chips and the notice leave it no room under the globe: a known gap, not asserted.
      if (size.width === 820) await expectCaptionClear(page, size, 'planet');
      await shot(page, `sizes-${String(size.width)}-planet`);
    });
  });

test.describe('a desktop, 1440 x 900', () => {
  const size = { width: 1440, height: 900 };

  test('the key hints name the keys the new look listens to, and there are no zoom buttons to do nothing', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], { size, flightLines: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    const hints = page.getByTestId('universe-key-hints');
    for (const words of [
      'Drag turns',
      'Drag your ship to fly',
      'turn',
      'fly the ship',
      'one stop',
      'search',
      'back up',
    ])
      await expect(hints).toContainText(words);
    await expect(hints).not.toContainText('Pan');
    await expect(hints).not.toContainText('Zoom');
    await expect(page.getByTestId('universe-zoom')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Zoom (in|out)$/ })).toHaveCount(0);
    // The hints stand clear of every control at every stop they are shown at.
    const hintBox = await boxOf(hints);
    for (const { name, box } of await chrome(page))
      if (box.x !== hintBox.x || box.y !== hintBox.y) expect(apart(hintBox, box), `hints over ${name}`).toBe(true);

    // W A S D fly the ship (the readout's touch line says so) and move no stop. The line lasts only while the keys hold
    // the ship (0.7 s after the last press), so every line the readout shows is recorded as it is shown, and looked
    // through after: a busy machine can draw the readout too late for a look at the page to catch it.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { ksTouchLines: string[] }).ksTouchLines = seen;
      const readout = document.querySelector('[data-testid="universe-frame-rate"]');
      if (readout !== null)
        new MutationObserver(() => seen.push(readout.textContent ?? '')).observe(readout, {
          subtree: true,
          childList: true,
          characterData: true,
        });
    });
    await page.getByTestId('voyage-stage').focus();
    for (let press = 0; press < 3; press++) await page.keyboard.press('w');
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { ksTouchLines: string[] }).ksTouchLines.some((line) =>
            /touch: ship (flown by keys|held)/.test(line),
          ),
        ),
      )
      .toBe(true);
    await expect(page.getByRole('heading', { level: 1, name: 'Your universe', exact: true })).toBeVisible();

    // + goes one stop in and - one stop out, as the hints say.
    await page.getByTestId('voyage-stage').focus();
    await page.keyboard.press('+');
    await expect(page.getByRole('heading', { level: 1, name: /^CI system \d$/ })).toBeVisible();
    await expect.poll(() => flightLines(page), { timeout: 30_000 }).toHaveLength(1);
    await landed(page);
    await page.keyboard.press('-');
    await expect(page.getByRole('heading', { level: 1, name: 'Your universe', exact: true })).toBeVisible();
  });

  test('on the narrowest desktop (1024 x 768) the hints stand clear of the notice and of every control', async ({
    page,
  }) => {
    const narrow = { width: 1024, height: 768 };
    await openVoyage(page, [], { size: narrow });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    const hints = await boxOf(page.getByTestId('universe-key-hints'));
    expect(hints.x + hints.width).toBeLessThanOrEqual(narrow.width);
    expect(hints.y + hints.height).toBeLessThanOrEqual(narrow.height);
    for (const { name, box } of await chrome(page))
      if (box.x !== hints.x || box.y !== hints.y) expect(apart(hints, box), `hints over ${name}`).toBe(true);
  });

  test('with the switch off the desktop keeps its zoom buttons and its own hints', async ({ page }) => {
    await openVoyage(page, [], { size, trial: false });
    await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId('universe-zoom')).toBeVisible();
    await expect(page.getByText('Zoom', { exact: true })).toBeVisible();
    await expect(page.getByTestId('universe-key-hints')).toHaveCount(0);
    await shot(page, 'sizes-1440-old-look');
  });
});

test('a room’s station is drawn flat over the canvas, its named button stays, and it opens the room', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await openVoyage(page, [], { rooms: true, calm: true });
  const member = page.getByRole('button', { name: 'CI room, a room', exact: true });
  const second = page.getByRole('button', { name: 'CI second room, a room', exact: true });
  await expect(member).toBeVisible({ timeout: 60_000 });
  await expect(second).toBeVisible();
  // One picture for each station, on a layer that is hidden from assistive technology and takes no touch.
  const layer = page.getByTestId('voyage-stations');
  await expect(layer).toBeAttached();
  await expect(layer).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByTestId(`voyage-station-drawn-${MEMBER_ROOM_ID}`)).toBeAttached();
  await expect(page.getByTestId(`voyage-station-drawn-${SECOND_ROOM_ID}`)).toBeAttached();
  await shot(page, 'stations-1-universe');

  // At the star the stations are as large as the design draws them: each room wears its seven lights (three
  // lit in one, one in the other).
  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  const sky = page.getByTestId('voyage-station-sky');
  await expect(sky).toHaveCount(2);
  await expect(
    page.getByTestId(`voyage-station-drawn-${MEMBER_ROOM_ID}`).getByTestId('voyage-station-sky'),
  ).toHaveCount(1);
  await shot(page, 'stations-2-star');

  // The button, not the picture, is the tap: it opens the room, whose own reads are answered like any room's.
  await serveStationRoom(page);
  await member.click();
  await expect(page).toHaveURL(new RegExp(MEMBER_ROOM_ID));
});

test('with the trial switch off the old map draws the stations itself and the new layer is not there', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openVoyage(page, [], { trial: false, rooms: true, calm: true });
  // The old map names stations at a system, not from afar: search takes it there.
  await page.getByRole('button', { name: 'Search your universe', exact: true }).click({ timeout: 60_000 });
  await page.getByLabel('Search your universe').fill('system 0');
  await page.getByRole('button', { name: /^CI system 0, system/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
  // The old map names each station with its sky ("3 of 7", "1 of 7").
  await expect(page.getByRole('button', { name: /^CI second room, a room station/ }).first()).toBeVisible();
  await expect(page.getByTestId('voyage-stations')).toHaveCount(0);
  await shot(page, 'stations-3-old-map');
});

/** The radius, in points, of a star's sun at its stop at 390 x 844, a little under what the frames show (28). */
const SUN_AT_STAR = 24;
/**
 * What a station must stand clear of a sun by, in points. The rule is a 12-point gap from the sun's disc; a point or two
 * is left for the stand-ins being a little off the true discs. A station of the shipping layout stands 2 points from a
 * sun's button at the whole universe and overlaps the star's circle at a star, so this fails without the rule.
 */
const CLEAR_BY = 10;

/** The gap between two circles, in points, negative when they overlap. */
const gapBetween = (a: Circle, b: Circle): number => Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;

interface Circle {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** The circle a locator's box makes: its middle, and half of its narrower side. */
async function circleOf(locator: Locator): Promise<Circle> {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, radius: Math.min(box.width, box.height) / 2 };
}

/** The circle of each room's station on screen, as its drawn picture's box makes it. */
async function stationCircles(page: Page): Promise<Circle[]> {
  return Promise.all(
    [MEMBER_ROOM_ID, SECOND_ROOM_ID].map((room) =>
      circleOf(page.getByTestId(`voyage-station-drawn-${room}`).locator(':scope > *').first()),
    ),
  );
}

/**
 * A station stands clear of every sun on screen. At the whole universe each sun is stood in for by its named button's
 * box (the voyage lays one over each, about the sun's own size); at a star there is no button on the sun, but the
 * camera looks at it, so it is at the middle of the stage, and a circle of {@link SUN_AT_STAR} stands in for it.
 */
test('a room’s station stands clear of every sun, at the whole universe and at a star', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  // Reduced motion: each stop is one still frame, which has to be right as well.
  await openVoyage(page, [], { rooms: true, dust: 3, calm: true });
  const systems = page.getByRole('button', { name: /^CI system \d, a star$/ });
  await expect(systems.first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId(`voyage-station-drawn-${MEMBER_ROOM_ID}`)).toBeAttached();
  await landed(page);
  await shot(page, 'apart-1-universe');
  const gaps: number[] = [];
  const suns = await Promise.all((await systems.all()).map(circleOf));
  for (const station of await stationCircles(page)) for (const sun of suns) gaps.push(gapBetween(station, sun));
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(CLEAR_BY);

  await page.getByRole('button', { name: 'CI system 0, a star', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await landed(page);
  await shot(page, 'apart-2-star');
  const stage = (await page.getByTestId('voyage-stage').boundingBox())!;
  const sun = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2, radius: SUN_AT_STAR };
  const atStar = (await stationCircles(page)).map((station) => gapBetween(station, sun));
  for (const gap of atStar) expect(gap).toBeGreaterThanOrEqual(CLEAR_BY);
  const line = `stations clear of the suns by at least ${Math.min(...gaps).toFixed(1)} pt at the whole universe and ${Math.min(...atStar).toFixed(1)} pt at the star`;
  // eslint-disable-next-line no-console -- the numbers go in the pull request
  console.log(line);
  await testInfo.attach('station-gaps', { body: line, contentType: 'text/plain' });
});

/**
 * The new look's words (Round 7.3, MV 2.3 and 2.6): the note line over the chips, the ship's sheet and "Recentre". Each is
 * the new look's own, so each has its twin with the switch off. The note stands five seconds, so what it said is read from a
 * record kept as it appeared, never caught while it stands.
 */
const LATELY_NOTE = 'Lately: stars with nothing new for a month go calm and grey.';

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({ rule: violation.id, nodes: violation.nodes.map((node) => node.target.join(' ')) }));
}

/** Where the ship stands before anything has moved it: the middle of the stage, 0.675 of the way down (`SHIP_LAYOUT`). */
async function parkedShip(page: Page) {
  const stage = (await page.getByTestId('voyage-stage').boundingBox())!;
  return { x: stage.x + stage.width / 2, y: stage.y + stage.height * 0.675 };
}

test.describe('the note line', () => {
  test('says what Lately does when it is turned on, once, in a live region that was there before it, and nothing when it is turned off', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.addInitScript(keepNoteLines);
    const paths: string[] = [];
    await openVoyage(page, paths, { calm: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    // The region is mounted empty, polite, and takes no touch.
    const region = page.getByTestId('universe-note-line');
    await expect(region).toBeAttached();
    await expect(region).toHaveAttribute('aria-live', 'polite');
    expect(await region.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
    await expect(page.getByTestId('universe-note')).toHaveCount(0);

    await page.getByRole('button', { name: 'Lately', exact: true }).click();
    await expect(page.getByTestId('universe-note')).toHaveText(LATELY_NOTE);
    // Inside the region that was already there, one line above the chips.
    await expect(region.getByTestId('universe-note')).toHaveCount(1);
    const note = (await page.getByTestId('universe-note').boundingBox())!;
    const chip = (await page.getByTestId('universe-list').boundingBox())!;
    expect(note.y + note.height).toBeLessThanOrEqual(chip.y);
    await shot(page, 'words-lately-note-390x844');
    expect(await seriousViolations(page)).toEqual([]);
    // Reduced motion: it is there, and then it is gone, five seconds on.
    await expect(page.getByTestId('universe-note')).toHaveCount(0, { timeout: 15_000 });
    expect(await notesSeen(page)).toEqual([LATELY_NOTE]);

    // Turned off, it says nothing; turned on again, it says it again.
    await page.getByRole('button', { name: 'Lately', exact: true }).click();
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('universe-note')).toHaveCount(0);
    await page.getByRole('button', { name: 'Lately', exact: true }).click();
    await expect(page.getByTestId('universe-note')).toHaveText(LATELY_NOTE);
    // Looking writes nothing.
    expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  });

  test('is not there with the switch off', async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(keepNoteLines);
    await openVoyage(page, [], { trial: false, calm: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole('button', { name: 'Lately', exact: true }).click();
    await page.waitForTimeout(1000);
    await expect(page.getByTestId('universe-note-line')).toHaveCount(0);
    expect(await notesSeen(page)).toEqual([]);
  });
});

test.describe('the ship’s sheet and Recentre', () => {
  test('a tap on the ship opens "Your ship", which says where it last landed and goes back there; Close puts it away', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const paths: string[] = [];
    // Reduced motion: the ship stands exactly where the layout parks it, so a tap finds it.
    await openVoyage(page, paths, { calm: true });
    const system = page.getByRole('button', { name: 'CI system 0, a star', exact: true });
    await expect(system).toBeVisible({ timeout: 60_000 });
    await landed(page);
    const sheet = page.getByRole('dialog', { name: 'Your ship' });
    await expect(sheet).toHaveCount(0);
    const at = await parkedShip(page);
    await page.mouse.click(at.x, at.y);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('universe-ship-title')).toHaveText('You have not landed anywhere yet');
    await expect(page.getByRole('button', { name: 'Go back there' })).toHaveCount(0);
    await shot(page, 'words-ship-sheet-nowhere-390x844');
    expect(await seriousViolations(page)).toEqual([]);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
    // Tapped again it opens again (a second tap while it is open is the screen tests'; the sheet stands over the ship here).
    await page.mouse.click(at.x, at.y);
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);

    // Landing somewhere is what "last landed" says.
    await system.click();
    await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
    await landed(page);
    await page.getByRole('button', { name: 'Back to Your universe', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your universe', exact: true })).toBeVisible();
    await landed(page);
    await page.mouse.click(at.x, at.y);
    await expect(sheet.getByTestId('universe-ship-title')).toHaveText('You last landed at CI system 0');
    await shot(page, 'words-ship-sheet-landed-390x844');
    await sheet.getByRole('button', { name: 'Go back there' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
    await expect(sheet).toHaveCount(0);
    expect(paths.filter((path) => !VOYAGE_READS.has(path))).toEqual([]);
  });

  test('a ship let go in empty sky is offered back by "Recentre", which puts it home and goes away', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], {});
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await landed(page);
    // The readout's touch line lasts only while the keys hold the ship: record every line it shows.
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { ksTouchLines: string[] }).ksTouchLines = seen;
      const readout = document.querySelector('[data-testid="universe-frame-rate"]');
      if (readout !== null)
        new MutationObserver(() => seen.push(readout.textContent ?? '')).observe(readout, {
          subtree: true,
          childList: true,
          characterData: true,
        });
    });
    const recentre = page.getByRole('button', { name: 'Recentre the ship', exact: true });
    await expect(recentre).toHaveCount(0);
    await page.getByTestId('voyage-stage').focus();
    // Down, into the empty sky under the stars: the keys let it go there once they rest.
    for (let press = 0; press < 3; press++) await page.keyboard.press('s');
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { ksTouchLines: string[] }).ksTouchLines.some((line) =>
            /ship let go in empty sky → stays/.test(line),
          ),
        ),
      )
      .toBe(true);
    await expect(recentre).toBeVisible();
    await expect(recentre).toHaveText('Recentre');
    expect((await recentre.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shot(page, 'words-recentre-390x844');
    // The whole page, the stars' buttons beside the rail's pill included: no place's button sits under the rail.
    expect(await seriousViolations(page)).toEqual([]);
    // Pressed, it puts the ship home and is gone.
    await recentre.click();
    await expect(recentre).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (window as unknown as { ksTouchLines: string[] }).ksTouchLines.some((line) =>
            /ship → home: Recentre/.test(line),
          ),
        ),
      )
      .toBe(true);
  });

  test('with the switch off a tap on the ship opens nothing and there is no Recentre', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], { trial: false, calm: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await page.mouse.click(195, 570);
    await expect(page.getByRole('dialog', { name: 'Your ship' })).toHaveCount(0);
    await expect(page.getByTestId('universe-recentre')).toHaveCount(0);
  });
});

/** A square of the page's picture round a point, as the bytes of a PNG: two of them differ when anything in it moved. */
const lookAt = (page: Page, at: { x: number; y: number }, half = 20): Promise<Buffer> =>
  page.screenshot({ clip: { x: at.x - half, y: at.y - half, width: 2 * half, height: 2 * half } });
/** Waits for the still frame to be drawn: whether the square at `at` looks as it did `before`. */
const looksAs = (page: Page, at: { x: number; y: number }, before: Buffer) =>
  expect.poll(async () => (await lookAt(page, at)).equals(before), { timeout: 15_000 });

test.describe('the ship with reduced motion', () => {
  test('a drag, and the keys, move the ship on screen, and a ship let go in empty sky stays where it was put', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], { calm: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await landed(page);
    const home = await parkedShip(page);
    // Empty sky, down and to the left, inside the room the ship may go in and above the notice at the bottom.
    const there = { x: home.x - 110, y: home.y + 25 };
    const homeBefore = await lookAt(page, home);
    const thereBefore = await lookAt(page, there);
    await shot(page, 'musts-drag-1-before');

    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    await page.mouse.move(there.x, there.y, { steps: 8 });
    // The hand has not let go: the ship is already under it, in the still frame.
    await looksAs(page, there, thereBefore).toBe(false);
    await looksAs(page, home, homeBefore).toBe(false);
    await shot(page, 'musts-drag-2-held');
    await page.mouse.up();
    // Let go in empty sky it stays: where the hand put it, offered back by "Recentre".
    const recentre = page.getByRole('button', { name: 'Recentre the ship', exact: true });
    await expect(recentre).toBeVisible();
    await looksAs(page, there, thereBefore).toBe(false);
    await shot(page, 'musts-drag-3-let-go');

    // Recentre draws the still frame again with the ship home.
    await recentre.click();
    await expect(recentre).toHaveCount(0);
    await looksAs(page, there, thereBefore).toBe(true);
    await looksAs(page, home, homeBefore).toBe(true);
    await shot(page, 'musts-drag-4-recentred');

    // A key moves it a fixed step a press (22 points), in the same still frame.
    await page.getByTestId('voyage-stage').focus();
    const right = { x: home.x + 3 * 22, y: home.y };
    const rightBefore = await lookAt(page, right);
    for (let press = 0; press < 3; press++) await page.keyboard.press('d');
    await looksAs(page, home, homeBefore).toBe(false);
    await looksAs(page, right, rightBefore).toBe(false);
    await shot(page, 'musts-keys-1-after-d');
  });
});

test.describe('the places beside the rail', () => {
  test('no place’s button is under the rail’s dots, however the view is turned, and the page is clean', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openVoyage(page, [], { calm: true, crowded: true });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await landed(page);
    await page.getByTestId('voyage-stage').focus();
    let overlapsSeen = 0;
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowRight']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(300);
      const under = await page.evaluate(() => {
        const boxes = (selector: string) =>
          [...document.querySelectorAll<HTMLElement>(selector)].map((node) => {
            const box = node.getBoundingClientRect();
            return {
              id: node.dataset['testid'] ?? '',
              left: box.left,
              right: box.right,
              top: box.top,
              bottom: box.bottom,
            };
          });
        const rail = boxes('[data-testid^="voyage-rail-"]');
        return boxes('[data-testid^="voyage-system-"], [data-testid^="voyage-station-"], [data-testid^="voyage-dust-"]')
          .filter((place) =>
            rail.some(
              (stop) =>
                place.left < stop.right &&
                place.right > stop.left &&
                place.top < stop.bottom &&
                place.bottom > stop.top,
            ),
          )
          .map((place) => place.id);
      });
      expect(under).toEqual([]);
      overlapsSeen += under.length;
    }
    expect(overlapsSeen).toBe(0);
    expect(await seriousViolations(page)).toEqual([]);
    await shot(page, 'musts-rail-turned-390x844');
  });
});

test.describe('the ship’s key', () => {
  test('Y on the focused stage opens "Your ship", as a tap on the ship does', async ({ page }) => {
    test.setTimeout(180_000);
    await openVoyage(page, [], { size: { width: 1440, height: 900 } });
    await expect(page.getByRole('button', { name: 'CI system 0, a star', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await landed(page);
    const sheet = page.getByRole('dialog', { name: 'Your ship' });
    await expect(sheet).toHaveCount(0);
    await page.getByTestId('voyage-stage').focus();
    await page.keyboard.press('y');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('universe-ship-title')).toHaveText('You have not landed anywhere yet');
    await shot(page, 'musts-key-y-sheet-1440x900');
    expect(await seriousViolations(page)).toEqual([]);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
  });
});
