import Axe from '@axe-core/playwright';
import { errors, type Page } from '@playwright/test';

/** A piece that has just come is given this many drawn frames to begin its fade. */
const STILL_FRAMES = 5;

interface Watch {
  readonly looks: Map<Element, string>;
  still: number;
  changing: string[];
}

/**
 * Waits until nothing with words in it has changed its opacity or its colours for a few drawn frames. `toBeVisible` is true
 * from the first frame of a fade, and `getAnimations` does not list the app's fades: they set the opacity frame by frame.
 * Pieces without words do not count: a room's motif, stars and dots pulse for as long as they are there.
 */
export async function fadesDone(page: Page, limit = 10_000) {
  const watch = await page.evaluateHandle((): Watch => ({ looks: new Map(), still: 0, changing: [] }));
  try {
    await page.waitForFunction(
      ({ watch: { looks }, watch, frames }) => {
        const changing: string[] = [];
        for (const node of document.querySelectorAll('body *')) {
          const words = (node.textContent ?? '').trim();
          if (words === '') continue;
          const { opacity, color, backgroundColor } = getComputedStyle(node);
          const look = `opacity ${opacity}, ${color} on ${backgroundColor}`;
          const before = looks.get(node);
          looks.set(node, look);
          if (before === undefined ? Number(opacity) < 1 : before !== look)
            changing.push(`${node.getAttribute('data-testid') ?? node.tagName} "${words.slice(0, 40)}": ${look}`);
        }
        if (changing.length > 0) watch.changing = changing;
        watch.still = changing.length > 0 ? 0 : watch.still + 1;
        return watch.still >= frames;
      },
      { watch, frames: STILL_FRAMES },
      { polling: 'raf', timeout: limit },
    );
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
    const changing = await watch.evaluate((seen) => seen.changing.slice(0, 5));
    throw new Error(`After ${String(limit)} ms the page still fades:\n${changing.join('\n')}`, { cause: error });
  } finally {
    await watch.dispose();
  }
}

/** axe over a page that stands still: it would read a half-faded text as low contrast. Every spec uses this one. */
export class AxeBuilder extends Axe {
  readonly #page: Page;

  constructor(options: ConstructorParameters<typeof Axe>[0]) {
    super(options);
    this.#page = options.page;
  }

  override async analyze() {
    await fadesDone(this.#page);
    return super.analyze();
  }
}
