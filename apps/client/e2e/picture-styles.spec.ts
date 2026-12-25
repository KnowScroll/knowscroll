import { expect, test, type Page } from '@playwright/test';
import fence from '@knowscroll/scroll-model/fixtures/fence-v3-ci.json';
import { describePicture, type ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { throughTheFirstHold } from './folio-hold';
import { installPictureChecks, settle, sweepSample } from './picture-checks';

/**
 * The picture styles engine in a real browser (the gallery export; #895). Two things are checked.
 *
 * 1. The pictures board (`/gallery-folio?board=pictures&live=1`, the sample pictures of `picture-samples.json` drawn by the
 *    styled engine) ports the prototype's checker (`check-looks.cjs`): every sample, in every ported style, at every whole
 *    state and every quarter step between them, at 390 px light and dark and at 1440 px light, must show no text outside
 *    the plate, no text under 13 px at 390 (11 for a note marked small), no text over other text, no text on a stroke
 *    (walked along its centre line) or on a filled part that is not its own, and no page error. The check is made in the
 *    page from what the browser draws, independently of the engine's own audit, and no picture may have fallen back to
 *    today's renderer.
 * 2. The Folio reader with `style=<id>` draws the figures of a fixture in that style: decorative to assistive tech under
 *    the picture's words, its Text chip unchanged, a held figure moving from state to state, reduced motion setting a
 *    state at once, and, with no style or an unknown id, drawing as it always did.
 */

const STYLES = ['ink', 'sketch', 'blueprint', 'chalk', 'riso', 'engraving', 'cutout', 'notebook', 'mix'] as const;
const runs = [
  { label: '390 light', viewport: { width: 390, height: 844 }, appearance: 'light' },
  { label: '390 dark', viewport: { width: 390, height: 844 }, appearance: 'dark' },
  { label: '1440 light', viewport: { width: 1440, height: 900 }, appearance: 'light' },
] as const;
type Run = (typeof runs)[number];

/**
 * What one sweep of the board covers: its samples, and their whole and quarter positions. A sample or a state added on
 * purpose changes them: set the numbers to the ones the failing assertion received.
 */
const SAMPLES = 46;
const POSITIONS = 586;
const positionsOf = (states: number): number => (states - 1) * 4 + 1;

interface Bridge {
  samples(): { key: string; kind: string; states: number }[];
}

async function openBoard(page: Page, style: string, run: Pick<Run, 'viewport' | 'appearance'>) {
  await installPictureChecks(page);
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    ['ks.device.preferences', JSON.stringify({ appearance: run.appearance })] as const,
  );
  await page.setViewportSize(run.viewport);
  await page.goto(`/gallery-folio?board=pictures&live=1&bare=1&style=${style}`);
  await expect(page.getByTestId('picture-board')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-ks-appearance')))
    .toBe(run.appearance);
}

for (const style of STYLES) {
  for (const run of runs) {
    test(`${style} draws every sample at every whole and quarter position with no fault, at ${run.label}`, async ({
      page,
    }) => {
      test.setTimeout(420_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`pageerror ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console ${message.text().slice(0, 200)}`);
      });
      await openBoard(page, style, run);
      const samples = await page.evaluate(() => (window as unknown as { __ksPictures: Bridge }).__ksPictures.samples());
      // The board has the real pictures of the prototype's checker and the authored ones for the forms they lack, and the
      // newer kinds, which all have a drawer now (the real samples of the picture kinds fixture, and authored ones for the forms of links, slots, exchange and amounts that they lack).
      expect(
        samples.filter((s) => !(s.states >= 1)).map((s) => s.key),
        'samples with no state',
      ).toEqual([]);
      expect(samples.length, 'samples on the board (one added on purpose? set SAMPLES)').toBe(SAMPLES);
      expect(
        samples.reduce((sum, s) => sum + positionsOf(s.states), 0),
        'positions of the samples (a state added on purpose? set POSITIONS)',
      ).toBe(POSITIONS);
      expect(new Set(samples.map((s) => s.kind))).toEqual(
        new Set([
          'cycle',
          'flow',
          'grid',
          'chart',
          'statement',
          'curve',
          'scatter',
          'timeline',
          'links',
          'slots',
          'exchange',
          'amounts',
        ]),
      );
      const faults: string[] = [];
      let drawn = 0;
      for (const { key, states } of samples) {
        const swept = await test.step(key, () => sweepSample(page, key, states, run.viewport.width));
        for (const { position, fault } of swept.faults)
          faults.push(`${style} ${run.label} ${key} pos ${position}: ${fault}`);
        drawn += swept.drawn;
        // a sample that fell back stops there, and is among the faults; every other one is drawn at every position
        if (!swept.faults.some(({ fault }) => fault.startsWith('fallback')))
          expect(swept.drawn, `${style} ${run.label} ${key}: positions drawn`).toBe(positionsOf(states));
        // the drawing is the style's: the root names it, and it is not today's renderer
        if (swept.drawn > 0) expect(swept.style, `${key}: the style the drawing names`).toBe(style);
      }
      expect([...new Set(faults)], 'faults of the drawings').toEqual([]);
      expect(errors, 'page and console errors').toEqual([]);
      expect(drawn, 'positions drawn in all').toBe(POSITIONS);
    });
  }
}

