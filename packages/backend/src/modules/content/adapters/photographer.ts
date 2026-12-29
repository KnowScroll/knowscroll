import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { closeChrome, launchChrome, type ChromeSettings } from './headless-chrome.js';

const QUALITY = 82;

/** Several painters share a picture in another order each time, and a few of its dots differ. */
const ONE_WAY_TO_PAINT = ['--disable-gpu', '--num-raster-threads=1', '--disable-partial-raster'] as const;

export const PICTURE_FONTS = { display: 'Bricolage Grotesque', text: 'Instrument Sans' } as const;
const FONT_FILES = [
  { family: PICTURE_FONTS.display, file: 'BricolageGrotesque.woff2', weights: '200 800' },
  { family: PICTURE_FONTS.text, file: 'InstrumentSans.woff2', weights: '400 700' },
] as const;

export interface StillSettings extends ChromeSettings {
  /** The folder with the two fonts of the pictures (`packages/design-tokens/fonts`). */
  readonly fontDir: string;
}

export interface PhotographSize {
  readonly width: number;
  readonly height: number;
  /** Dots of the photograph for each unit of the page. */
  readonly scale: number;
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

/** JPEG photographs of small pages, in their order. One browser takes them all; it runs no script and reaches no host. */
export async function photograph(
  settings: StillSettings,
  { width, height, scale }: PhotographSize,
  pages: readonly { readonly style: string; readonly body: string }[],
): Promise<readonly Buffer[]> {
  const faces = await fontFaces(settings.fontDir);
  const browser = await launchChrome({ ...settings, args: ONE_WAY_TO_PAINT });
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: scale,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const taken: Buffer[] = [];
    for (const { style, body } of pages) {
      await page.setContent(`<style>${faces}${style}</style>${body}`);
      taken.push(await page.screenshot({ type: 'jpeg', quality: QUALITY }));
    }
    return taken;
  } finally {
    await closeChrome(browser);
  }
}
