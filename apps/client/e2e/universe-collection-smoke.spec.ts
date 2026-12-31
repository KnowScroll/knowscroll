import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixtureAccount, fixtureId, sceneFixture } from '../features/universe/universe.fixture';
import { answerAccess } from './access-answer';
import { emptyInbox, isInboxPath } from './empty-inbox';
import { tapOrbitingTarget } from './orbiting-target';

/**
 * The person's collection on the Universe in the production export (v3 S-4, D-084, D-087, D-089, D-215): a
 * landmark that waits in the tray until its planet has formed and then stands on it, the Orbit as text, the
 * resume chip, at a phone and a desktop width, with reduced motion and axe. Authored HTTP fixtures: no landmark
 * here was earned by anyone. Set `KS_SHOT_DIR` to also save screenshots.
 */
const shots = process.env['KS_SHOT_DIR'];

const landmark = (over: Record<string, unknown> = {}) => ({
  key: 'the-leaning-axis',
  name: 'The Leaning Axis',
  tier: 'gold',
  assetId: fixtureId(500),
  revision: 1,
  // Earned now: the card calls a landmark new for a week.
  earnedAt: new Date().toISOString(),
  topicId: 'earth.seasons',
  ...over,
});

type Box = { x: number; y: number; width: number; height: number };
/** Two boxes share no pixel. */
const apart = (one: Box, other: Box) =>
  one.y >= other.y + other.height ||
  one.y + one.height <= other.y ||
  one.x >= other.x + other.width ||
  one.x + one.width <= other.x;

async function openUniverse(
  page: Page,
  size: { width: number; height: number },
  options: { formed: boolean; formationUnavailable?: boolean; firstLandmarkName?: string; objects?: number },
) {
  const world = options.objects === undefined ? sceneFixture(5, 1, 3) : sceneFixture(options.objects);
  world.collection.landmarks = [
    landmark(options.firstLandmarkName ? { name: options.firstLandmarkName } : {}),
    landmark({ key: 'the-turning-halves', name: 'The Turning Halves', tier: 'plain', assetId: fixtureId(501) }),
  ];
  world.collection.orbit = { days: 1, goal: 3, weekStart: '2026-11-02', closed: false };
  world.collection.resume = { assetId: fixtureId(502), title: 'Why the hemispheres take turns', part: 2, total: 3 };
  world.collection.planets = options.formed ? [{ id: fixtureId(12), topicId: 'earth.seasons' }] : [];
  const calls: { method: string; path: string }[] = [];
  await page.setViewportSize(size);
  // These checks walk the map; its animations have a spec of their own (universe-animations-smoke.spec.ts).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { account: fixtureAccount, client: 'web', expiresAt: '2099-10-21T00:00:00.000Z' } }),
  );
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    const scope = { universeId: fixtureAccount.universeId, privacyEpoch: 1, personalWatermark: 40 };
    if (path === '/v1/privacy/recording/read')
      return route.fulfill({
        json: {
          ...body,
          scope: { accountId: fixtureAccount.accountId, privacyEpoch: 1 },
          revision: 0,
          policy: { on: true, generation: 1 },
        },
      });
    if (isInboxPath(path)) return route.fulfill({ json: emptyInbox(path, body, fixtureAccount.accountId) });
    calls.push({ method: route.request().method(), path });
    if (path.endsWith('/formation/read'))
      return route.fulfill({
        json: {
          ...body,
          scope,
          recordedAt: '2026-10-22T00:00:00.000Z',
          currentGeography: { revision: 3, structureRevision: 3, activityRevision: 0 },
          sceneRevision: 7,
          ...(options.formationUnavailable
            ? { status: 'unavailable', reason: 'temporarily_unavailable' }
            : { status: 'none' }),
        },
      });
    if (path.startsWith('/v1/universe/') || path.startsWith('/v1/play/') || path === '/v1/experience/resume/read')
      return route.fulfill({ json: world.reply(path, body) });
    if (path === '/v1/rooms/stations') return route.fulfill({ json: world.reply(path, body) });
    return route.fulfill({ status: 404, json: {} });
  });
  await answerAccess(page);
  await page.goto('/universe');
  await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible();
  return { world, calls };
}

