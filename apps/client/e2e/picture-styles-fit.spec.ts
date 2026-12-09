import { expect, test, type Page } from '@playwright/test';
import broadStreet from '@knowscroll/scroll-model/fixtures/broad-street-v3-ci.json';
import fence from '@knowscroll/scroll-model/fixtures/fence-v3-ci.json';
import seasons from '@knowscroll/scroll-model/fixtures/seasons-v3-ci.json';
import { describePicture, type Picture, type PictureState, type ScrollDocumentV3 } from '@knowscroll/scroll-model';

/**
 * How a styled picture fits the essay (#895): its caption, and the height of its figure. The Folio gallery
 * (`/gallery-folio?doc=<fixture>&style=<id>`) draws the three document v3 fixtures in `ink` and `sketch`, at 390 and 1440
 * px, in light and dark, and for each of them:
 *
 * - every picture the engine has a drawer for is drawn in the style, none fell back to today's renderer (broad-street's
 *   chart, 360 units tall, used to at 390 px); the plan, which has no styled drawer, is drawn as always;
 * - a picture with a caption shows it under the drawing, inside the same plate, in the page's reading font (never the
 *   style's lettering) at body-small size, in at most three lines; one without shows none; the figure's accessible
 *   name stays the picture's words;
 * - no figure overlaps the text before or after it;
 * - nothing shifts while a held picture changes state: its figure keeps its height, and so does the page.
 *
 * Further tests: with the Text chip on, a figure has no caption (the words say it); a figure's height is known from the
 * first frame it is in the page, once the style's fonts have loaded (a Scroll opened after another); and with no style the
 * figures are exactly as tall as they always were.
 */

const documents = {
  fence: { query: 'fenceV3', document: fence as unknown as ScrollDocumentV3 },
  seasons: { query: 'seasonsV3', document: seasons as unknown as ScrollDocumentV3 },
  'broad-street': { query: 'broadStreetV3', document: broadStreet as unknown as ScrollDocumentV3 },
} as const;
type Name = keyof typeof documents;
const names = Object.keys(documents) as Name[];

const STYLES = ['ink', 'sketch'] as const;
const runs = [
  { label: '390 light', viewport: { width: 390, height: 844 }, appearance: 'light' },
  { label: '390 dark', viewport: { width: 390, height: 844 }, appearance: 'dark' },
  { label: '1440 light', viewport: { width: 1440, height: 900 }, appearance: 'light' },
  { label: '1440 dark', viewport: { width: 1440, height: 900 }, appearance: 'dark' },
] as const;

const scroller = (page: Page) => page.getByTestId('folio-scroller');

/** Opens a fixture the way a reader sees it (no toolbar unless asked) and waits for the essay to stop growing. */
async function open(
  page: Page,
  name: Name,
  run: { viewport: { width: number; height: number }; appearance: 'light' | 'dark' },
  options: { style?: string; toolbar?: boolean } = {},
) {
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    ['ks.device.preferences', JSON.stringify({ appearance: run.appearance })] as const,
  );
  await page.setViewportSize(run.viewport);
  const query = new URLSearchParams({
    doc: documents[name].query,
    ...(options.toolbar === true ? {} : { bare: '1' }),
    ...(options.style === undefined ? {} : { style: options.style }),
  });
  await page.goto(`/gallery-folio?${query.toString()}`);
  await expect(page.getByTestId('ks-folio-gallery')).toBeVisible();
  await settle(page, name, run.appearance);
}

/**
 * The essay is in the document's own appearance, every styled drawing has been built (they are built one a task, nearest
 * the screen first, so the essay is still settling until the last is) and it is laid out: its height has not changed for
 * two looks.
 */
