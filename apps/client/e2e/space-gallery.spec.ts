import { expect, test, type Page } from '@playwright/test';
import { tabRound } from './tab-round';
import { landed, stampFrames } from './voyage-fixture';

/**
 * The renderer gate for the space views (v3 U-0, D-100), over the gallery export. It proves, in a
 * real browser with a real WebGL 2 context: the scene draws, the 30 fps cap holds, the loop stops
 * off screen and in a hidden tab, reduced motion draws one frame and stops, and the plain lists
 * replace the scene when WebGL is missing or lost. The numbers are printed so the PR can quote them.
 */

interface Stats {
  readonly frames: number;
  readonly meanIntervalMs: number | null;
  readonly minIntervalMs: number | null;
  readonly meanDrawMs: number | null;
  readonly lastProbe: { litPixels: number; sampledPixels: number; signature: number } | null;
  readonly failure: string | null;
}

interface Recorder {
  stats(): Stats;
  reset(): void;
}
declare global {
  interface Window {
    __ksSpace?: Recorder;
  }
}

const stats = (page: Page): Promise<Stats> => page.evaluate(() => window.__ksSpace!.stats());

async function openScene(page: Page, query = ''): Promise<void> {
  await page.goto(`/gallery-space${query}`);
  await expect(page.getByTestId('ks-space-gallery')).toBeVisible();
  await page.waitForFunction(() => (window.__ksSpace?.stats().frames ?? 0) >= 3, undefined, { timeout: 30_000 });
}

test('draws the scene and holds the 30 fps cap', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openScene(page);
  await page.evaluate(() => window.__ksSpace!.reset());
  await page.waitForTimeout(4000);
  const measured = await stats(page);

  // The canvas is drawing: lit pixels were read back, and the picture moved between two probes.
  expect(measured.failure).toBeNull();
  expect(measured.lastProbe!.litPixels).toBeGreaterThan(20);
  const firstSignature = measured.lastProbe!.signature;
  await page.waitForFunction((before) => window.__ksSpace!.stats().lastProbe?.signature !== before, firstSignature, {
    timeout: 10_000,
  });

  // The cap: frames are at least ~33 ms apart (one vsync of slack), so never more than ~30 per second.
  expect(measured.meanIntervalMs).not.toBeNull();
  expect(measured.meanIntervalMs!).toBeGreaterThanOrEqual(30);
  expect(measured.minIntervalMs!).toBeGreaterThanOrEqual(31);

  const line = `space gate (web, 390x844): mean interval ${measured.meanIntervalMs!.toFixed(1)} ms, min ${measured.minIntervalMs!.toFixed(1)} ms, mean draw ${measured.meanDrawMs!.toFixed(1)} ms, lit ${measured.lastProbe!.litPixels}/${measured.lastProbe!.sampledPixels}`;
  // eslint-disable-next-line no-console -- the gate numbers go in the PR description
  console.log(line);
  await testInfo.attach('space-gate-numbers', { body: line, contentType: 'text/plain' });
  await page.screenshot({ path: testInfo.outputPath('space-390x844.png') });
});

test('draws the Universe composition (systems, a station, the ship) and holds the cap', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openScene(page, '?scene=universe');
  await page.evaluate(() => window.__ksSpace!.reset());
  await page.waitForTimeout(4000);
  const measured = await stats(page);
  expect(measured.failure).toBeNull();
  expect(measured.lastProbe!.litPixels).toBeGreaterThan(20);
  expect(measured.meanIntervalMs!).toBeGreaterThanOrEqual(30);
  expect(measured.minIntervalMs!).toBeGreaterThanOrEqual(31);
  // The labels of the sample systems are views over the canvas, reachable by name.
  await expect(page.getByRole('button', { name: 'Sample system one, a system', exact: true })).toBeVisible();
  const line = `universe scene (web, 390x844): mean interval ${measured.meanIntervalMs!.toFixed(1)} ms, min ${measured.minIntervalMs!.toFixed(1)} ms, mean draw ${measured.meanDrawMs!.toFixed(1)} ms over ${measured.frames} frames`;
  // eslint-disable-next-line no-console -- the numbers go in the PR description
  console.log(line);
  await testInfo.attach('universe-scene-numbers', { body: line, contentType: 'text/plain' });
  await page.screenshot({ path: testInfo.outputPath('universe-scene-390x844.png') });
});