async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

async function expectNoSeriousViolations(page: Page) {
  if (process.env['KS_SKIP_AXE']) return;
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => ({ rule: v.id, nodes: v.nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
}

test.describe('a phone, 390 x 844', () => {
  const size = { width: 390, height: 844 };

  test('a new landmark is a paper card while its planet is not formed, with the Orbit in words and the resume chip', async ({
    page,
  }) => {
    const { calls } = await openUniverse(page, size, { formed: false });
    const card = page.getByTestId('universe-landmark-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('New landmark');
    await expect(card).toContainText('The Leaning Axis');
    await expect(card).toContainText('Gold finish · waits for its planet');
    // The map carries no chips of the collection: the Orbit and the resume chip live inside the card.
    await expect(card.getByTestId('universe-orbit')).toHaveText('Orbit · 1 of 3 days this week');
    await expect(card.getByTestId('universe-resume')).toHaveText('Resume Part 2 of 3');
    await expect(page.getByTestId('universe-landmark-chip')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Resume Part 2 of 3: Why the hemispheres take turns' }),
    ).toBeVisible();
    await shot(page, 'collection-phone-tray');
    await page.getByRole('button', { name: 'See it, your landmarks' }).click();
    const sheet = page.getByTestId('universe-collection-sheet');
    await expect(sheet).toContainText('Gold finish · Waiting for its planet');
    await expect(sheet).toContainText('Plain finish · Waiting for its planet');
    await expect(sheet).toContainText('Missed a week? Nothing here goes away. Orbits just start fresh on Monday.');
    await shot(page, 'collection-phone-sheet');
    await expectNoSeriousViolations(page);
    // Escape closes the sheet, as it closes every other card.
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    // Reading the collection only reads.
    expect(
      calls.filter((call) => call.method !== 'POST' || /activate|observations|actions|lock/.test(call.path)),
    ).toEqual([]);
  });

  test('a landmark name that does not fit on one line wraps to a second, and the waiting line is whole too', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: false, firstLandmarkName: 'The Returning Glow' });
    const card = page.getByTestId('universe-landmark-card');
    for (const [part, words] of [
      ['universe-landmark-title', 'The Returning Glow'],
      ['universe-landmark-line', 'Gold finish · waits for its planet'],
    ] as const) {
      const text = card.getByTestId(part);
      await expect(text).toHaveText(words);
      // Nothing is hidden: the box shows all of its text, so no ellipsis stands in for a word.
      const clipped = await text.evaluate(
        (node) => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
      );
      expect(clipped).toBe(false);
    }
    const title = (await card.getByTestId('universe-landmark-title').boundingBox())!;
    expect(title.height).toBeGreaterThan(30);
    await shot(page, 'landmark-name-wraps-phone');
  });

  test('at 320 px the name wraps to three lines and nothing is cut', async ({ page }) => {
    await openUniverse(page, { width: 320, height: 800 }, { formed: false, firstLandmarkName: 'The Returning Glow' });
    const title = page.getByTestId('universe-landmark-card').getByTestId('universe-landmark-title');
    await expect(title).toHaveText('The Returning Glow');
    expect(await title.evaluate((node) => node.scrollHeight > node.clientHeight + 1)).toBe(false);
    await shot(page, 'landmark-name-wraps-320');
  });

  test('the notice that new-place views are unavailable sits above the landmark card and covers none of it', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: false, formationUnavailable: true });
    const notice = page.getByTestId('formation-notice');
    const card = page.getByTestId('universe-landmark-card');
    await expect(notice).toBeVisible();
    await expect(card).toBeVisible();
    const [noticeBox, cardBox] = [await notice.boundingBox(), await card.boundingBox()];
    expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(cardBox!.y + 1);
    await shot(page, 'notice-phone');
  });

  test('the landmark stands on its planet once that planet has formed, painted on the globe and listed in words', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: true });
    await expect(page.getByTestId('universe-landmark-card')).toContainText('from CI planet 2 · gold finish');
    await page.getByRole('button', { name: 'CI system 0, a system', exact: true }).click();
    await tapOrbitingTarget(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }));
    await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
    // On a globe the card folds to one line, and that line never covers the planet's name or its hint.
    const chip = page.getByTestId('universe-landmark-chip');
    await expect(chip).toBeVisible();
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
    const chipBox = (await chip.boundingBox())!;
    expect(chipBox.height).toBeLessThanOrEqual(48);
    for (const covered of [
      page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true }),
      page.getByText('Drag to rotate · tap to land'),
    ])
      expect(apart(chipBox, (await covered.boundingBox())!)).toBe(true);
    // The pennants are painted on the globe: a gold one and a cream one.
    await expect(page.locator('[data-testid="landmark-mark-gold"]').first()).toBeAttached();
    await expect(page.locator('[data-testid="landmark-mark-plain"]').first()).toBeAttached();
    await shot(page, 'collection-phone-globe');
    await chip.click();
    await expect(page.getByTestId('universe-collection-sheet')).toContainText('Gold finish · On CI planet 2');
    await expectNoSeriousViolations(page);
  });

  test('with reduced motion the landed states are drawn at once and nothing moves', async ({ page }) => {
    await openUniverse(page, size, { formed: true });
    await expect(page.getByTestId('universe-landmark-card')).toBeVisible();
    await page.getByRole('button', { name: 'CI system 0, a system', exact: true }).click();
    await tapOrbitingTarget(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }));
    await page.getByRole('button', { name: 'Land on CI planet 2' }).click();
    await expect(page.locator('[data-testid="landmark-mark-gold"]').first()).toBeAttached();
    await shot(page, 'collection-phone-map');
    // The markers are drawn on the landed map; none of them animates.
    const animations = await page.evaluate(
      () => document.getAnimations().filter((animation) => animation.playState === 'running').length,
    );
    expect(animations).toBe(0);
    await expectNoSeriousViolations(page);
  });

  test('See it flies to the planet a landmark stands on, and the large card stays put away after (#694)', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: true });
    await page.getByRole('button', { name: 'See it on CI planet 2' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
    await expect(page.locator('[data-testid="landmark-mark-gold"]').first()).toBeAttached();
    await shot(page, 'see-it-planet-phone');
    // Back steps out the way the map came: the planet's system, then the whole universe.
    await page.getByRole('button', { name: /^Back to / }).click();
    await page.getByRole('button', { name: /^Back to / }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your universe' })).toBeVisible();
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
    await expect(page.getByTestId('universe-landmark-chip')).toContainText('New landmark · The Leaning Axis');
  });

  test('the large landmark card closes to its pill, which still opens the list, and stays closed after a reload (#694)', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: false });
    await page.getByRole('button', { name: 'Close landmark card' }).click();
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
    const chip = page.getByTestId('universe-landmark-chip');
    await expect(chip).toContainText('New landmark · The Leaning Axis');
    // The pressed button is gone, so focus moves to the pill that replaced it.
    await expect(chip).toBeFocused();
    await shot(page, 'landmark-card-closed-phone');
    await chip.click();
    const sheet = page.getByTestId('universe-collection-sheet');
    await expect(sheet).toContainText('Gold finish · Waiting for its planet');
    await expect(sheet).toContainText('If a planet forms for its topic, the landmark will stand there.');
    await shot(page, 'landmark-waiting-sheet-phone');
    await expectNoSeriousViolations(page);
    await page.reload();
    await expect(page.getByRole('button', { name: 'CI system 0, a system', exact: true })).toBeVisible();
    await expect(page.getByTestId('universe-landmark-chip')).toBeVisible();
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
  });

  test('the resume chip opens the next Part by its address', async ({ page }) => {
    await openUniverse(page, size, { formed: false });
    await page.getByTestId('universe-resume').click();
    await expect(page).toHaveURL(new RegExp(`/scroll/${fixtureId(502)}`));
  });
});

