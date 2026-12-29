import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { Scroll } from '@knowscroll/scroll-model';
import {
  actions,
  atRest,
  next,
  openFromExplore,
  paragraph,
  press,
  reader,
  sample,
  topOf,
  toTheEnd,
} from './story-page';

/**
 * The end of a Scroll: all of it can be read, its controls are there, and the edge of the next cover is in sight, whatever kind its last
 * paragraph is and whatever the shape of the screen. Over the production export with labelled HTTP fixtures.
 */
const [last, ...before] = [...sample.paragraphs].reverse();
if (last === undefined) throw new Error('the sample has paragraphs');
/** The sample with its last paragraph as a quotation. */
const quoted = Scroll.parse({
  ...sample,
  paragraphs: [...before.reverse(), { kind: 'quote', id: last.id, text: last.text, by: 'A writer of 1854' }],
});
/** How much of the next cover is in sight. */
const EDGE = 92;

for (const viewport of [
  { width: 360, height: 692 },
  { width: 844, height: 390 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
])
  for (const [kind, scrollDocument] of [
    ['told', sample],
    ['quote', quoted],
  ] as const)
    test(`a last paragraph that is ${kind} is read to its end (${String(viewport.width)} x ${String(viewport.height)})`, async ({
      page,
    }) => {
      await openFromExplore(page, { viewport, scrollDocument, covers: { hand: 3 } });
      await toTheEnd(page);
      await atRest(page);
      await expect(paragraph(page, last.id)).toBeInViewport({ ratio: 1 });
      await expect(actions(page)).toHaveCSS('opacity', '1');
      const { x, y } = (await next(page).boundingBox())!;
      // The browser ends a page on a whole pixel.
      expect(Math.abs(viewport.height - y - EDGE)).toBeLessThanOrEqual(1);

      // Beside the words the picture is too wide for a title over it, on the edge as on the cover itself.
      const picture = (await next(page).getByTestId('story-picture').boundingBox())!;
      const title = (await reader(page).getByTestId('story-next-title').boundingBox())!;
      if (picture.width < viewport.width) expect(title.x).toBeGreaterThanOrEqual(x + picture.width);
      const folder = process.env['KS_STORY_SHOTS'];
      if (folder !== undefined)
        await page.screenshot({ path: join(folder, `end-${kind}-${String(viewport.width)}.png`) });

      // The Tab key goes on from the row of actions to Next.
      const end = await topOf(page);
      await expect(async () => {
        await page.keyboard.press('Tab');
        await expect(next(page)).toBeFocused({ timeout: 100 });
      }).toPass();
      expect(await topOf(page)).toBe(end);
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('story-cover').getByRole('heading', { level: 1 })).toHaveText(
        'CI encounter fixture 2',
      );
    });

test('Next after a long read brings a new cover, though the hand it was in has grown too old', async ({ page }) => {
  await page.clock.install();
  await openFromExplore(page, { covers: { hand: 3 } });
  await toTheEnd(page);
  await page.clock.fastForward('15:00');
  await press(page, 'End');
  await next(page).click();
  await expect(page.getByTestId('story-reader')).toHaveCount(0);
  await expect(page.getByTestId('story-cover')).toBeVisible();
});