/**
 * A grid of three columns at 390 px keeps room around its words (#895). The cells of three columns are narrow, so a few plate units
 * either side decide whether the words look set in a card or jammed against its edge: it used to leave 3 to 6 px. The sample is the
 * board's `authored-grid-3`, short cells such as a Scroll writes. At the plate's scale of 0.96 the table's roomy setting leaves about
 * 9 px; the check asks for 7, and for no fallback.
 */
for (const style of STYLES) {
  test(`${style} keeps the words of a grid of three columns off the edges of their cards, at 390`, async ({ page }) => {
    await openBoard(page, style, runs[0]);
    expect(await settle(page, 'authored-grid-3', 1)).toBe('ok');
    const air = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid="picture-sample-authored-grid-3"] [data-ks-figure-at] svg');
      if (!(svg instanceof SVGSVGElement)) return null;
      const sides: number[] = [];
      for (const label of svg.querySelectorAll('text[data-own^="g3s-x"]')) {
        const card = svg.querySelector(`[data-part="${label.getAttribute('data-own')}"]`)?.getBoundingClientRect();
        if (card === undefined) continue;
        const box = label.getBoundingClientRect();
        sides.push(box.left - card.left, card.right - box.right);
      }
      return { least: Math.min(...sides), cells: sides.length / 2 };
    });
    expect(air).not.toBeNull();
    expect(air?.cells).toBe(12);
    expect(air?.least, "the least air between a cell's words and its card, in px").toBeGreaterThanOrEqual(7);
  });
}

// The reader's largest text size (200 %) is not swept here: the board builds every sample at once, which on a loaded runner holds
// the page past any sane wait, while a reader draws one or two pictures at a time. What 200 % must do (fit with no fault, or fail the
// audit so the host draws the list) is the pen's audit, unit-tested in packages/ui (styled/), and the host's fallback is tested there.

const words = (() => {
  const document = fence as unknown as ScrollDocumentV3;
  const beat = document.sections.flatMap((section) => section.beats).find((b) => b.show !== undefined);
  const shown = beat?.show;
  const picture = document.pictures.find((p) => p.id === shown?.picture);
  if (shown === undefined || picture === undefined) throw new Error('fence shows a picture');
  return { picture, text: describePicture(picture, shown.state) };
})();

async function openReader(page: Page, query: Record<string, string>, appearance: 'light' | 'dark' = 'light') {
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    ['ks.device.preferences', JSON.stringify({ appearance })] as const,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/gallery-folio?${new URLSearchParams({ bare: '1', doc: 'fenceV3', ...query }).toString()}`);
  await expect(page.getByTestId('ks-folio-gallery')).toBeVisible();
  await expect(page.getByTestId('folio-scroller').getByRole('heading', { level: 1 })).toBeVisible();
}

test('with no style the figures are drawn as they always were: nothing in them names a style', async ({ page }) => {
  await openReader(page, {});
  await expect(page.locator('[data-ks-figure]').first()).toBeVisible();
  await expect(page.locator('[data-ks-figure-style]')).toHaveCount(0);
});

test('an id that is not one of the nine styles is drawn as no style at all', async ({ page }) => {
  await openReader(page, { style: 'comic' });
  await expect(page.locator('[data-ks-figure]').first()).toBeVisible();
  await expect(page.locator('[data-ks-figure-style]')).toHaveCount(0);
});

for (const style of STYLES) {
  test(`the reader draws its figures in ${style}: decorative under the picture's words, nothing fallen back`, async ({
    page,
  }) => {
    await openReader(page, { style });
    const plate = page.locator('[data-ks-figure]').first();
    const drawn = plate.locator(`[data-ks-figure-style="${style}"]`);
    await expect(drawn).toBeVisible();
    // the words of the picture name the image, the drawing itself is hidden from assistive tech
    await expect(plate.getByRole('img', { name: words.text, exact: true })).toBeVisible();
    await expect(drawn.locator('svg').first()).toHaveAttribute('aria-hidden', 'true');
    await expect(drawn.locator('svg text').first()).toBeVisible();
    await expect(page.locator('[data-ks-figure-style="fallback"]')).toHaveCount(0);
  });
}