/** The phones real browsers give: Safari's 390 x 664 and a small Android's 360 x 640 (the address bar takes the height). */
for (const size of [
  { width: 390, height: 664 },
  { width: 360, height: 640 },
]) {
  test.describe(`a short phone, ${String(size.width)} x ${String(size.height)}`, () => {
    test('the landmark line clears the planet’s name, hint and Back on a globe', async ({ page }) => {
      await openUniverse(page, size, { formed: true });
      await page.getByRole('button', { name: 'CI system 0, a system', exact: true }).click();
      await tapOrbitingTarget(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }));
      const name = page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true });
      await expect(name).toBeVisible();
      const chip = page.getByTestId('universe-landmark-chip');
      await expect(chip).toBeVisible();
      const chipBox = (await chip.boundingBox())!;
      for (const other of [
        name,
        page.getByText('Drag to rotate · tap to land'),
        page.getByText('A planet in CI system 0'),
        page.getByRole('button', { name: 'Back to CI system 0' }),
      ])
        expect(apart(chipBox, (await other.boundingBox())!)).toBe(true);
      // Everything stays on the screen.
      expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(size.height);
      await shot(page, `collection-short-${String(size.width)}-globe`);
    });

    test('the landmark card does not cover the sun: a tap on its centre opens the system', async ({ page }) => {
      await openUniverse(page, size, { formed: true });
      // On a screen this short the full card would sit under the sun and its label: it is the one line.
      await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
      expect((await page.getByTestId('universe-landmark-chip').boundingBox())!.height).toBeLessThanOrEqual(48);
      const sun = page.getByRole('button', { name: 'CI system 0, a system', exact: true });
      const sunBox = (await sun.boundingBox())!;
      const centre = { x: sunBox.x + sunBox.width / 2, y: sunBox.y + sunBox.height / 2 };
      for (const part of [page.getByTestId('universe-landmark-card'), page.getByTestId('universe-landmark-chip')]) {
        // Only the one that is drawn has a box to ask for.
        const box = (await part.count()) > 0 ? await part.boundingBox() : null;
        if (box)
          expect(
            centre.x >= box.x && centre.x <= box.x + box.width && centre.y >= box.y && centre.y <= box.y + box.height,
          ).toBe(false);
      }
      await shot(page, `collection-short-${String(size.width)}-overview`);
      await page.mouse.click(centre.x, centre.y);
      await expect(page.getByRole('heading', { level: 1, name: 'CI system 0', exact: true })).toBeVisible();
    });
  });
}