test('draws at a desktop size too', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openScene(page);
  // The second look at the pixels: one is taken at the first frame and at every 15th after it.
  await page.waitForFunction(() => window.__ksSpace!.stats().frames >= 16, undefined, { timeout: 30_000 });
  const measured = await stats(page);
  expect(measured.failure).toBeNull();
  expect(measured.lastProbe!.litPixels).toBeGreaterThan(20);
  await page.screenshot({ path: testInfo.outputPath('space-1440x900.png') });
});

test('pauses when the scene is scrolled off screen and resumes when it returns', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openScene(page);

  await page.getByText('End of the page.').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const paused = (await stats(page)).frames;
  await page.waitForTimeout(800);
  expect((await stats(page)).frames).toBe(paused);

  await page.getByTestId('ks-space-stage').scrollIntoViewIfNeeded();
  await page.waitForFunction((before) => window.__ksSpace!.stats().frames > before + 3, paused, { timeout: 10_000 });
});

test('pauses when the tab is hidden and resumes when it is shown', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openScene(page);
  const setVisibility = (state: 'hidden' | 'visible') =>
    page.evaluate((next) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  await setVisibility('hidden');
  await page.waitForTimeout(500);
  const paused = (await stats(page)).frames;
  await page.waitForTimeout(800);
  expect((await stats(page)).frames).toBe(paused);

  await setVisibility('visible');
  await page.waitForFunction((before) => window.__ksSpace!.stats().frames > before + 3, paused, { timeout: 10_000 });
});

test('with reduced motion it draws one frame and starts no loop', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gallery-space');
  await expect(page.getByTestId('ks-space-gallery')).toBeVisible();
  await page.waitForFunction(() => (window.__ksSpace?.stats().frames ?? 0) >= 1, undefined, { timeout: 30_000 });
  await page.waitForTimeout(2000);
  const measured = await stats(page);
  expect(measured.frames).toBe(1);
  expect(measured.lastProbe!.litPixels).toBeGreaterThan(20);
  await expect(page.getByTestId('ks-space-readout')).toContainText('reduced motion');
  await testInfo.attach('space-gate-numbers', {
    body: `space gate (web, reduced motion): ${measured.frames} frame after 2 s`,
    contentType: 'text/plain',
  });
});

/** The colour of one pixel of the page's WebGL canvas, read back through a 2D copy (the gallery keeps the drawing buffer). */
const canvasPixel = (page: Page, x: number, y: number): Promise<number[]> =>
  page.evaluate(
    ([px, py]) => {
      const source = document.querySelector('canvas')!;
      const copy = document.createElement('canvas');
      copy.width = source.width;
      copy.height = source.height;
      const context = copy.getContext('2d')!;
      context.drawImage(source, 0, 0);
      const scale = source.width / source.clientWidth;
      return Array.from(context.getImageData(Math.round(px! * scale), Math.round(py! * scale), 1, 1).data);
    },
    [x, y],
  );

async function openCrossing(page: Page, query: string): Promise<void> {
  await page.goto(`/gallery-space?scene=crossing&${query}`);
  await expect(page.getByTestId('ks-crossing-ready')).toBeAttached({ timeout: 30_000 });
}

test.describe('the crossing', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('draws the way through opening at film time 0.30, shader and marks', async ({ page }, testInfo) => {
    await openCrossing(page, 'q=0.30');
    await expect(page.getByTestId('ks-crossing-label-opens')).toBeVisible();
    await expect(page.getByTestId('ks-crossing-label-course')).toHaveCount(0);
    await expect(page.getByTestId('ks-crossing-ring')).toHaveCount(0);
    // The shader's ball is lit at the screen's centre line, 0.43 down; the corner is the black sky.
    const [red, green, blue] = await canvasPixel(page, 195, Math.round(844 * 0.43));
    expect(green! + blue! + red!).toBeGreaterThan(150);
    const [cornerRed, cornerGreen, cornerBlue] = await canvasPixel(page, 4, 4);
    expect(cornerRed! + cornerGreen! + cornerBlue!).toBeLessThan(150);
    await page.screenshot({ path: testInfo.outputPath('crossing-q0.30.png') });
  });

  test('draws the course, the ring and the two bubbles at 0.10, and the shared names at 0.64', async ({ page }) => {
    await openCrossing(page, 'q=0.10&name=Ravi');
    await expect(page.getByTestId('ks-crossing-label-course')).toContainText('Setting course for Ravi’s universe');
    await expect(page.getByTestId('ks-crossing-ring')).toBeVisible();
    await expect(page.getByTestId('ks-crossing-behind')).toBeVisible();
    await expect(page.getByTestId('ks-crossing-ahead')).toBeVisible();
    await openCrossing(page, 'q=0.64&shared=Attention,Stars');
    await expect(page.getByTestId('ks-crossing-name-0')).toContainText('Attention');
    await expect(page.getByTestId('ks-crossing-name-1')).toContainText('Stars');
    await expect(page.getByTestId('ks-crossing-label-common')).toBeVisible();
  });

  test('the way home swaps the words and has no names in common', async ({ page }) => {
    await openCrossing(page, 'q=0.10&dir=home');
    await expect(page.getByTestId('ks-crossing-label-course')).toContainText('Setting course for home');
    await openCrossing(page, 'q=0.64&dir=home&shared=Attention,Stars');
    await expect(page.getByTestId('ks-crossing-name-0')).toHaveCount(0);
  });

  test('plays the film to its white flash', async ({ page }) => {
    await openCrossing(page, 'play=1&seen=1');
    await expect(page.getByTestId('ks-crossing-flash')).toBeVisible({ timeout: 45_000 });
  });

  test('with reduced motion it plays no film', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/gallery-space?scene=crossing&play=1');
    await expect(page.getByTestId('ks-crossing-reduced')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('canvas')).toHaveCount(0);
  });
});

