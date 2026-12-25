import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ROOM_NOT_COVERED_LINE } from '@knowscroll/contracts';
import { id } from './encounter-fixture';
import { channelList, generalId, room, roomFixture, type RoomCall } from './rooms-fixture';

/**
 * The room as a place (v3 R-1, Rooms v6) in the production export over labelled HTTP fixtures: # general under the room's header, the
 * faces of who has the room open, the honest quiet pill, the AI notice once, the room menu with the member's own AI
 * settings, and the desktop's three panes. Axe covers names, roles and contrast. With `KS_ROOM_SHOTS` set to a folder, each step also
 * saves a screenshot there (for the PR; never inside the repository).
 */
const shotsFolder = process.env['KS_ROOM_SHOTS'];
async function shoot(page: Page, name: string) {
  if (shotsFolder === undefined) return;
  mkdirSync(shotsFolder, { recursive: true });
  await page.screenshot({ path: join(shotsFolder, `${name}.png`) });
}

async function seriousViolations(page: Page, within?: string) {
  const builder = new AxeBuilder({ page });
  if (within !== undefined) builder.include(within);
  const results = await builder
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes.slice(0, 4).map((node) => `${node.target.join(' ')}  ${node.html.slice(0, 100)}`),
    }));
}

const callsTo = (calls: readonly RoomCall[], path: string) => calls.filter((call) => call.path === path);

/** The room menu: from the list's band (the list is a sheet on a phone and the left pane on a desktop). */
async function openRoomMenu(page: Page) {
  const list = await channelList(page);
  await list.getByRole('button', { name: 'Room menu' }).click();
  await expect(page.getByTestId('room-menu')).toBeVisible();
}
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

test('a phone composer suggests actual AI residents and inserts a mention without sending', async ({ page }) => {
  const { calls, address } = await roomFixture(page, phone, { others: 0, lastMessageMinutesAgo: 30, noticeSeen: true });
  await page.goto(address);
  const input = page.getByRole('textbox', { name: 'Message # general' });
  await input.fill('@');
  await expect(page.getByRole('menu', { name: 'People and residents to mention' })).toBeVisible();
  await shoot(page, 'mention-phone-options');
  expect(await seriousViolations(page)).toEqual([]);
  await input.fill('@No');
  await expect(page.getByRole('menuitem', { name: /^Mention Halley/u })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Mention Nova, AI · Explainer', exact: true }).click();
  await expect(input).toHaveValue('@Nova ');
  await expect(page.getByText('To Nova · AI · Explainer', { exact: true })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  expect(callsTo(calls, '/v1/rooms/discussions/send')).toHaveLength(0);
  await input.fill('@Nova how are you');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/discussions/send').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/discussions/send')[0]?.body).toMatchObject({
    body: { kind: 'text', text: '@Nova how are you' },
  });
  await page.reload();
  await expect(page.getByText('@Nova how are you', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  await shoot(page, 'mention-phone-sent');
});

test('desktop mention selection consumes Enter and Escape dismisses suggestions, preserving the draft', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, desktop, {
    others: 0,
    lastMessageMinutesAgo: 30,
    noticeSeen: true,
  });
  await page.goto(address);
  const input = page.getByRole('textbox', { name: 'Message # general' });
  // The menu draws the room's people before its residents (Asha, Kenji, then Nova and Halley): three steps down is Halley.
  await input.fill('@');
  for (let step = 0; step < 3; step += 1) await input.press('ArrowDown');
  await input.press('Enter');
  await expect(input).toHaveValue('@Halley ');
  expect(callsTo(calls, '/v1/rooms/discussions/send')).toHaveLength(0);
  await input.fill('A question for @No');
  await input.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(input).toHaveValue('A question for @No');
  await input.fill('@H');
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('@H\n');
  expect(callsTo(calls, '/v1/rooms/discussions/send')).toHaveLength(0);
  await input.fill('@');
  await shoot(page, 'mention-desktop-options');
});