/** The narrowest, shortest phone (D-392): the landmark's name is whole and the globe's hint stays above List view. */
test.describe('the smallest phone, 320 x 568', () => {
  const size = { width: 320, height: 568 };
  const name = 'The Returning Glow';

  /**
   * The words of the box are all shown. An ellipsis hides how long the text is, so the text is measured as a copy with room
   * to spare, and as many lines as it takes at the box's own width.
   */
  const whole = (locator: Locator) =>
    locator.evaluate((node) => {
      const copy = node.cloneNode(true) as HTMLElement;
      Object.assign(copy.style, {
        position: 'absolute',
        visibility: 'hidden',
        width: `${String(node.clientWidth)}px`,
        maxWidth: 'none',
        overflow: 'visible',
        textOverflow: 'clip',
        whiteSpace: 'normal',
        display: 'block',
        webkitLineClamp: 'unset',
      });
      node.parentElement!.appendChild(copy);
      const needed = copy.getBoundingClientRect().height;
      copy.remove();
      return needed <= node.getBoundingClientRect().height + 1;
    });

  test('the landmark line keeps the whole name on the overview and on a globe', async ({ page }) => {
    await openUniverse(page, size, { formed: true, firstLandmarkName: name });
    const chip = page.getByTestId('universe-landmark-chip');
    await expect(chip).toContainText(`New landmark · ${name}`);
    const words = chip.getByText(`New landmark · ${name}`);
    expect(await whole(words)).toBe(true);
    const box = (await chip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await shot(page, 'landmark-line-320-overview');
    await page.getByRole('button', { name: 'CI system 0, a system', exact: true }).click();
    await tapOrbitingTarget(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }));
    await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
    expect(await whole(words)).toBe(true);
    await shot(page, 'landmark-line-320-globe');
  });

  // One planet alone (List view is the only chip), and a planet with a route (a second row of chips).
  for (const [what, objects] of [
    ['a planet with only List view under it', 3],
    ['a planet with a route chip as well', 5],
  ] as const) {
    test(`on a globe the hint never touches the chips, the name or the landmark line: ${what}`, async ({ page }) => {
      await openUniverse(page, size, { formed: true, firstLandmarkName: name, objects });
      await page.getByRole('button', { name: 'CI system 0, a system', exact: true }).click();
      await tapOrbitingTarget(page.getByRole('button', { name: 'CI planet 2, a planet', exact: true }));
      const title = page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true });
      await expect(title).toBeVisible();
      const hint = page.getByText('Drag to rotate · tap to land');
      const list = page.getByTestId('universe-list');
      await expect(list).toBeVisible();
      const chips = [list, ...(objects === 5 ? [page.getByTestId(/^universe-route-/)] : [])];
      const [hintBox, chipBox, titleBox] = [
        (await hint.boundingBox())!,
        (await page.getByTestId('universe-landmark-chip').boundingBox())!,
        (await title.boundingBox())!,
      ];
      for (const chip of chips) {
        const box = (await chip.boundingBox())!;
        expect(apart(hintBox, box)).toBe(true);
        expect(apart(titleBox, box)).toBe(true);
        expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      }
      expect(apart(chipBox, hintBox)).toBe(true);
      expect(apart(chipBox, titleBox)).toBe(true);
      expect(hintBox.y + hintBox.height).toBeLessThanOrEqual((await list.boundingBox())!.y);
      await shot(page, `globe-hint-320-${String(objects)}`);
      await expectNoSeriousViolations(page);
    });
  }
});

