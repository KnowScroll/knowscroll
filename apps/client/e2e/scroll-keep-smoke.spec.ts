import { expect, test, type Page } from '@playwright/test';
import { answerActions } from './actions-fixture';
import { encounterFixture, id } from './encounter-fixture';
import {
  act,
  actions,
  atRest,
  openFromExplore,
  paragraph,
  press,
  reader,
  sample,
  showActions,
  title,
  topOf,
  toTheEnd,
} from './story-page';

/**
 * Save and Share on a Scroll's own address (`/scroll/<id>`, D-429), in the production export over labelled HTTP
 * fixtures (no backend): a pressed Save takes the Scroll out of Saved through the same five-second removal with Undo as
 * everywhere else, what Save could not settle is said on the page and not only inside the ••• sheet, and Share is never
 * a dead button. In Explore, Like and Save tell the feed.
 */
const phone = { width: 390, height: 844 };

/** Opens the Scroll's own address; `kept` is whether the Keep reads say it is saved. */
async function openByAddress(page: Page, kept: boolean) {
  const served = await encounterFixture(page, 'scroll', {
    viewport: phone,
    direct: { parts: 1 },
    kept,
  });
  await page.goto(`/scroll/${id(300)}`);
  await expect(page.getByTestId('scroll-reader')).toBeVisible();
  await showActions(page);
  return served;
}

const removals = (served: Awaited<ReturnType<typeof openByAddress>>) =>
  served.commands.filter((call) => call.path === '/v1/experience/keep/remove');

test('a pressed Save takes the Scroll out of Saved after five seconds with Undo, and the notice is on the page, not in •••', async ({
  page,
}) => {
  const served = await openByAddress(page, true);
  const saved = actions(page).getByRole('button', { name: 'Save', pressed: true });
  await expect(saved).toBeVisible();
  // Frozen test time before the grace starts, so assertion latency cannot use any of the five seconds.
  await page.clock.install({ time: new Date('2026-10-22T06:00:00.000Z') });
  await page.clock.pauseAt(new Date('2026-10-22T06:00:01.000Z'));
  await saved.click();
  await expect(page.getByText('Removing from Keep.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  expect(removals(served)).toHaveLength(0);
  // Undo cancels it: nothing is sent and the Scroll stays saved.
  await page.getByRole('button', { name: 'Undo removal' }).click();
  await page.clock.fastForward(5000);
  expect(removals(served)).toHaveLength(0);
  await expect(actions(page).getByRole('button', { name: 'Save', pressed: true })).toBeVisible();
  // Pressed again and left alone, it goes at five seconds, naming the entry that was read.
  await actions(page).getByRole('button', { name: 'Save', pressed: true }).click();
  await expect(page.getByRole('button', { name: 'Undo removal' })).toBeVisible();
  await page.clock.fastForward(4999);
  expect(removals(served)).toHaveLength(0);
  await page.clock.fastForward(1);
  await expect.poll(() => removals(served).length).toBe(1);
  expect(removals(served)[0]?.body).toMatchObject({
    version: 'keep-remove.v1',
    entry: { assetId: id(300), savedEntryId: id(992) },
  });
  await page.clock.resume();
  await expect(actions(page).getByRole('button', { name: 'Save', pressed: false })).toBeVisible();
});

test('a Save that was not confirmed is said on the page with Retry Save, with the ••• sheet closed', async ({
  page,
}) => {
  await openByAddress(page, false);
  let sent = 0;
  await page.route('**/v1/actions', async (route) => {
    sent += 1;
    await route.fulfill({ status: 500, json: {} });
  });
  await actions(page).getByRole('button', { name: 'Save', pressed: false }).click();
  const notice = page.getByText("Save wasn't confirmed.");
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry Save' })).toBeVisible();
  // Retry checks the same save again.
  const before = sent;
  await page.getByRole('button', { name: 'Retry Save' }).click();
  await expect.poll(() => sent).toBeGreaterThan(before);
});

test('Share is never a dead button: on the cover it shares the whole Scroll, at a paragraph that paragraph', async ({
  page,
}) => {
  await openByAddress(page, false);
  // On the cover there is no paragraph to share.
  await actions(page).getByRole('button', { name: 'Share' }).click();
  const whole = page.getByRole('dialog', { name: 'Share', exact: true });
  await expect(whole.getByRole('button', { name: 'Send to a conversation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(whole).toHaveCount(0);
  await press(page, 'ArrowDown');
  await expect(paragraph(page, sample.paragraphs[0]!.id)).toBeInViewport({ ratio: 1 });
  await act(page, 'Share');
  const moment = page.getByRole('dialog', { name: 'Share a moment' });
  await expect(moment.getByTestId('moment-quote')).toContainText(sample.paragraphs[0]!.text);
  await page.keyboard.press('Escape');
  await expect(moment).toHaveCount(0);
  // At the end it is the last paragraph.
  await toTheEnd(page);
  await actions(page).getByRole('button', { name: 'Share' }).click();
  await expect(moment.getByTestId('moment-quote')).toContainText(sample.paragraphs.at(-1)!.text.slice(0, 40));
});

test('a sheet that closes over the cover of an open Scroll leaves the reader on the cover, with the text version they chose', async ({
  page,
}) => {
  await openFromExplore(page, { viewport: phone });
  await act(page, 'More');
  await page.getByRole('dialog', { name: 'More' }).getByText('Text version').click();
  const inWords = reader(page).getByTestId('story-picture-words');
  await expect(inWords).toHaveCount(sample.paragraphs.length);
  await press(page, 'Home');
  await expect(title(page)).toBeInViewport({ ratio: 1 });
  await act(page, 'Share');
  const sheet = page.getByRole('dialog', { name: 'Share', exact: true });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await atRest(page);
  await expect(title(page)).toBeInViewport({ ratio: 1 });
  expect(await topOf(page)).toBe(0);
  // What they chose in it is still so.
  await expect(inWords).toHaveCount(sample.paragraphs.length);
});

test('Like and Save keep their words and tell the feed once each way, and are no rows of More', async ({ page }) => {
  const state = { saved: false, liked: false, hidden: false };
  await openFromExplore(page, { viewport: phone, actions: state });
  const sent = await answerActions(page, state);
  await act(page, 'Like');
  const liked = actions(page).getByRole('button', { name: 'Like', pressed: true });
  await expect(liked).toBeVisible();
  await expect(liked).not.toHaveAttribute('aria-busy', 'true');
  await expect(actions(page).getByText('Like', { exact: true })).toBeVisible();
  // The same control takes the like back.
  await liked.click();
  const like = actions(page).getByRole('button', { name: 'Like', pressed: false });
  await expect(like).toBeVisible();
  await expect(like).not.toHaveAttribute('aria-busy', 'true');
  await actions(page).getByRole('button', { name: 'Save', pressed: false }).click();
  await expect(actions(page).getByRole('button', { name: 'Save', pressed: true })).toBeVisible();
  await expect(actions(page).getByText('Save', { exact: true })).toBeVisible();
  expect(sent.map((command) => command.kind)).toEqual(['like', 'unlike', 'save']);
  await actions(page).getByRole('button', { name: 'More' }).click();
  await expect(page.getByTestId('more-list').getByRole('button', { name: /Like|Save/ })).toHaveCount(0);
});