test('AI Off is visible while explicit mentions still work, without sending on selection', async ({ page }) => {
  const { calls, address } = await roomFixture(page, desktop, {
    others: 0,
    lastMessageMinutesAgo: 30,
    noticeSeen: true,
  });
  await page.goto(address);
  await openRoomMenu(page);
  await page.getByTestId('menu-ai').click();
  await page.getByRole('radio', { name: 'Off', exact: true }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/preferences').length).toBe(1);
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Message # general' }).fill('@');
  const option = page.getByRole('menuitem', { name: /Mention Nova.*AI is Off/u });
  await expect(option).toBeEnabled();
  expect(await seriousViolations(page)).toEqual([]);
  await option.click();
  await expect(page.getByRole('textbox', { name: 'Message # general' })).toHaveValue('@Nova ');
  await openRoomMenu(page);
  await page.getByTestId('menu-ai').click();
  await page.getByRole('switch', { name: 'Keep my messages out of what AI reads' }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/preferences').length).toBe(2);
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Message # general' }).fill('@');
  await expect(page.getByRole('menuitem', { name: /Mention Nova.*kept out/u })).toBeDisabled();
  expect(callsTo(calls, '/v1/rooms/discussions/send')).toHaveLength(0);
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a member replies to a message, reacts, and mentions a person who is here, and the mention shows as a chip', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, desktop, {
    others: 1,
    lastMessageMinutesAgo: 30,
    noticeSeen: true,
  });
  await page.goto(address);
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();

  // Reply: from the menu, with the bar above the box naming whom it answers.
  await openOptions(page, 3);
  await expect(page.getByRole('button', { name: 'Spark', exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Reply', exact: true }).click();
  await expect(page.getByTestId('reply-chip')).toContainText('Replying to Asha');
  const input = page.getByRole('textbox', { name: 'Message # general' });

  // Mention: Asha has the room open, so she is under "Here now"; the draft holds her handle.
  await input.fill('@ci.');
  await expect(
    page
      .getByRole('menu', { name: 'People and residents to mention' })
      .getByRole('group', { name: 'Here now', exact: true }),
  ).toBeVisible();
  await page.getByRole('menuitem', { name: 'Mention Asha, in the room now', exact: true }).click();
  await expect(input).toHaveValue('@ci.asha ');
  expect(await seriousViolations(page)).toEqual([]);
  await input.fill('@ci.asha it is both, I think');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/discussions/send').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/discussions/send')[0]?.body).toMatchObject({
    replyTo: messageIds(3),
    body: { kind: 'text', text: '@ci.asha it is both, I think' },
  });
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  await expect(page.getByLabel('mentions Asha', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Reply to Asha: Huh\. Then what is it\?/u })).toBeVisible();

  // React: from the menu, then a tap on your own chip takes it back.
  await openOptions(page, 3);
  await page.getByRole('button', { name: 'Spark', exact: true }).click();
  const chip = page.getByRole('button', { name: 'Spark, 1 person, including you' });
  await expect(chip).toBeVisible();
  expect(callsTo(calls, '/v1/rooms/discussions/react')[0]?.body).toMatchObject({
    messageId: messageIds(3),
    kind: 'spark',
    present: true,
  });
  await shoot(page, 'reply-reaction-mention-desktop');
  await chip.click();
  await expect(chip).toHaveCount(0);
  expect(callsTo(calls, '/v1/rooms/discussions/react')[1]?.body).toMatchObject({ kind: 'spark', present: false });
});

test('on a phone a member lands in General under the room’s band, sees the notice once, and says the room is open', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 180,
    noticeSeen: false,
  });
  await page.goto(address);
  await expect(page.getByTestId('channel-header')).toBeVisible();
  // The title names the room over the channel you are in, and opens the list.
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toContainText('general');
  // Two people here: named faces and no number. Nothing says "online".
  await expect(page.getByRole('button', { name: 'Who is here: Asha. Residents: Nova, Halley' })).toBeVisible();
  await expect(page.getByTestId('channel-subline')).toHaveText('Space room');
  await expect(page.getByText(/online/i)).toHaveCount(0);
  await expect(page.getByTestId('quiet-pill')).toHaveText(/Quiet right now · last person wrote 3 h ago/i);
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();
  await expect(page.getByTestId('ai-notice')).toBeVisible();
  await expect.poll(() => callsTo(calls, '/v1/rooms/presence').length).toBeGreaterThan(0);
  expect(callsTo(calls, '/v1/rooms/presence')[0]?.body).toMatchObject({ state: 'here' });
  await shoot(page, 'phone-1-first-visit');
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByTestId('ai-notice-ack').click();
  await expect(page.getByTestId('ai-notice')).toHaveCount(0);
  expect(callsTo(calls, '/v1/rooms/preferences')[0]?.body).toMatchObject({ noticeSeen: true });
  await shoot(page, 'phone-2-general');
  // There is no Ask bar: residents are asked by @mention or from a message's menu, and the messages keep at least 60 % of the screen.
  await page.getByTestId('room-messages').waitFor();
  await expect(page.getByTestId('inhabitants-toggle')).toHaveCount(0);
  await expect(page.getByTestId('ask-explainer')).toHaveCount(0);
  const messages = await page.getByTestId('room-messages').boundingBox();
  expect(messages?.height ?? 0).toBeGreaterThanOrEqual(phone.height * 0.6);
});