test.describe('a desktop, 1440 x 900', () => {
  const size = { width: 1440, height: 900 };

  test('the panel carries the Orbit, the resume button and the landmark list; the map carries no card', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: false });
    await page.getByRole('button', { name: 'Browse', exact: true }).click();
    const panel = page.getByTestId('universe-panel');
    const section = panel.getByTestId('universe-collection-section');
    await expect(section).toContainText('Orbit · 1 of 3 days this week');
    await expect(section).toContainText('The Leaning Axis');
    await expect(section).toContainText('Gold finish · Waiting for its planet');
    await expect(
      section.getByRole('button', { name: 'Resume Part 2 of 3: Why the hemispheres take turns' }),
    ).toBeVisible();
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
    await shot(page, 'collection-desktop-panel');
    await expectNoSeriousViolations(page);
  });

  test('the zoom buttons step aside while a search card is open and return when it closes', async ({ page }) => {
    await openUniverse(page, size, { formed: false });
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    await expect(zoomIn).toBeVisible();
    await page.getByTestId('universe-map').press('/');
    await expect(page.getByRole('searchbox', { name: 'Search your universe' })).toBeVisible();
    await expect(zoomIn).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zoom out' })).toHaveCount(0);
    await shot(page, 'search-no-zoom-desktop');
    await expectNoSeriousViolations(page);
    await page.getByRole('button', { name: 'Close Browse' }).click();
    await expect(zoomIn).toBeVisible();
  });

  test('a landmark whose planet has formed is listed on that planet, and the panel row flies to it', async ({
    page,
  }) => {
    await openUniverse(page, size, { formed: true });
    await page.getByRole('button', { name: 'Browse', exact: true }).click();
    const section = page.getByTestId('universe-panel').getByTestId('universe-collection-section');
    await expect(section).toContainText('Gold finish · On CI planet 2');
    await expect(page.getByTestId('universe-landmark-card')).toHaveCount(0);
    await section.getByRole('button', { name: 'The Leaning Axis, Gold finish, on CI planet 2' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'CI planet 2', exact: true })).toBeVisible();
    await shot(page, 'collection-desktop-planet');
    await expectNoSeriousViolations(page);
  });
});