async function settle(page: Page, name: Name, appearance: 'light' | 'dark') {
  await expect(scroller(page).getByRole('heading', { level: 1, name: documents[name].document.title })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-ks-appearance')))
    .toBe(appearance);
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-ks-figure-style]')].every(
          (drawing) =>
            drawing.getAttribute('data-ks-figure-style') === 'fallback' || drawing.querySelector('svg text') !== null,
        ),
      ),
    )
    .toBe(true);
  let last = -1;
  await expect
    .poll(async () => {
      const now = await scroller(page).evaluate((node) => node.scrollHeight);
      const stable = now === last;
      last = now;
      return stable;
    })
    .toBe(true);
}

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}

interface FigureRead {
  /** `data-ks-figure`: the picture's id and its state. */
  key: string;
  box: Box;
  /** What the figure's drawing is: the style's id, `fallback`, or null when nothing names a style (today's renderer). */
  style: string | null;
  reason: string | null;
  label: string | null;
  svg: Box | null;
  svgFont: string | null;
  caption: { words: string; box: Box; font: string; size: number; lineHeight: number; text: Box } | null;
  chip: boolean;
}

/** Every figure of the page as it is drawn now. */
function readFigures(page: Page): Promise<FigureRead[]> {
  return page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    };
    return [...document.querySelectorAll('[data-ks-figure]')].map((plate) => {
      const named = plate.querySelector('[data-ks-figure-style]');
      const svg = plate.querySelector('svg');
      const caption = plate.querySelector('[data-ks-figure-caption]');
      const words = caption?.firstElementChild ?? null;
      const wordsStyle = words === null ? null : getComputedStyle(words);
      const svgText = svg?.querySelector('text') ?? null;
      return {
        key: plate.getAttribute('data-ks-figure') ?? '',
        box: box(plate),
        style: named?.getAttribute('data-ks-figure-style') ?? null,
        reason: named?.getAttribute('data-ks-figure-reason') ?? null,
        label: plate.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null,
        svg: svg === null ? null : box(svg),
        svgFont: svgText === null ? null : getComputedStyle(svgText).fontFamily,
        caption:
          caption === null || words === null || wordsStyle === null
            ? null
            : {
                words: caption.getAttribute('data-ks-figure-caption') ?? '',
                box: box(caption),
                font: wordsStyle.fontFamily,
                size: parseFloat(wordsStyle.fontSize),
                lineHeight: parseFloat(wordsStyle.lineHeight),
                text: box(words),
              },
        chip: plate.querySelector('[aria-label="Text version of this picture"]') !== null,
      };
    });
  });
}

/** What the picture of a figure is, from its key (`<picture id>/<state as JSON>`). */
function pictureOf(name: Name, key: string): { picture: Picture; state: PictureState } {
  const slash = key.indexOf('/');
  const id = key.slice(0, slash);
  const picture = documents[name].document.pictures.find((candidate) => candidate.id === id);
  if (picture === undefined) throw new Error(`${name} has no picture ${id}`);
  return { picture, state: JSON.parse(key.slice(slash + 1)) as PictureState };
}

/** The font a beat's words are set in: the page's reading font. */
const readingFont = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const words = document.querySelector('[data-testid^="beat-"] [dir="auto"]');
    return words === null ? '' : getComputedStyle(words).fontFamily;
  });

/** Every pair of a figure and a beat (or a section heading) that share any area, in the page as it is laid out at the top. */
function overlappingText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const rect = (el: Element) => el.getBoundingClientRect();
    const figures = [...document.querySelectorAll('[data-ks-figure]')];
    const texts = [
      ...document.querySelectorAll('[data-ks-stop]:not([data-ks-stop="end"])'),
      ...document.querySelectorAll('[data-testid="folio-scroller"] h1, [data-testid="folio-scroller"] h2'),
    ];
    const out: string[] = [];
    for (const figure of figures) {
      const f = rect(figure);
      for (const text of texts) {
        const t = rect(text);
        if (f.left < t.right - 0.5 && t.left < f.right - 0.5 && f.top < t.bottom - 0.5 && t.top < f.bottom - 0.5)
          out.push(
            `${figure.getAttribute('data-ks-figure')} x ${text.getAttribute('data-ks-stop') ?? (text.textContent ?? '').slice(0, 30)}`,
          );
      }
    }
    return out;
  });
}