test('every room has a face: its emblem and band in its own colours on a phone and a desktop, and a resident’s label has its colour', async ({
  page,
}) => {
  const { address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    resident: 'lively',
  });
  await page.goto(address);
  await expect(page.getByTestId('room-emblem')).toBeVisible();
  // The band is the kit's ground (midnight), and the room's name on it is the kit's ink (cream).
  await expect(page.getByTestId('channel-header')).toHaveCSS('background-color', 'rgb(4, 10, 23)');
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toBeVisible();
  await expect(page.getByTestId('room-motif')).toBeAttached();
  // The head of a resident's message is its name and its AI label, in the resident's own colour.
  const head = page.getByTestId('resident-header');
  await expect(head.getByTestId('ai-tag')).toHaveCSS('background-color', 'rgb(255, 228, 77)');
  await expect(head.getByText('Nova', { exact: true })).toBeVisible();
  await expect(head.getByText('AI · Explainer')).toBeVisible();
  await shoot(page, 'phone-face-space');
  expect(await seriousViolations(page)).toEqual([]);

  await page.setViewportSize(desktop);
  await page.reload();
  await expect(page.getByTestId('room-rail')).toBeVisible();
  await expect(page.getByTestId('channel-list-band')).toHaveCSS('background-color', 'rgb(4, 10, 23)');
  await expect(page.getByTestId('channel-list-emblem')).toBeVisible();
  await shoot(page, 'desktop-face-space');
  expect(await seriousViolations(page)).toEqual([]);
});

test('a room with a light face keeps its words readable on its band, on a phone and a desktop', async ({ page }) => {
  const { address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 180,
    noticeSeen: true,
    resident: 'lively',
    face: 'history',
  });
  await page.goto(address);
  await expect(page.getByTestId('channel-header')).toHaveCSS('background-color', 'rgb(244, 237, 216)');
  await expect(page.getByRole('button', { name: 'Channels and threads in this room' })).toBeVisible();
  await expect(page.getByTestId('people-open')).toBeVisible();
  await expect(page.getByTestId('quiet-pill')).toBeVisible();
  await shoot(page, 'phone-face-history');
  // Axe judges the contrast of the name, the caption and the pill on the paper ground, in the kit's ink.
  expect(await seriousViolations(page)).toEqual([]);
  await page.setViewportSize(desktop);
  await page.reload();
  await expect(page.getByTestId('room-rail')).toBeVisible();
  await shoot(page, 'desktop-face-history');
  expect(await seriousViolations(page)).toEqual([]);
});

test('a server that sends no face keeps the dark band and draws no emblem or mark', async ({ page }) => {
  const { address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    resident: 'lively',
    face: 'none',
  });
  await page.goto(address);
  await expect(page.getByTestId('channel-header')).toBeVisible();
  await expect(page.getByTestId('channel-header')).toHaveCSS('background-color', 'rgb(4, 10, 23)');
  await expect(page.getByTestId('room-emblem')).toHaveCount(0);
  await expect(page.getByTestId('room-motif')).toHaveCount(0);
  await expect(page.getByTestId('resident-mark')).toHaveCount(0);
});

test('the band moves under no preference, and is a still frame when reduced motion is asked for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const { address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    face: 'history',
  });
  await page.goto(address);
  const motif = page.getByTestId('room-motif');
  await expect(motif).toBeAttached();
  const transform = () => motif.evaluate((node) => getComputedStyle(node).transform);
  const first = await transform();
  await expect.poll(transform, { timeout: 8_000 }).not.toBe(first);

  // Asking for reduced motion stops it: the frame is the same however long it is watched, and nothing is transformed.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(transform, { timeout: 8_000 }).toBe('none');
  await page.waitForTimeout(1_200);
  expect(await transform()).toBe('none');
});