/** The drawing of a star being born (#811): SVG over a dark sky, one still at a birth time. */
test.describe('the birth of a star', () => {
  test('draws the burst at 0.6 s, 1.3 s and 2.0 s, hidden from assistive technology', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const t of ['0.6', '1.3', '2.0']) {
      await page.goto(`/gallery-space?scene=birth&t=${t}&r=88`);
      // The page says it has put the still on the screen; no wait is for a moment inside an animation.
      await expect(page.getByTestId('ks-birth-ready')).toHaveAttribute(
        'aria-label',
        `drawn t ${Number(t).toFixed(3)}`,
        {
          timeout: 30_000,
        },
      );
      const burst = page.getByTestId('universe-core-burst');
      await expect(burst).toBeAttached();
      await expect(burst).toHaveAttribute('aria-hidden', 'true');
      await expect(burst.locator('svg')).toHaveCount(1);
      await page.screenshot({ path: testInfo.outputPath(`birth-t${t}.png`) });
    }
  });
});

/**
 * The Universe stage over the labelled sample (#811), as the Android flow `maestro/voyage.yaml` flies it. The flow runs only
 * on a pull request labelled `run-native`, so this keeps its names in the required checks: since #875 the new look calls a
 * system "a star" in every word, and the flow waited for "a system" until #1061.
 */
test.describe('the voyage over the sample universe', () => {
  test('names its places as the Android flow waits for them, and a tap on a star shows its planets', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/gallery-space?scene=voyage&motion=full');
    await expect(page.getByTestId('ks-space-gallery')).toBeVisible({ timeout: 30_000 });
    const star = page.getByRole('button', { name: 'Sample system one, a star', exact: true });
    await expect(star).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('ks-voyage-failure')).toHaveCount(0);
    await star.click();
    await expect(page.getByRole('button', { name: /^Sample planet .*, a planet$/ }).first()).toBeVisible({
      timeout: 30_000,
    });
  });

  /**
   * Where #995 was found: at the cluster stop of nine stars some are named far off the stage, and a Tab to one scrolled
   * the stage by some 1,460 points, the canvas with it, and paused the frame loop for good.
   */
  test('tabbing through every name at a cluster of nine stars never scrolls the stage, and frames keep coming', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.addInitScript(stampFrames);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/gallery-space?scene=voyage&groups=2&motion=full');
    await expect(page.getByRole('button', { name: 'Sample system one, a star', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await landed(page);
    await page.getByTestId('voyage-stage').focus();
    expect(await tabRound(page)).toBeGreaterThan(0);
  });
});

