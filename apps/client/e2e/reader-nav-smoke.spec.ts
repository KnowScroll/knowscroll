import { expect, test, type Page } from '@playwright/test';
import { encounterFixture, id, readCover, type EncounterFixtureOptions } from './encounter-fixture';
import {
  act,
  actions,
  atRest,
  foot,
  next,
  openFromExplore,
  paragraph,
  press,
  reader,
  sample,
  title,
  toTheEnd,
} from './story-page';

/**
 * How a Scroll moves between the Parts of its series, wherever it is opened, and what a sheet over it leaves behind (D-134, D-184). The
 * Scroll is served by authored HTTP fixtures, so this proves the app's wiring, not the backend.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

/** Opens a Part of a series on its own address, as a person who followed a link does. */
async function openByAddress(page: Page, parts: number, options: EncounterFixtureOptions & { part?: number } = {}) {
  const { part = 0, ...rest } = options;
  const served = await encounterFixture(page, 'scroll', { viewport: phone, direct: { parts }, ...rest });
  await page.goto(`/scroll/${id(300 + part)}`);
  await expect(title(page)).toBeInViewport();
  return served;
}

const addressIs = (page: Page, n: number) => expect(page).toHaveURL(new RegExp(`/scroll/${id(300 + n)}$`));
const opened = (served: { commands: { path: string; body: Record<string, unknown> }[] }) =>
  served.commands
    .filter((call) => call.path === '/v1/experience/open')
    .map((call) => (call.body.target as { assetId: string }).assetId);

test.describe('a Scroll opened by its address (/scroll/<id>)', () => {
  test('the end names the next Part and opens it, and the arrows move between Parts', async ({ page }) => {
    const served = await openByAddress(page, 3);
    await expect(foot(page)).toContainText('Part 1 of 3');
    // The first Part has no Part before it: the key moves nothing.
    await press(page, 'ArrowLeft');
    await page.waitForTimeout(300);
    expect(opened(served)).toEqual([id(300)]);

    await toTheEnd(page);
    await expect(next(page)).toHaveAccessibleName(/^Next: Part 2/);
    await next(page).click();
    await addressIs(page, 1);
    await expect(foot(page)).toHaveText('Part 2 · your place in Part 1 is kept');
    await expect(title(page)).toBeInViewport();

    await press(page, 'ArrowRight');
    await addressIs(page, 2);
    await expect(foot(page)).toHaveText('Part 3 · your place in Part 2 is kept');
    // The last Part has no next Part: the key moves nothing, and the end names none.
    await press(page, 'ArrowRight');
    await page.waitForTimeout(300);
    await addressIs(page, 2);
    await toTheEnd(page);
    await expect(reader(page).getByRole('button', { name: /^Next: Part/ })).toHaveCount(0);

    await press(page, 'ArrowLeft');
    await addressIs(page, 1);
    expect(opened(served)).toEqual([id(300), id(301), id(302), id(301)]);
  });

  test('a reload of a Part says which one it is, and no longer that a place is kept', async ({ page }) => {
    await openByAddress(page, 3);
    await press(page, 'ArrowRight');
    await addressIs(page, 1);
    await expect(foot(page)).toHaveText('Part 2 · your place in Part 1 is kept');
    await page.reload();
    await expect(foot(page)).toContainText('Part 2 of 3');
  });

  test('a Scroll that is not in a series has no Part to move to', async ({ page }) => {
    const served = await openByAddress(page, 1);
    await expect(foot(page)).not.toContainText('Part');
    await press(page, 'ArrowRight');
    await page.waitForTimeout(300);
    expect(opened(served)).toEqual([id(300)]);
    await toTheEnd(page);
    await expect(reader(page).getByRole('button', { name: /^Next: Part/ })).toHaveCount(0);
  });
});

/** More, then Share this Scroll: one sheet, and the way to a conversation is reachable (#548). */
async function shareFromMore(page: Page) {
  await act(page, 'More');
  await page.getByRole('button', { name: 'Share this Scroll', exact: true }).click();
  // The More sheet has stepped aside: only the Share sheet is open, so a tap lands on it.
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send to a conversation' })).toBeVisible();
}

test('closing More on a Part you moved on to stays on that Part', async ({ page }) => {
  await openFromExplore(page, { viewport: phone, series: true });
  await press(page, 'ArrowRight');
  await expect(foot(page)).toHaveText('Part 2 · your place in Part 1 is kept');
  const part2 = await title(page).innerText();
  await act(page, 'More');
  await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  // Closing the sheet takes its history entry off; that must not read as the person's Back.
  await page.waitForTimeout(500);
  await expect(title(page)).toHaveText(part2);
});

test('browser Back after More then Share closes the Share sheet with one Back and stays on the Scroll', async ({
  page,
}) => {
  await openFromExplore(page, { viewport: phone });
  await shareFromMore(page);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Send to a conversation' })).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(reader(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp('/explore'));
  // The Scroll was opened from its cover, so the encounter keeps its own entry under the sheet's: one Back closed
  // the sheet and nothing more, and the next Back is the cover.
  await page.goBack();
  await expect(page.getByTestId('story-cover')).toBeVisible();
  await expect(page.getByTestId('scroll-reader')).toHaveCount(0);
});

