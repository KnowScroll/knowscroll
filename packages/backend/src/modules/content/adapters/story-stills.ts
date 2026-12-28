import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pictureAt, prepareStaging, STAGE_WIDTH, type Staging } from '@knowscroll/scroll-model/stage';
import { drawPicture, SvgPen } from '@knowscroll/scroll-stage';
import type { Eyes, Still } from '../production/story/index.js';
import { closeChrome, launchChrome, type ChromeSettings } from './headless-chrome.js';

/** The part of a phone's screen the picture has: this much above the ground, and a strip of the ground below it. */
const ABOVE = 380;
const HEIGHT = 440;
const SCALE = 1.25;
const QUALITY = 82;

/** Several painters share a picture in another order each time, and a few of its dots differ. */
const ONE_WAY_TO_PAINT = ['--disable-gpu', '--num-raster-threads=1', '--disable-partial-raster'] as const;

const FONTS = { display: 'Bricolage Grotesque', text: 'Instrument Sans' } as const;
const FONT_FILES = [
  { family: FONTS.display, file: 'BricolageGrotesque.woff2', weights: '200 800' },
  { family: FONTS.text, file: 'InstrumentSans.woff2', weights: '400 700' },
] as const;

export interface StillSettings extends ChromeSettings {
  /** The folder with the two fonts of the pictures (`packages/design-tokens/fonts`). */
  readonly fontDir: string;
}

/** The picture of each beat that is not a quotation, as the reader sees it when the paragraph is in the middle of the screen. Pure. */
export function drawingsOf(staging: Staging): readonly { readonly paragraph: string; readonly svg: string }[] {
  const prepared = prepareStaging(staging);
  return staging.stages
    .flatMap((stage) =>
      stage.beats.map((beat) => ({ paragraph: beat.p, quotes: 'shot' in beat && beat.shot === 'quote' })),
    )
    .flatMap(({ paragraph, quotes }, index) => {
      if (quotes) return [];
      const pen = new SvgPen(FONTS);
      // Position 0 is the cover, so the first beat is at 1. No motion, and a slider where it starts.
      drawPicture(pen, pictureAt(prepared, index + 1), { above: ABOVE, time: 0 });
      return [{ paragraph, svg: pen.toString(STAGE_WIDTH, HEIGHT, ABOVE) }];
    });
}

async function fontFaces(dir: string): Promise<string> {
  const faces = await Promise.all(
    FONT_FILES.map(async ({ family, file, weights }) => {
      const data = (await readFile(join(dir, file))).toString('base64');
      return `@font-face{font-family:"${family}";font-weight:${weights};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
    }),
  );
  return faces.join('');
}

/**
 * Draws the pictures of a story for the one who checks them (D-525): with the pen and the fonts of the app, so what is judged is what the reader
 * gets. The browser only turns the SVG into a photograph. It starts for one staging, runs no script and reaches no host.
 *
 * The same drawing is photographed once and kept as long as this function: the making knows a new picture by its bytes, and even with one
 * painter one photograph in a hundred differs by a few dots.
 */
export function makeStoryStills(settings: StillSettings): Eyes['draw'] {
  const taken = new Map<string, string>();
  return async (staging): Promise<readonly Still[]> => {
    const drawings = drawingsOf(staging);
    const fresh = drawings.filter(({ svg }) => !taken.has(svg));
    if (fresh.length > 0) await photograph(settings, fresh, taken);
    return drawings.map(({ paragraph, svg }) => ({ paragraph, jpeg: taken.get(svg) ?? '' }));
  };
}

async function photograph(
  settings: StillSettings,
  drawings: ReturnType<typeof drawingsOf>,
  taken: Map<string, string>,
): Promise<void> {
  const faces = await fontFaces(settings.fontDir);
  const browser = await launchChrome({ ...settings, args: ONE_WAY_TO_PAINT });
  try {
    const context = await browser.newContext({
      viewport: { width: STAGE_WIDTH, height: HEIGHT },
      deviceScaleFactor: SCALE,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    for (const { svg } of drawings) {
      await page.setContent(`<style>${faces}body{margin:0;background:#14120D}svg{display:block}</style>${svg}`);
      const jpeg = await page.screenshot({ type: 'jpeg', quality: QUALITY });
      taken.set(svg, jpeg.toString('base64'));
    }
  } finally {
    await closeChrome(browser);
  }
}