/** The two maps of a planet (#811): SVG over labelled sample data, nothing to draw with WebGL. */
test.describe('the maps of a planet', () => {
  const open = async (page: Page, query: string): Promise<void> => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/gallery-space?scene=maps&${query}`);
    await expect(page.getByTestId('flat-planet')).toBeAttached({ timeout: 30_000 });
  };

  test('map 1 names only the formed regions, hides its drawing and offers every region as a button', async ({
    page,
  }, testInfo) => {
    await open(page, 'map=1&regions=4');
    await expect(page.getByRole('heading', { name: 'Map of Sample planet' })).toBeVisible();
    await expect(page.getByTestId('map-region-count')).toHaveText('4 regions');
    await expect(page.getByRole('button', { name: /, a region$/ })).toHaveCount(4);
    // The drawing is out of the accessibility tree and is not a tab stop; the rows are.
    const drawing = page.getByTestId('flat-planet');
    await expect(drawing).toHaveAttribute('aria-hidden', 'true');
    expect(await drawing.locator('a, button, input, select, textarea, [tabindex]').count()).toBe(0);
    // Nothing on the page says anything about land that is not reached.
    const text =
      (await page.locator('body').innerText()) +
      (await page
        .locator('[aria-label]')
        .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')).join(' ')));
    expect(text).not.toMatch(/uncharted|not reached|unreached|locked|grey|gray|left to|more to|under cloud| of \d+/i);
    expect(new Set(text.match(/Sample region \d+/g))).toEqual(
      new Set(['Sample region 1', 'Sample region 2', 'Sample region 3', 'Sample region 4']),
    );
    await page.screenshot({ path: testInfo.outputPath('maps-map1-390x844.png') });
  });

  test('Tab goes to Back, then to the regions in order, and never into the drawing', async ({ page }) => {
    await open(page, 'map=1&regions=4');
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('Back to Sample planet');
    const seen: string[] = [];
    for (let step = 0; step < 4; step++) {
      await page.keyboard.press('Tab');
      seen.push(await focused());
    }
    expect(seen).toEqual([
      'Sample region 1, a region',
      'Sample region 2, a region',
      'Sample region 3, a region',
      'Sample region 4, a region',
    ]);
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('');
  });

  test('a region opens its own map, Open stays on the page, and Back returns to the map', async ({
    page,
  }, testInfo) => {
    await open(page, 'map=1&regions=4');
    await page.getByRole('button', { name: 'Sample region 2, a region' }).click();
    await expect(page.getByRole('heading', { name: 'Sample region 2' })).toBeVisible();
    await expect(page.getByText('Next from here')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Watch as a Reel' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('maps-map2-390x844.png') });
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.getByTestId('ks-maps-last')).toHaveAttribute('aria-label', 'Open encounter');
    await expect(page.getByRole('heading', { name: 'Sample region 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to Map of Sample planet' }).click();
    await expect(page.getByRole('heading', { name: 'Map of Sample planet' })).toBeVisible();
  });

  test('a region across the seam draws whole on its own map, and the screen is pinned to the Light values', async ({
    page,
  }) => {
    await open(page, 'map=2&regions=4&seam=1');
    await expect(page.getByRole('heading', { name: 'Sample region 4' })).toBeVisible();
    // The Universe looks the same in Light and Dark: the screen is a printed surface.
    await expect(page.getByTestId('map-screen')).toHaveAttribute('data-ks-appearance', 'light');
  });

  test('at 1440 px the list stands beside the drawing, not over it', async ({ page }) => {
    await open(page, 'map=1&regions=4');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByTestId('map-regions')).toBeVisible();
    // The resize lays the page out again, and the drawing can go and come back between two looks at it. So both are measured
    // again until they stand there (#1007).
    await expect(async () => {
      const drawing = await page.getByTestId('flat-planet').boundingBox();
      const list = await page.getByTestId('map-regions').boundingBox();
      if (drawing === null || list === null) throw new Error('not laid out yet');
      expect(list.x).toBeGreaterThanOrEqual(drawing.x + drawing.width);
      expect(drawing.y + drawing.height).toBeLessThanOrEqual(900);
    }).toPass({ timeout: 15_000 });
  });
});

test.describe('without WebGL', () => {
  test('the plain lists replace the scene when WebGL cannot be created', async ({ page }) => {
    await page.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- kept to call it back with the right `this`
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        if (kind === 'webgl' || kind === 'webgl2' || kind === 'experimental-webgl') return null;
        return (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof original;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/gallery-space');
    const lists = page.getByTestId('ks-space-simple');
    await expect(lists).toBeVisible({ timeout: 30_000 });
    await expect(lists.getByRole('heading', { name: 'Sample system' })).toBeVisible();
    await expect(lists.getByRole('button', { name: /First sample planet/ })).toBeVisible();
    await expect(page.getByTestId('ks-space-readout')).toContainText('Simple lists shown');
  });

  test('the plain lists replace the scene when the WebGL context is lost', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openScene(page);
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas')!;
      const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl'))!;
      gl.getExtension('WEBGL_lose_context')!.loseContext();
    });
    await expect(page.getByTestId('ks-space-simple')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.getByTestId('ks-space-readout')).toContainText('context-lost');
  });
});