test('a room draws its kit and asks for no picture', async ({ page }) => {
  const asked: string[] = [];
  await page.route('**/media/room/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 404 });
  });
  const { address } = await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true });
  await page.goto(address);
  await expect(page.getByTestId('room-motif')).toBeAttached();
  expect(asked).toEqual([]);
});

test('it says a number only from three people here', async ({ page }) => {
  const { address } = await roomFixture(page, phone, { others: 3, lastMessageMinutesAgo: 1, noticeSeen: true });
  await page.goto(address);
  await expect(page.getByTestId('channel-subline')).toHaveText('Space room · 4 here');
  // Talking now: no quiet pill and no notice.
  await expect(page.getByTestId('quiet-pill')).toHaveCount(0);
  await expect(page.getByTestId('ai-notice')).toHaveCount(0);
  await shoot(page, 'phone-3-four-here');
});

test('the room menu holds About and guidelines, AI here, Pins and Room sky, and saves the AI settings', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true });
  await page.goto(address);
  await openRoomMenu(page);
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  for (const label of ['About and guidelines', 'AI here', 'Pins', 'Room sky'])
    await expect(menu.getByText(label, { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('menu-pins')).toContainText('1');
  // What is not built yet, or has moved, is not there.
  for (const gone of ['menu-members', 'menu-topics', 'menu-feed', 'menu-share', 'menu-notifications'])
    await expect(page.getByTestId(gone)).toHaveCount(0);
  await page.waitForTimeout(400);
  await shoot(page, 'phone-4-room-menu');
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);

  await page.getByTestId('menu-ai').click();
  await page.getByRole('radio', { name: 'Quieter' }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/preferences').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/preferences')[0]?.body).toMatchObject({ aiLevel: 'quieter' });
  await expect(page.getByRole('radio', { name: 'Quieter' })).toBeChecked();
  await page.getByRole('switch', { name: 'Keep my messages out of what AI reads' }).click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/preferences').length).toBe(2);
  expect(callsTo(calls, '/v1/rooms/preferences')[1]?.body).toMatchObject({ keepOut: true });
  await expect(page.getByRole('switch', { name: 'Keep my messages out of what AI reads' })).toBeChecked();
  await shoot(page, 'phone-5-ai-here');
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);

  await page.getByRole('button', { name: 'Back to the room menu' }).click();
  await page.getByTestId('menu-pins').click();
  await expect(page.getByText('Dark matter or modified gravity?')).toBeVisible();
});

test('on a desktop the list has # general first and marked, the people are on the right, and your rooms are above the list', async ({
  page,
}) => {
  // Ravi, Asha and Kenji are here; Mira is a member who was in the room before and is not here now.
  const { address } = await roomFixture(page, desktop, {
    others: 2,
    absent: 1,
    lastMessageMinutesAgo: 1,
    noticeSeen: true,
  });
  await page.goto(address);
  await expect(page.getByTestId('room-workspace')).toBeVisible();
  await expect(page.getByTestId(`channel-row-${generalId}`)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();
  await expect(page.getByTestId('your-rooms')).toContainText('Space room');
  // The member's own AI settings are in the room menu, not in the pane.
  await expect(page.getByTestId('rail-ai-here')).toHaveCount(0);
  const people = page.getByTestId('people-panel');
  await expect(people).toContainText('Here now · 3');
  await expect(people).toContainText('Ravi (you)');
  await expect(people).toContainText('Not here now · 1');
  await expect(people).toContainText('Mira');
  await expect(people).toContainText('here last night');
  await expect(page.getByText(/online/i)).toHaveCount(0);
  await shoot(page, 'desktop-1-room');
  expect(await seriousViolations(page)).toEqual([]);
});

test('a resident that answered on its own is named, labelled as AI and says why, on a phone and on a desktop', async ({
  page,
}) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 8, noticeSeen: true, resident: 'lively' });
  await page.goto(`/rooms/${room.roomId}`);
  const header = page.getByTestId('resident-header');
  await expect(header).toContainText('Nova');
  await expect(header).toContainText('AI · Explainer');
  await expect(header).toContainText('Explanation');
  await expect(page.getByTestId('resident-why')).toHaveText('Answering a question nobody had answered yet');
  await expect(page.getByText(/Lensing maps show the missing mass/)).toBeVisible();
  await shoot(page, 'phone-6-resident-answer');
  expect(await seriousViolations(page)).toEqual([]);

  await roomFixture(page, desktop, { others: 2, lastMessageMinutesAgo: 8, noticeSeen: true, resident: 'lively' });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('resident-header')).toContainText('Nova');
  await shoot(page, 'desktop-2-resident-answer');
  expect(await seriousViolations(page)).toEqual([]);
});

