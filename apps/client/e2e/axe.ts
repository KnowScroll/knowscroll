import Axe from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** A piece that has just come is given this many drawn frames to begin its fade. */
const STILL_FRAMES = 5;

interface Watch {
  readonly looks: Map<Element, string>;
  readonly begun: number;
  still: number;
}

/**
 * Waits until nothing with words in it has changed its opacity or its colours for a few drawn frames. `toBeVisible` is true
 * from the first frame of a fade, and `getAnimations` does not list the app's fades: they set the opacity frame by frame.
 * Pieces without words do not count: a room's motif, stars and dots pulse for as long as they are there.
 *
 * It does not see a piece that comes later than these frames: on a timer ("Back to latest"), or with a `delay` (the words
 * under a thread's round button, after 300 ms; the thread fixtures open without them). A test waits for such a piece itself
 * before it calls axe, which reads `aria-hidden` text too.
 */
export async function fadesDone(page: Page, limit = 10_000) {
  const watch = await page.evaluateHandle((): Watch => ({ looks: new Map(), begun: performance.now(), still: 0 }));
  // No time limit of its own: on a slow page the limit counts only once a look has found something that changes.
  const answer = await page.waitForFunction(
    ({ watch: { looks, begun }, watch, frames, limit }) => {
      const fieldWords = (node: Element) =>
        [node, ...node.querySelectorAll('input, textarea')]
          .map((field) =>
            field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
              ? field.value || field.placeholder
              : '',
          )
          .join('');
      const changing: string[] = [];
      for (const node of document.querySelectorAll('body *')) {
        const words = (node.textContent || fieldWords(node)).trim();
        if (words === '') continue;
        const { opacity, color, backgroundColor } = getComputedStyle(node);
        const look = `opacity ${opacity}, ${color} on ${backgroundColor}`;
        const before = looks.get(node);
        looks.set(node, look);
        if (before === undefined ? Number(opacity) < 1 : before !== look)
          changing.push(`${node.getAttribute('data-testid') ?? node.tagName} "${words.slice(0, 40)}": ${look}`);
      }
      watch.still = changing.length > 0 ? 0 : watch.still + 1;
      if (watch.still >= frames) return { changing: [] };
      return changing.length > 0 && performance.now() - begun > limit ? { changing } : false;
    },
    { watch, frames: STILL_FRAMES, limit },
    { polling: 'raf', timeout: 0 },
  );
  const { changing } = (await answer.jsonValue()) || { changing: [] };
  await watch.dispose();
  if (changing.length > 0)
    throw new Error(`After ${String(limit)} ms the page still fades:\n${changing.slice(0, 5).join('\n')}`);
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

/** The serious and critical faults of the page, or of the part of it at `within`. */
export async function seriousViolations(page: Page, within?: string) {
  const axe = new AxeBuilder({ page });
  if (within !== undefined) axe.include(within);
  const { violations } = await axe
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => ({
      rule: id,
      targets: nodes.map(
        ({ target, html, failureSummary }) =>
          `${target.join(' ')} ${html.slice(0, 160)} ${failureSummary?.slice(0, 200) ?? ''}`,
      ),
    }));
}