for (const [name, viewport] of [
  ['phone', phone],
  ['desktop', desktop],
] as const) {
  test.describe(`Share this Scroll from More (${name})`, () => {
    test('a Scroll opened from Explore reaches the conversation picker', async ({ page }) => {
      await openFromExplore(page, { viewport });
      await shareFromMore(page);
      await page.getByRole('button', { name: 'Send to a conversation' }).click();
      await expect(page.getByRole('heading', { name: 'Send to a conversation' })).toBeVisible();
    });

    test('a Scroll opened by its address reaches the conversation picker', async ({ page }) => {
      await openByAddress(page, 2, { viewport });
      await shareFromMore(page);
      await page.getByRole('button', { name: 'Send to a conversation' }).click();
      await expect(page.getByRole('heading', { name: 'Send to a conversation' })).toBeVisible();
    });
  });
}

for (const width of [320, 390])
  test(`at ${String(width)} px nothing of the reader is past the right edge (#648)`, async ({ page }) => {
    await encounterFixture(page, 'scroll', { viewport: { width, height: 844 }, series: true });
    await page.goto('/explore');
    await readCover(page);
    await toTheEnd(page);
    await expect(actions(page)).toBeInViewport();
    const past = await page.evaluate((limit) => {
      const found: string[] = [];
      for (const node of document.querySelectorAll<HTMLElement>('body *')) {
        // A drawing runs on past the edge of its frame, which cuts it off.
        if (node.closest('canvas, svg, [data-testid="story-picture"]') !== null) continue;
        const box = node.getBoundingClientRect();
        if (box.width > 0 && box.right > limit + 0.5)
          found.push(`${node.getAttribute('aria-label') ?? node.tagName} right=${box.right.toFixed(1)}`);
      }
      return found;
    }, width);
    expect(past).toEqual([]);
  });

test('F switches to the Reel while the reader has the focus', async ({ page }) => {
  const { commands } = await openFromExplore(page, { viewport: phone, series: true });
  await reader(page).focus();
  await page.keyboard.press('f');
  await expect
    .poll(() => commands.filter((call) => call.path === '/v1/experience/navigate').map((call) => call.body['intent']))
    .toMatchObject([{ mode: 'variant', to: 'reel' }]);
});

test.describe('reading time on a Part that another screen covers', () => {
  /** The latest moment (ms into the exposure) any reported active reading of this exposure reaches. */
  const dwellEnd = (
    observed: { kind: string; exposureId: string; payload: Record<string, unknown> }[],
    exposureId: string,
  ): number =>
    Math.max(
      0,
      ...observed
        .filter((event) => event.kind === 'scroll.active_dwell' && event.exposureId === exposureId)
        .flatMap((event) => (event.payload.activeIntervalsMs as [number, number][]).map(([, to]) => to)),
    );

  test('stops when the next Part is opened over it, and picks up again on Back', async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    const { observed } = await openByAddress(page, 2);
    // A Part opens on its title, and no paragraph is read there yet.
    const toTheFirstParagraph = async () => {
      await press(page, 'ArrowDown');
      await expect(paragraph(page, sample.paragraphs[0]!.id)).toBeInViewport({ ratio: 1 });
      await atRest(page);
    };
    await toTheFirstParagraph();
    await page.clock.fastForward(6_000);
    await press(page, 'ArrowRight');
    await addressIs(page, 1);
    await expect(foot(page)).toContainText('Part 2');
    await toTheFirstParagraph();
    // Part 2 is read for 20 s; the recorder reports every 15 s.
    for (let step = 0; step < 4; step += 1) {
      await page.clock.fastForward(5_000);
      await page.waitForTimeout(100);
    }
    await page.clock.fastForward(1_000);
    await page.waitForTimeout(300);
    const firstPartEnd = dwellEnd(observed, id(400));
    expect(dwellEnd(observed, id(401)), 'Part 2 is being read').toBeGreaterThan(15_000);
    expect(firstPartEnd, 'Part 1 was read').toBeGreaterThan(5_000);
    // Part 1 was left a little after 6 s: nothing it reports reaches past that moment.
    expect(firstPartEnd, 'Part 1 was reported as read after it was left').toBeLessThan(8_000);

    // Back: Part 1 is read again, and Part 2, now covered, stops.
    await page.goBack();
    await addressIs(page, 0);
    await expect(foot(page)).toContainText('Part 1');
    await page.clock.fastForward(16_000);
    await page.waitForTimeout(300);
    const secondPartEnd = dwellEnd(observed, id(401));
    await page.clock.fastForward(16_000);
    await page.waitForTimeout(300);
    expect(dwellEnd(observed, id(400)), 'Part 1 is read again after Back').toBeGreaterThan(firstPartEnd + 10_000);
    expect(dwellEnd(observed, id(401)), 'Part 2 went on counting under Part 1').toBe(secondPartEnd);
  });
});