test('a scene of three lines shows each resident by name and colour, asks the reader in, and then the residents wait', async ({
  page,
}) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 20, noticeSeen: true, scene: true });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('resident-header')).toHaveCount(3);
  await expect(page.getByText('Quiet for 6 minutes')).toBeVisible();
  const names = page.getByTestId('resident-name');
  await expect(names).toHaveText(['Nova', 'Halley', 'Halley']);
  // Each bubble has its resident's colour round it (sun for Nova, lilac for Halley), and each name keeps "resident, AI".
  for (const [words, colour] of [
    ['Found this in the library', 'rgb(255, 228, 77)'],
    ['A halo, yes.', 'rgb(165, 139, 255)'],
    ['you read How Stars Age', 'rgb(165, 139, 255)'],
  ] as const)
    await expect(page.getByTestId(/^bubble-/u).filter({ hasText: words })).toHaveCSS('border-top-color', colour);
  await expect(page.getByRole('img', { name: 'resident, AI' })).toHaveCount(3);
  // The last line names the reader: it is on the yellow band and says it asks a person in.
  await expect(page.getByTestId('mention-band')).toHaveCount(1);
  await expect(page.getByText('Mentions you')).toHaveCount(1);
  const reasons = page.getByTestId('resident-why');
  await expect(reasons.last()).toHaveText('Asks a person in');
  await expect(reasons.first()).toHaveText('Talking it over while you are here');
  await expect(page.getByTestId('residents-wait')).toHaveText('Residents wait for a person now');
  // The band reaches both edges of the window, and the message on it stands where the others do.
  expect(await page.getByTestId('mention-band').boundingBox()).toMatchObject({ x: 0, width: phone.width });
  const left = async (n: number) => (await page.getByTestId(`bubble-${String(n)}`).boundingBox())!.x;
  expect(await left(12)).toBe(await left(11));
  await shoot(page, 'phone-scene');
  expect(await seriousViolations(page)).toEqual([]);
  await page.evaluate(() =>
    localStorage.setItem('ks.device.preferences', JSON.stringify({ appearance: 'light', textSize: 1 })),
  );
  await page.reload();
  await expect(page.getByTestId('mention-band')).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test('for a Quieter reader a resident’s own message is one line with the words one tap away', async ({ page }) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 8, noticeSeen: true, resident: 'quieter' });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('resident-folded')).toContainText('Nova added something.');
  await expect(page.getByText(/Lensing maps show the missing mass/)).toHaveCount(0);
  await shoot(page, 'phone-7-resident-folded');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByTestId('resident-show').click();
  await expect(page.getByText(/Lensing maps show the missing mass/)).toBeVisible();
  await expect(page.getByTestId('resident-header')).toContainText('AI · Explainer');
});

test('for a reader whose AI is Off nothing a resident said on its own is drawn', async ({ page }) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 8, noticeSeen: true, resident: 'off' });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();
  await expect(page.getByTestId('resident-header')).toHaveCount(0);
  await expect(page.getByTestId('resident-folded')).toHaveCount(0);
  await shoot(page, 'phone-8-resident-off');
});

const messageIds = (n: number) => id(600 + n);
const topicIds = (n: number) => id(500 + n);

/** Opens a message's menu the way a pointer does: the message first, then its ⋯. */
async function openOptions(page: Page, sequence: number) {
  await page.getByTestId(`message-${String(sequence)}`).hover();
  await page
    .getByTestId(`message-hover-${String(sequence)}`)
    .getByRole('button', { name: /^Options for /u })
    .click();
  await expect(page.getByRole('dialog', { name: 'Message options' })).toBeVisible();
}