for (const style of STYLES) {
  for (const run of runs) {
    test(`${style} draws every figure of the three fixtures with its caption under it, none fallen back, at ${run.label}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`pageerror ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console ${message.text().slice(0, 200)}`);
      });
      let styled = 0;
      let captioned = 0;
      for (const name of names) {
        await open(page, name, run, { style });
        const reading = await readingFont(page);
        expect(reading, `${name}: the page's reading font`).not.toBe('');
        const figures = await readFigures(page);
        expect(figures.length, `${name} has figures`).toBeGreaterThan(0);
        for (const figure of figures) {
          const where = `${name} ${figure.key}`;
          const { picture, state } = pictureOf(name, figure.key);
          // the picture's words name the image, whatever draws it
          expect(figure.label, `${where}: its accessible name`).toBe(describePicture(picture, state));
          if (picture.kind === 'plan') {
            // a plan has no styled drawer: it is drawn as always, and nothing in it names a style
            expect(figure.style, `${where}: a plan is today's renderer`).toBeNull();
            expect(figure.caption, `${where}: today's renderer draws a plan's caption itself`).toBeNull();
            continue;
          }
          expect(figure.style, `${where}: drawn in ${style} (${figure.reason ?? 'no reason given'})`).toBe(style);
          expect(figure.svg, `${where}: the drawing is there`).not.toBeNull();
          styled += 1;
          if (picture.caption === undefined) {
            expect(figure.caption, `${where}: no caption to show`).toBeNull();
            continue;
          }
          captioned += 1;
          const caption = figure.caption;
          if (caption === null || figure.svg === null) throw new Error(`${where}: the caption is there`);
          expect(caption.words, `${where}: the picture's caption`).toBe(picture.caption);
          // under the drawing, inside the same plate, the Text chip below it
          expect(caption.box.top, `${where}: under the drawing`).toBeGreaterThanOrEqual(figure.svg.bottom - 1);
          expect(caption.box.left, `${where}: inside the plate`).toBeGreaterThanOrEqual(figure.box.left);
          expect(caption.box.right, `${where}: inside the plate`).toBeLessThanOrEqual(figure.box.right);
          expect(caption.box.bottom, `${where}: inside the plate`).toBeLessThanOrEqual(figure.box.bottom);
          expect(figure.chip, `${where}: the chip is still there`).toBe(true);
          // the page's reading font at body-small size, never the style's lettering
          expect(caption.font, `${where}: the reading font`).toBe(reading);
          expect(figure.svgFont, `${where}: the drawing keeps the style's lettering`).not.toBe(reading);
          // (the body-small token: 15 px on a phone, 17.5 px at the desktop's type scale)
          expect(caption.size, `${where}: body-small`).toBeCloseTo(run.viewport.width >= 1200 ? 17.5 : 15, 0);
          // at most three lines
          expect(caption.text.height, `${where}: at most three lines`).toBeLessThanOrEqual(caption.lineHeight * 3 + 1);
        }
        expect(await overlappingText(page), `${name}: figures and text`).toEqual([]);
        await expect(page.locator('[data-ks-figure-style="fallback"]')).toHaveCount(0);
      }
      // the fixtures hold the cases: styled figures, and captions on some of them
      expect(styled).toBeGreaterThan(8);
      expect(captioned).toBeGreaterThan(0);
      expect(errors, 'page and console errors').toEqual([]);
    });

    test(`${style} keeps a held picture's figure and the page still while it changes state, at ${run.label}`, async ({
      page,
    }) => {
      test.setTimeout(240_000);
      let held = 0;
      let changed = 0;
      for (const name of names) {
        await open(page, name, run, { style });
        const most = await scroller(page).evaluate((node) => node.scrollHeight - node.clientHeight);
        const height = await scroller(page).evaluate((node) => node.scrollHeight);
        interface Seen {
          keys: Set<string>;
          heights: Set<number>;
          widths: Set<number>;
          starts: Set<number>;
        }
        const seen = new Map<string, Seen>();
        for (let top = 0; top <= most; top += 120) {
          await scroller(page).evaluate((node, value) => {
            node.scrollTop = value;
          }, top);
          await page.waitForTimeout(90);
          const holds = await page.evaluate(() => {
            const root = document.querySelector('[data-testid="folio-scroller"]') as HTMLElement;
            const frame = root.getBoundingClientRect();
            return [...document.querySelectorAll('[data-testid^="hold-"]')].map((hold) => {
              const plate = hold.querySelector('[data-testid="held-figure"] [data-ks-figure]') as HTMLElement;
              const beat = hold.querySelector('[data-ks-stop]') as HTMLElement;
              const r = plate.getBoundingClientRect();
              return {
                id: hold.getAttribute('data-testid') ?? '',
                key: plate.getAttribute('data-ks-figure') ?? '',
                height: Math.round(r.height * 10) / 10,
                width: Math.round(r.width * 10) / 10,
                // where the hold's first beat is in the essay, whatever the scroll: it moves only if the layout does
                start: Math.round((root.scrollTop + beat.getBoundingClientRect().top - frame.top) * 10) / 10,
                scrollHeight: root.scrollHeight,
              };
            });
          });
          for (const hold of holds) {
            const entry = seen.get(hold.id) ?? {
              keys: new Set<string>(),
              heights: new Set<number>(),
              widths: new Set<number>(),
              starts: new Set<number>(),
            };
            entry.keys.add(hold.key);
            entry.heights.add(hold.height);
            entry.widths.add(hold.width);
            entry.starts.add(hold.start);
            seen.set(hold.id, entry);
          }
        }
        for (const [id, entry] of seen) {
          held += 1;
          if (entry.keys.size > 1) changed += 1;
          expect([...entry.heights], `${name} ${id}: the held figure's height`).toHaveLength(1);
          expect([...entry.widths], `${name} ${id}: the held figure's width`).toHaveLength(1);
          expect([...entry.starts], `${name} ${id}: where its beats start`).toHaveLength(1);
        }
        expect(await scroller(page).evaluate((node) => node.scrollHeight), `${name}: the essay's height`).toBe(height);
      }
      // the fixtures have holds, and the held figure takes more than one state in some
      expect(held).toBeGreaterThan(0);
      expect(changed).toBeGreaterThan(0);
    });
  }
}

