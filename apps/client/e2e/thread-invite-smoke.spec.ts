import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from './axe';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { closesItsPages } from './closes-its-pages';
import { openParty, partyWorld, type PartyWorld, type Who } from './thread-party-fixture';
import { openThreadCard, threadPanel } from './thread-screen-page';

/**
 * Inviting a friend into a thread that has already started (D-510), in the production export: each person in a browser of
 * their own, over labelled HTTP fixtures that keep the real server's rules (no backend). Pictures are written only when
 * `KS_INVITE_SHOTS` names a folder.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const LINE = 'They can read everything already said here.';

interface Look {
  readonly viewport?: { width: number; height: number };
  readonly appearance?: 'light' | 'dark';
  readonly textSize?: 'largest';
}

async function person(browser: Browser, world: PartyWorld, who: Who, look: Look = {}) {
  const { viewport = phone, appearance = 'dark', textSize } = look;
  const context = await browser.newContext({ viewport, hasTouch: false });
  const page = await context.newPage();
  await page.addInitScript(
    (chosen) => window.localStorage.setItem('ks.device.preferences', chosen),
    JSON.stringify({ appearance, ...(textSize === undefined ? {} : { textSize }) }),
  );
  await openParty(page, world, who, viewport);
  return page;
}

async function shot(page: Page, name: string) {
  const folder = process.env['KS_INVITE_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

const violations = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
  ).violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html.slice(0, 160)).join(' | ')}`);

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Invite to CI series' });
/** Their app reads the thread now, as it does when a person comes back to it, and not at its next turn in some 15 s. */
const readsAgain = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
const inviteSent = (world: PartyWorld) => world.calls.filter(({ path }) => path === '/v1/social/threads/invite');

closesItsPages();

for (const appearance of ['dark', 'light'] as const)
  test(`a friend who is invited later sees who asks and nothing that was said, joins, and reads everything, in ${appearance}`, async ({
    browser,
  }) => {
    const world = partyWorld();
    const ravi = await person(browser, world, 'ravi', { appearance });
    const asha = await person(browser, world, 'asha', { appearance });
    await openThreadCard(ravi);
    await shot(ravi, `card-390-${appearance}`);
    await ravi.getByRole('button', { name: 'Invite a friend to this thread' }).click();

    // What it says first, and who can be picked.
    await expect(sheet(ravi).getByTestId('reads-everything')).toContainText(LINE);
    await expect(sheet(ravi).getByRole('radio')).toHaveCount(1);
    await expect(sheet(ravi).getByText('In the thread')).toHaveCount(2);
    await expect(sheet(ravi).getByTestId('invite-to-thread')).toBeDisabled();
    await sheet(ravi).getByRole('radio', { name: 'Kenji fixture, @ci.kenji' }).click();
    await shot(ravi, `sheet-390-${appearance}`);
    expect(await violations(ravi)).toEqual([]);
    await sheet(ravi).getByRole('button', { name: 'Invite Kenji fixture' }).click();
    await expect(sheet(ravi)).toHaveCount(0);
    expect(inviteSent(world)).toHaveLength(1);

    // The line is under the messages for the one who invited and, without a new message, for everybody else.
    await expect(ravi.getByTestId('invite-line')).toHaveText(`You invited Kenji fixture. ${LINE}`);
    await readsAgain(asha);
    await expect(asha.getByTestId('invite-line')).toHaveText(`Ravi fixture invited Kenji fixture. ${LINE}`);
    await shot(asha, `line-390-${appearance}`);
    await openThreadCard(asha);
    const waiting = asha.getByText('Ravi fixture invited them · waiting for an answer');
    await waiting.scrollIntoViewIfNeeded();
    await expect(waiting).toBeVisible();
    await shot(asha, `people-390-${appearance}`);

    // Kenji: an invitation in Talk, with nothing that was said and nobody's name but Ravi's.
    const kenji = await person(browser, world, 'kenji', { appearance });
    await expect(kenji.getByText('Ravi fixture invited you to explore this')).toBeVisible();
    await kenji.goto('/conversations');
    const card = kenji.getByTestId('thread-invitation');
    await expect(card).toContainText('You can read everything already said in this thread.');
    for (const hidden of ['Part 1 was better than I thought.', 'Asha fixture', 'Meera fixture'])
      await expect(kenji.getByText(hidden)).toHaveCount(0);
    await shot(kenji, `invitation-390-${appearance}`);
    expect(await violations(kenji)).toEqual([]);
    await card.getByTestId('join-thread').click();
    await expect(kenji.getByText('Part 1 was better than I thought.')).toBeVisible();
    await expect(kenji.getByTestId('invite-line')).toHaveText(
      'Ravi fixture invited you. You can read everything already said here.',
    );
  });

test('somebody who says no goes from the thread again, with the line', async ({ browser }) => {
  const world = partyWorld();
  const ravi = await person(browser, world, 'ravi', { viewport: desktop });
  await threadPanel(ravi).getByRole('button', { name: 'Invite a friend to this thread' }).click();
  await sheet(ravi).getByRole('radio', { name: /Kenji/ }).click();
  await shot(ravi, 'sheet-1440-dark');
  await sheet(ravi).getByTestId('invite-to-thread').click();
  await expect(threadPanel(ravi).getByText('You invited them · waiting for an answer')).toBeVisible();
  await shot(ravi, 'invited-1440-dark');

  const kenji = await person(browser, world, 'kenji');
  await kenji.goto('/conversations');
  await kenji.getByTestId('thread-not-now').click();
  await expect(kenji.getByTestId('thread-invitation')).toHaveCount(0);
  await expect(ravi.getByTestId('invite-line')).toHaveCount(0, { timeout: 20_000 });
  await expect(threadPanel(ravi).getByText('Kenji fixture')).toHaveCount(0);
});

test('a friend who can’t be invited is said to be so, without a reason', async ({ browser }) => {
  const world = partyWorld({ cantInvite: true });
  const ravi = await person(browser, world, 'ravi', { viewport: desktop, appearance: 'light' });
  await threadPanel(ravi).getByRole('button', { name: 'Invite a friend to this thread' }).click();
  await sheet(ravi).getByRole('radio', { name: /Kenji/ }).click();
  await sheet(ravi).getByTestId('invite-to-thread').click();
  await expect(sheet(ravi).getByText('Kenji fixture can’t be invited to this thread.')).toBeVisible();
  await expect(sheet(ravi).getByRole('radio', { name: /Kenji/ })).not.toBeChecked();
  await shot(ravi, 'refused-1440-light');
  expect(await violations(ravi)).toEqual([]);
  await expect(ravi.getByTestId('invite-line')).toHaveCount(0);
});

test('by day, on a narrow phone with the largest letters, the sheet keeps its button in view', async ({ browser }) => {
  const world = partyWorld();
  const ravi = await person(browser, world, 'ravi', {
    viewport: { width: 320, height: 640 },
    appearance: 'light',
    textSize: 'largest',
  });
  await openThreadCard(ravi);
  await ravi.getByRole('button', { name: 'Invite a friend to this thread' }).click();
  await sheet(ravi).getByRole('radio', { name: /Kenji/ }).click();
  const button = sheet(ravi).getByTestId('invite-to-thread');
  await expect(button).toBeInViewport({ ratio: 1 });
  await shot(ravi, 'sheet-320-light');
  const wide = await ravi.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
});