test('from any message a member can ask a resident about it, challenge it, hear the other side, mark it useful and start a topic', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    topics: true,
  });
  await page.goto(address);
  await expect(page.getByText('Huh. Then what is it?')).toBeVisible();

  await openOptions(page, 3);
  for (const testID of [
    'menu-start-topic',
    'menu-ask-about',
    'menu-ask-other_side',
    'menu-ask-challenge',
    'menu-useful',
  ])
    await expect(page.getByTestId(testID)).toBeVisible();
  await expect(page.getByTestId('menu-ask-about')).toContainText('Ask Nova about this');
  await page.waitForTimeout(400);
  await shoot(page, 'phone-9-message-options');
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);

  // Challenge: Halley tests that message; the ask names the message and the kind.
  await page.getByTestId('menu-ask-challenge').click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/inhabitants/ask').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/inhabitants/ask')[0]?.body).toMatchObject({
    about: { kind: 'challenge', messageId: messageIds(3) },
  });
  expect(callsTo(calls, '/v1/rooms/inhabitants/ask')[0]?.body).not.toHaveProperty('residentId');

  // Useful: one tap marks it, and the message says so to the person who marked it.
  await openOptions(page, 3);
  await page.getByTestId('menu-useful').click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/discussions/useful').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/discussions/useful')[0]?.body).toMatchObject({
    messageId: messageIds(3),
    useful: true,
  });
  await expect(page.getByTestId(`useful-${messageIds(3)}`)).toHaveText('You marked this useful');

  // A topic from the message: its first words are the title to edit, the tag is one of four.
  await openOptions(page, 3);
  await page.getByTestId('menu-start-topic').click();
  await expect(page.getByTestId('start-topic-sheet')).toBeVisible();
  await expect(page.getByTestId('start-topic-title')).toHaveValue('Huh. Then what is it?');
  await page.getByTestId('start-topic-tag-question').click();
  await page.waitForTimeout(400);
  await shoot(page, 'phone-10-start-topic');
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);
  await page.getByTestId('start-topic-submit').click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/discussions/create').length).toBe(1);
  expect(callsTo(calls, '/v1/rooms/discussions/create')[0]?.body).toMatchObject({
    start: {
      kind: 'message',
      discussionId: generalId,
      messageId: messageIds(3),
      title: 'Huh. Then what is it?',
      tag: 'question',
    },
  });
});

for (const [name, size] of [
  ['phone', phone],
  ['desktop', desktop],
] as const)
  test(`${name}: a resident’s "library does not cover that" line offers no Challenge or Other side, in the row or the menu`, async ({
    page,
  }) => {
    const { address } = await roomFixture(page, size, {
      others: 1,
      lastMessageMinutesAgo: 2,
      noticeSeen: true,
      gap: true,
    });
    await page.goto(address);
    await expect(page.getByText(ROOM_NOT_COVERED_LINE)).toBeVisible();
    await expect(page.getByTestId(`challenge-${id(607)}`)).toHaveCount(0);
    await expect(page.getByTestId(`other-side-${id(607)}`)).toHaveCount(0);
    await shoot(page, `${name}-15-gap-line`);
    expect(await seriousViolations(page)).toEqual([]);
    // The menu of that message still reports and marks Useful, but asks nothing.
    await openOptions(page, 5);
    await expect(page.getByTestId('menu-useful')).toBeVisible();
    for (const testID of ['menu-ask-about', 'menu-ask-other_side', 'menu-ask-challenge'])
      await expect(page.getByTestId(testID)).toHaveCount(0);
  });