test('the Text chip still swaps a styled picture for its words, and back', async ({ page }) => {
  await openReader(page, { style: 'ink' });
  const plate = page.locator('[data-ks-figure]').first();
  await expect(plate.locator('svg text').first()).toBeVisible();
  await plate.getByRole('button', { name: 'Text version of this picture' }).click();
  await expect(plate.getByText(words.text, { exact: true })).toBeVisible();
  await expect(plate.locator('svg')).toHaveCount(0);
  await plate.getByRole('button', { name: 'Text version of this picture' }).click();
  await expect(plate.locator('svg text').first()).toBeVisible();
});

test('a held figure in ink moves from state to state while its beats pass, and a drawing in dark follows the page', async ({
  page,
}) => {
  await openReader(page, { style: 'ink' }, 'dark');
  await expect(page.locator('[data-testid^="hold-"]').first()).toBeVisible();
  const rows = await throughTheFirstHold(page);
  const keys = new Set(rows.map((row) => row.key));
  expect(keys.size, 'the held figure takes more than one state').toBeGreaterThanOrEqual(2);
  expect(
    rows.some((row) => row.transition === 'tween'),
    'it glides',
  ).toBe(true);
  await expect(page.locator('[data-ks-figure-style="ink"]').first()).toBeVisible();
  // dark: the plate is the style's own dark paper
  const paper = await page.evaluate(() => {
    const plate = document.querySelector('[data-ks-figure-style="ink"]');
    return plate === null ? '' : getComputedStyle(plate).backgroundColor;
  });
  expect(paper).toBe('rgb(22, 20, 15)');
});

test('under reduced motion a held figure in ink never glides: it takes each state at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openReader(page, { style: 'ink', motion: 'reduce' });
  await expect(page.locator('[data-testid^="hold-"]').first()).toBeVisible();
  const rows = await throughTheFirstHold(page);
  expect(new Set(rows.map((row) => row.key)).size).toBeGreaterThanOrEqual(2);
  for (const row of rows) expect(row.transition).not.toBe('tween');
});

test('a state a control produces has a place in the drawing: the pick of fence lights its item', async ({ page }) => {
  await openReader(page, { style: 'sketch' });
  const pick = page.getByTestId('picture-control-pick');
  await pick.scrollIntoViewIfNeeded();
  const chips = pick.getByRole('radio');
  await expect(chips.first()).toBeVisible();
  await chips.nth(1).click();
  await expect(page.locator('[data-ks-figure-style="sketch"]').first()).toBeVisible();
  await expect(page.locator('[data-ks-figure-style="fallback"]')).toHaveCount(0);
});

test('a linked phrase puts its part at full focus in the styled drawing', async ({ page }) => {
  await openReader(page, { style: 'ink' });
  const fenceDocument = fence as unknown as ScrollDocumentV3;
  const linked = fenceDocument.sections.flatMap((section) => section.beats).find((beat) => beat.links.length > 0);
  const link = linked?.links[0];
  if (linked === undefined || link === undefined) throw new Error('fence has a linked phrase');
  const phrase = page
    .getByTestId(`beat-${linked.id}`)
    .getByRole('button', { name: `Show ${link.phrase} in the picture` });
  await phrase.scrollIntoViewIfNeeded();
  await phrase.click();
  // the part is drawn in its accent look at full opacity
  await expect
    .poll(() =>
      page.evaluate((part) => {
        const group = [...document.querySelectorAll(`[data-ks-figure-style="ink"] [data-part="${part}"]`)].at(0);
        const accent = group?.querySelector('[data-acc]');
        return accent === null || accent === undefined ? 0 : Number(accent.getAttribute('opacity') ?? 0);
      }, link.part),
    )
    .toBeGreaterThan(0.99);
});