for (const style of STYLES) {
  test(`${style} draws every figure on a short phone too: a hold with no room to pin lies flat instead of falling back`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    let flat = 0;
    for (const name of names) {
      await open(page, name, { viewport: { width: 390, height: 700 }, appearance: 'light' }, { style });
      const figures = await readFigures(page);
      for (const figure of figures) {
        const { picture } = pictureOf(name, figure.key);
        if (picture.kind === 'plan') continue;
        expect(figure.style, `${name} ${figure.key}: drawn in ${style} (${figure.reason ?? 'no reason given'})`).toBe(
          style,
        );
      }
      expect(await overlappingText(page), `${name}: figures and text`).toEqual([]);
      // a hold of a styled picture that cannot pin lies flat: each of its beats is followed by the figure, in the flow
      flat += await page.locator('[data-testid^="figure-hold-"] [data-ks-figure-style="' + style + '"]').count();
    }
    expect(flat, 'a hold of a styled picture lies flat on this screen').toBeGreaterThan(0);
  });
}

test('with the Text chip on, a styled figure shows its words and no caption of its own', async ({ page }) => {
  await open(page, 'seasons', runs[0], { style: 'ink' });
  const plate = page.locator('[data-ks-figure]').first();
  await expect(plate.getByTestId('figure-caption')).toBeVisible();
  await plate.getByRole('button', { name: 'Text version of this picture' }).click();
  await expect(plate.getByTestId('figure-caption')).toHaveCount(0);
  await expect(plate.locator('svg')).toHaveCount(0);
  await plate.getByRole('button', { name: 'Text version of this picture' }).click();
  await expect(plate.getByTestId('figure-caption')).toBeVisible();
});