test('an answer to an ask says who asked and what, and a topic card opens the topic with its figures', async ({
  page,
}) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 8, noticeSeen: true, topics: true, asked: true });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('resident-asked')).toHaveText('Asked by Asha · Challenge');
  await expect(page.getByTestId('resident-header').last()).toContainText('Halley');
  await expect(page.getByTestId('resident-header').last()).toContainText('AI · Skeptic');
  await expect(page.getByTestId(`challenge-${messageIds(5)}`)).toBeVisible();
  await expect(page.getByTestId(`other-side-${messageIds(5)}`)).toBeVisible();
  const card = page.getByTestId(`topic-card-${topicIds(3)}`);
  await expect(card).toContainText('Could we ever detect dark matter directly?');
  await expect(card).toContainText('Question');
  await expect(card).toContainText('7 replies · last: Kenji');
  await shoot(page, 'phone-11-asked-and-topic-card');
  expect(await seriousViolations(page)).toEqual([]);
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${room.roomId}/t/${topicIds(3)}`));
});

test('the topics list is a forum: tags, replies and who spoke last, sorted Hot, New or Unanswered, with Useful on topics only', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    topics: true,
  });
  await page.goto(address);
  // The list names the threads, and "All N" opens every one of them with the sorts and tags that live only there.
  const list = await channelList(page);
  await expect(list.getByTestId(`channel-row-${topicIds(3)}`)).toContainText('question · 7 replies');
  await list.getByRole('link', { name: /^All \d+ threads$/u }).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${room.roomId}/threads$`, 'u'));
  const menu = page.getByTestId('topics-screen');
  await expect(menu.getByTestId(`discussion-${topicIds(2)}`)).toContainText('Pinned by the maker');
  await expect(menu.getByTestId(`discussion-${topicIds(2)}`)).toContainText('8 replies · last: Halley');
  await expect(menu.getByTestId(`discussion-${topicIds(2)}`)).toContainText('9 useful');
  await expect(menu.getByTestId(`discussion-${topicIds(4)}`)).toContainText('No replies yet');
  await expect(menu.getByTestId('sort-hot')).toHaveAttribute('aria-checked', 'true');
  await shoot(page, 'phone-12-topics');
  expect(await seriousViolations(page)).toEqual([]);

  await menu.getByTestId('sort-unanswered').click();
  await expect.poll(() => callsTo(calls, '/v1/rooms/topics/list').at(-1)?.body['sort']).toBe('unanswered');
  await expect(menu.getByTestId(`discussion-${topicIds(4)}`)).toBeVisible();
  await expect(menu.getByTestId(`discussion-${topicIds(3)}`)).toHaveCount(0);
  await menu.getByTestId('sort-new').click();
  await menu.getByTestId('tag-question').click();
  await expect
    .poll(() => callsTo(calls, '/v1/rooms/topics/list').at(-1)?.body)
    .toMatchObject({ sort: 'new', tag: 'question' });
  await expect(menu.getByTestId(`discussion-${topicIds(3)}`)).toBeVisible();
  await expect(menu.getByTestId(`discussion-${topicIds(2)}`)).toHaveCount(0);
  await expect(menu.getByTestId('new-topic')).toBeVisible();

  // Picking a topic opens it, and no sheet is left over it.
  await menu.getByTestId(`discussion-${topicIds(3)}`).click();
  await expect(page).toHaveURL(new RegExp(`/rooms/${room.roomId}/t/${topicIds(3)}`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the room menu shows the limits to everyone, and says asked turns have their own', async ({ page }) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true });
  await page.goto(`/rooms/${room.roomId}`);
  await openRoomMenu(page);
  await page.getByTestId('menu-ai').click();
  await expect(page.getByTestId('limits-asked')).toContainText('10 asks an hour each');
  await expect(page.getByTestId('limits-asked')).toContainText('80 a day for the room');
  await expect(page.getByTestId('limits-asked')).toContainText('never uses up what AI may say on its own');
  await expect(page.getByTestId('limits-unprompted')).toContainText('of a turn for each message people write');
  await expect(page.getByTestId('limits-unprompted')).toContainText(
    'at most 8 an hour and one reply for every 3 messages',
  );
  await page.waitForTimeout(400);
  await shoot(page, 'phone-13-limits');
  expect(await seriousViolations(page, '[role="dialog"]')).toEqual([]);
});

test('on a desktop the first-visit note has Look around first too', async ({ page }) => {
  const { address } = await roomFixture(page, desktop, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: false,
    welcome: true,
  });
  await page.goto(address);
  await expect(page.getByRole('button', { name: 'Look around first' })).toBeVisible();
  await shoot(page, 'desktop-14-welcome');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Look around first' }).click();
  await expect(page.getByTestId('ai-notice')).toHaveCount(0);
});

test('a newcomer is welcomed by a resident from a template, with the notice, and it goes once the notice is read', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: false,
    welcome: true,
  });
  await page.goto(address);
  const welcome = page.getByTestId('room-welcome');
  await expect(welcome).toContainText('Nova');
  await expect(welcome).toContainText('AI · Explainer');
  await expect(welcome).toContainText('Welcome to Space room.');
  await shoot(page, 'phone-14-welcome');
  expect(await seriousViolations(page)).toEqual([]);
  // R3 FL1: the notice has "Look around first" as the quiet second choice beside "Got it".
  await expect(page.getByRole('button', { name: 'Look around first' })).toBeVisible();
  await page.getByTestId('ai-notice-ack').click();
  await expect(page.getByTestId('room-welcome')).toHaveCount(0);
  expect(callsTo(calls, '/v1/rooms/preferences')[0]?.body).toMatchObject({ noticeSeen: true });
});

test('a member who came back after a long while is caught up by a resident, once, and the card goes when read', async ({
  page,
}) => {
  const { calls, address } = await roomFixture(page, phone, {
    others: 1,
    lastMessageMinutesAgo: 2,
    noticeSeen: true,
    away: 'ready',
  });
  await page.goto(address);
  const card = page.getByTestId('away-card');
  await expect(card).toContainText('Halley');
  await expect(card).toContainText('AI · Skeptic');
  await expect(card).toContainText('While you were away, since');
  await expect(page.getByTestId('away-text')).toContainText('Two people compared dark matter with modified gravity.');
  await shoot(page, 'phone-15-while-you-were-away');
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByTestId('away-dismiss').click();
  await expect(page.getByTestId('away-card')).toHaveCount(0);
  expect(callsTo(calls, '/v1/rooms/away/dismiss')).toHaveLength(1);
});

test('while the resident is still writing the card says so, and for a Quieter member it is one line', async ({
  page,
}) => {
  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true, away: 'preparing' });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('away-preparing')).toContainText('Halley is catching you up');
  await shoot(page, 'phone-16-away-preparing');
  expect(await seriousViolations(page)).toEqual([]);

  await roomFixture(page, phone, { others: 1, lastMessageMinutesAgo: 2, noticeSeen: true, away: 'folded' });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('away-card')).toContainText('Halley caught you up.');
  await expect(page.getByTestId('away-text')).toHaveCount(0);
  await page.getByTestId('away-show').click();
  await expect(page.getByTestId('away-text')).toBeVisible();
});

test('on a desktop the threads sit in the list, the card and the asked answer are in # general, and the away card leads', async ({
  page,
}) => {
  await roomFixture(page, desktop, {
    others: 2,
    lastMessageMinutesAgo: 8,
    noticeSeen: true,
    topics: true,
    asked: true,
    away: 'ready',
  });
  await page.goto(`/rooms/${room.roomId}`);
  await expect(page.getByTestId('room-workspace')).toBeVisible();
  await expect(page.getByTestId(`topic-card-${topicIds(3)}`).first()).toBeVisible();
  await expect(page.getByTestId('resident-asked')).toHaveText('Asked by Asha · Challenge');
  await expect(page.getByTestId(`channel-row-${topicIds(3)}`)).toContainText(
    'Could we ever detect dark matter directly?',
  );
  await expect(page.getByTestId(`channel-row-${topicIds(2)}`)).toContainText('pinned');
  await expect(page.getByTestId('away-card')).toBeVisible();
  await shoot(page, 'desktop-3-asks-topics-away');
  expect(await seriousViolations(page)).toEqual([]);
});

test('another person’s mention gives the room row an "@ 1" badge and a banner; opening the room clears both', async ({
  page,
}) => {
  const fixture = await roomFixture(page, phone, { others: 0, lastMessageMinutesAgo: 30, noticeSeen: true });
  await page.goto('/conversations');
  const row = page.getByTestId(`talk-room-${room.roomId}`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`talk-room-${room.roomId}-mentions`)).toHaveCount(0);
  await expect(page.getByTestId('chat-banner')).toHaveCount(0);
  // Omar mentions the person; the app reads Talk again when the page comes back into view (a hint does the same).
  fixture.mentionArrives();
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId(`talk-room-${room.roomId}-mentions`)).toHaveText('@ 1');
  await expect(row).toHaveAccessibleName(/1 mention/u);
  const banner = page.getByTestId('chat-banner');
  await expect(banner).toContainText('Space room · now');
  await expect(banner).toContainText('Omar mentioned you');
  await expect(banner).toContainText('Ravi did Part 2');
  // Its words can be read once it has come in.
  await expect(banner.locator('..')).toHaveCSS('opacity', '1');
  await shoot(page, 'mention-banner-and-badge');
  expect(await seriousViolations(page)).toEqual([]);
  // Opening the room reads it: the banner is never shown inside the room it is about, and the badge is gone on the way back.
  await row.click();
  await expect(page.getByRole('textbox', { name: 'Message # general' })).toBeVisible();
  await expect(banner).toHaveCount(0);
  await expect.poll(() => fixture.calls.some((call) => call.path === '/v1/notices/mark-read')).toBe(true);
  await page.goBack();
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`talk-room-${room.roomId}-mentions`)).toHaveCount(0);
  await expect(banner).toHaveCount(0);
});