test('a figure is its final height from the first frame it is in the page, when its picture was drawn before', async ({
  page,
}) => {
  // What the engine drew of a picture is remembered for the session (`plates.ts`): a Scroll opened again has its figures
  // sized exactly at their first paint, though their drawings are built a little later, one a task.
  await open(page, 'fence', runs[0], { style: 'ink', toolbar: true });
  await page.getByRole('button', { name: 'seasonsV3' }).click();
  await settle(page, 'seasons', 'light');
  await page.evaluate(() => {
    const w = window as unknown as { __frames: Record<string, Set<number>>; __watch: boolean };
    w.__frames = {};
    w.__watch = true;
    // The figures that sit in the flow (not a held one: how tall a pinned figure may be waits for the reader to have
    // measured its screen, which is nothing to do with its drawing), named by their own test ids
    const tick = () => {
      document.querySelectorAll('[data-testid^="figure-figure-"]').forEach((figure) => {
        const plate = figure.querySelector('[data-ks-figure]');
        if (plate === null) return;
        // (with the picture's own key too: the test ids of two Scrolls overlap)
        (w.__frames[`${figure.getAttribute('data-testid') ?? ''} ${plate.getAttribute('data-ks-figure') ?? ''}`] ??=
          new Set()).add(Math.round(plate.getBoundingClientRect().height * 2) / 2);
      });
      if (w.__watch) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole('button', { name: 'fenceV3' }).click();
  await settle(page, 'fence', 'light');
  await page.waitForTimeout(1000);
  const heights = await page.evaluate(() => {
    const w = window as unknown as { __frames: Record<string, Set<number>>; __watch: boolean };
    w.__watch = false;
    return Object.entries(w.__frames).map(([name, set]) => ({ name, heights: [...set] }));
  });
  expect(heights.length, 'the Scroll has figures in its flow').toBeGreaterThanOrEqual(3);
  for (const { name, heights: seen } of heights) expect(seen, `${name}: heights it had`).toHaveLength(1);
});

test('with no style the figures are as tall as they always were, with no caption of their own', async ({ page }) => {
  for (const run of [runs[0], runs[2]]) {
    await open(page, 'fence', run);
    const figures = await readFigures(page);
    expect(figures.length).toBeGreaterThan(0);
    const viewport = await scroller(page).evaluate((node) => node.clientHeight);
    const wide = run.viewport.width >= 900;
    // figureHeightFor: a share of the screen within bounds, never over three quarters of it; the plate adds its border
    // (2 + 2) and, for a figure that is not held, the strip of its chip (40)
    const share = wide ? 0.44 : 0.34;
    const [least, most] = wide ? [260, 380] : [190, 300];
    const drawing = Math.round(Math.min(Math.min(most, Math.max(least, viewport * share)), viewport * 0.75));
    for (const figure of figures) {
      expect(figure.style, `${figure.key}: nothing names a style`).toBeNull();
      expect(figure.caption, `${figure.key}: no caption of its own`).toBeNull();
      const held = Math.abs(figure.box.height - 4 - drawing) <= 1;
      expect(
        held || Math.abs(figure.box.height - (drawing + 44)) <= 1,
        `${figure.key}: ${String(figure.box.height)} px is today's ${String(drawing)} (held) or ${String(drawing + 44)}`,
      ).toBe(true);
    }
  }
});
