import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from './axe';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { openPair, pairWorld, type PairWorld, type Who } from './talk-pair-fixture';

/**
 * T3 Talk in the production export: two people in one conversation over labelled HTTP fixtures (no
 * backend), each in their own browser context. Bubbles, day capsules and the time under a run; swipe to
 * reply (touch only) with a quote that jumps; holding a message for its menu and the five reactions, with who; ⋯, the
 * right click and the keys R and E; a message sent without a connection; and axe at a phone and a desktop width. Screenshots are written only when `KS_TALK_SHOTS` names a folder.
 */
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

/** A long conversation: the first message is far above what a phone shows at the end. */
function conversation(): PairWorld {
  const world = pairWorld();
  // Day capsules depend on the calendar day, so the fixture is anchored to today's midnight, not to
  // 'now': yesterday's two messages sit at yesterday noon, and today's never cross back over midnight.
  const now = new Date();
  const sinceMidnight = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 60_000,
  );
  const today = (minutes: number) => Math.min(minutes, sinceMidnight);
  world.say('ravi', 'part 1 dekha?', { minutesAgo: sinceMidnight + 12 * 60 });
  world.say('asha', 'haan, moon ka bulge samajh aaya', { minutesAgo: sinceMidnight + 12 * 60 - 1 });
  for (let n = 0; n < 14; n++) {
    world.say(n % 2 === 0 ? 'ravi' : 'asha', `filler message ${String(n + 1)} to push the first ones out of view`, {
      minutesAgo: today(90 - n * 5),
    });
  }
  world.say('ravi', 'who is on part 2?', { minutesAgo: today(3) });
  world.say('ravi', 'asking again, the far side bulge?', { minutesAgo: today(2) });
  return world;
}

async function person(browser: Browser, world: PairWorld, who: Who, viewport = phone, reducedMotion = false) {
  const context = await browser.newContext({
    viewport,
    hasTouch: true,
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  await openPair(page, world, who, viewport);
  await expect(page.getByTestId('conversation-messages')).toBeVisible();
  return { context, page };
}

/** A swipe to the right with a real touch, through the browser's own input pipeline. */
async function swipeRight(page: Page, bubble: Locator, distance: number) {
  const box = await bubble.boundingBox();
  if (!box) throw new Error('The bubble is measurable');
  const y = box.y + box.height / 2;
  const from = box.x + 24;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
  for (const step of [0.25, 0.5, 0.75, 1])
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from + distance * step, y }],
    });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** A finger resting on this long enough for its menu. With `to`, it then slides there before it lifts. */
async function hold(page: Page, target: Locator, to?: () => Locator) {
  const middle = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('The target is measurable');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await middle(target);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await expect(page.getByRole('dialog', { name: 'Message options' })).toBeVisible();
  if (to !== undefined) {
    // The menu pops into its place first.
    await page.waitForTimeout(600);
    const end = await middle(to());
    for (const step of [0.25, 0.5, 0.75, 1])
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from.x + (end.x - from.x) * step, y: from.y + (end.y - from.y) * step }],
      });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The bubble that says exactly this (a reply's quote repeats the words, so bubbles holding a quote are left out). */
const bubbleOf = (page: Page, text: string) =>
  page
    .locator('[data-testid^="bubble-"]')
    .filter({ hasText: text })
    .filter({ hasNot: page.getByTestId('quote-strip') });

async function shot(page: Page, name: string) {
  const folder = process.env['KS_TALK_SHOTS'];
  if (folder === undefined) return;
  mkdirSync(folder, { recursive: true });
  // Sheets and menus fade in; a frame taken mid-fade is not what a person sees.
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(folder, `${name}.png`) });
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      rule: violation.id,
      targets: violation.nodes
        .slice(0, 3)
        .map(
          (node) => `${node.target.join(' ')} ${node.html.slice(0, 160)} ${node.failureSummary?.slice(0, 200) ?? ''}`,
        ),
    }));
}

async function closeAll(...contexts: BrowserContext[]) {
  for (const context of contexts) await context.close();
}

test('dark bubbles, a capsule for each day and the time under each run, in the Talk look', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await expect(page.getByRole('heading', { name: 'Yesterday' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  // Another person is paper and ink, you are cobalt; the sky is behind both.
  await expect(bubbleOf(page, 'who is on part 2?')).toHaveCSS('background-color', 'rgb(255, 253, 242)');
  await expect(bubbleOf(page, 'asking again, the far side bulge?')).toHaveCSS('background-color', 'rgb(255, 253, 242)');
  await expect(page.getByTestId('talk-ground')).toHaveCSS('background-color', 'rgb(2, 3, 8)');
  // Two messages by one person within five minutes are one run: the time sits under the second only.
  const times = page.getByTestId('message-time');
  await expect(times.last()).toBeVisible();
  const count = await times.count();
  expect(count).toBeGreaterThan(2);
  await shot(page, 'dm-phone-asha');
  await closeAll(asha.context);
});

test('swipe right replies with a touch, never with a mouse, and the reply quotes its original and jumps back to it', async ({
  browser,
}) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const ravi = await person(browser, world, 'ravi');
  const { page } = asha;
  const target = bubbleOf(page, 'who is on part 2?');
  await target.scrollIntoViewIfNeeded();

  // A mouse drag past 56 px is not a swipe.
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 24, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  // A short touch drag is not either.
  await swipeRight(page, target, 40);
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  // A touch drag past 56 px is, and the chip waits above the box.
  await swipeRight(page, target, 90);
  const chip = page.getByTestId('reply-chip');
  await expect(chip).toContainText('Replying to Ravi fixture');
  await expect(chip).toContainText('who is on part 2?');
  await shot(page, 'dm-phone-asha-replying');
  const box1 = page.getByLabel('Message Ravi fixture');
  await box1.fill('part 2 abhi start kiya');
  await box1.press('Enter');
  await expect(chip).toHaveCount(0);
  expect(world.replyOf(world.messages.length)).toBe(world.messages.length - 2);

  // The reply carries the quote; the other person reads it as a quote of their own words.
  await ravi.page.reload();
  const quote = ravi.page.getByTestId('quote-strip').last();
  await expect(quote).toContainText('You');
  await expect(quote).not.toContainText('Ravi fixture');
  await expect(quote).toContainText('who is on part 2?');

  // Asha's quote jumps back to the original, which is far above, and lights it for a moment.
  const quoteOnAsha = page.getByTestId('quote-strip').last();
  await expect(quoteOnAsha).toBeVisible();
  await expect(quoteOnAsha).toContainText('Ravi fixture');
  const original = bubbleOf(page, 'who is on part 2?');
  await page.getByTestId('conversation-messages').evaluate((list) => list.scrollTo({ top: 0 }));
  await quoteOnAsha.scrollIntoViewIfNeeded();
  await quoteOnAsha.click();
  await expect(original).toBeInViewport();
  await expect(original.getByTestId('bubble-light')).toBeVisible();
  await expect(original.getByTestId('bubble-light')).toHaveCount(0, { timeout: 5_000 });
  await closeAll(asha.context, ravi.context);
});

test('reduced motion: nothing slides, and the light after a jump only comes and goes', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha', phone, true);
  const { page } = asha;
  await page.getByTestId('conversation-messages').evaluate((list) => list.scrollTo({ top: 0 }));
  const first = bubbleOf(page, 'part 1 dekha?');
  await first.scrollIntoViewIfNeeded();
  // A swipe would move the message: Reply is in the menu instead.
  await swipeRight(page, first, 90);
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  await hold(page, first);
  await page.getByRole('menuitem', { name: 'Reply' }).click();
  // The menu lets go of the cursor, and the message box takes it.
  await expect(page.getByRole('dialog', { name: 'Message options' })).toHaveCount(0);
  const box = page.getByLabel('Message Ravi fixture');
  await expect(box).toBeFocused();
  await box.fill('yes, watched it');
  await box.press('Enter');
  await expect(page.getByTestId('outgoing-message')).toHaveCount(0);
  await page.getByTestId('quote-strip').last().click();
  await expect(first.getByTestId('bubble-light')).toBeVisible();
  // Without a glide to the place, the light stays for three seconds.
  await expect(first.getByTestId('bubble-light')).toHaveCount(0, { timeout: 8_000 });
  await closeAll(asha.context);
});

test('holding a message opens the menu with five reactions; the same finger can slide to one, and one tap takes it off', async ({
  browser,
}) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  const newest = world.messages.length;
  const message = bubbleOf(page, 'asking again, the far side bulge?');
  const menu = page.getByRole('dialog', { name: 'Message options' });
  await hold(page, message);
  // Lifting where it rested leaves the menu open.
  await page.waitForTimeout(400);
  await expect(menu).toBeVisible();
  for (const kind of ['Spark', 'Mind blown', 'Ha', 'Heart', 'Question'])
    await expect(menu.getByRole('button', { name: kind, exact: true })).toBeVisible();
  for (const row of ['Reply', 'Copy', 'Report']) await expect(menu.getByRole('menuitem', { name: row })).toBeVisible();
  await shot(page, 'dm-phone-menu');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  expect(world.reactionsOn(newest)).toEqual([]);

  await hold(page, message, () => page.getByTestId('react-heart'));
  await expect(menu).toHaveCount(0);
  // The same slide to the right is not a swipe to reply.
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  const mine = page.getByRole('button', { name: 'Heart, 1 person, including you' });
  await expect(mine).toBeVisible();
  await expect.poll(() => world.reactionsOn(newest)).toEqual(['asha:heart']);
  await mine.click();
  await expect(mine).toHaveCount(0);
  await expect.poll(() => world.reactionsOn(newest)).toEqual([]);
  await closeAll(asha.context);
});

test('a tap on somebody else’s reaction says who, and yours can be taken back from the same list', async ({
  browser,
}) => {
  const world = conversation();
  const newest = world.messages.length;
  world.react('asha', newest, 'spark', true);
  world.react('ravi', newest, 'heart', true);
  world.react('asha', newest, 'heart', true);
  const ravi = await person(browser, world, 'ravi');
  const { page } = ravi;
  await page.getByRole('button', { name: 'Spark, 1 person' }).click();
  const sheet = page.getByRole('dialog', { name: 'Reactions' });
  await expect(sheet.getByText('Asha fixture')).toBeVisible();
  await expect(sheet.getByText('You', { exact: true })).toBeVisible();
  await shot(page, 'dm-phone-reactors-ravi');
  // Only who gave one kind.
  await sheet.getByRole('button', { name: 'Spark, 1' }).click();
  await expect(sheet.getByText('You', { exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'All, 3' }).click();
  await sheet.getByRole('button', { name: 'Take back your Heart' }).click();
  await expect.poll(() => world.reactionsOn(newest).sort()).toEqual(['asha:heart', 'asha:spark']);
  await closeAll(ravi.context);
});

test('on a desktop the pointer reaches ⋯ from its message without losing it on the way (#703)', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;
  const options = page.getByRole('button', { name: 'Options for Ravi fixture’s message' }).last();
  const place = page.getByTestId(`message-hover-${String(world.messages.length)}-options`);
  await expect(place).toHaveCSS('opacity', '0');
  // The letters may still be on their way, and everything has another size and place once they are there.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const from = (await bubbleOf(page, 'asking again, the far side bulge?').boundingBox())!;
  const to = (await options.boundingBox())!;
  const y = from.y + from.height / 2;
  await page.mouse.move(from.x + from.width / 2, y);
  await expect(place).toHaveCSS('opacity', '1');
  for (let x = from.x + from.width / 2; x < to.x + to.width / 2; x += 6) {
    await page.mouse.move(x, y);
    await expect(place).toHaveCSS('opacity', '1');
  }
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Message options' })).toBeVisible();
  await closeAll(asha.context);
});

test('a message written without a connection waits, and goes once by itself when it is back', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const { context, page } = asha;
  const before = world.messages.length;
  // The fixture answers inside the browser, where being offline does not stop it, so its requests are cut as well.
  await page.route('**/v1/social/**', (route) => route.abort('internetdisconnected'));
  await context.setOffline(true);
  const box = page.getByLabel('Message Ravi fixture');
  await box.fill('reading part 2 on the train');
  await box.press('Enter');
  await expect(page.getByText('Waiting to send')).toBeVisible();
  await expect(page.getByTestId('no-connection')).toContainText('We’ll send when you’re back');
  await shot(page, 'dm-phone-offline');
  expect(await seriousViolations(page)).toEqual([]);
  expect(world.messages.length).toBe(before);
  await page.unroute('**/v1/social/**');
  await context.setOffline(false);
  await expect.poll(() => world.messages.length, { timeout: 10_000 }).toBe(before + 1);
  await expect(page.getByText('Waiting to send')).toHaveCount(0);
  await expect(page.getByTestId('no-connection')).toHaveCount(0);
  await expect(bubbleOf(page, 'reading part 2 on the train')).toHaveCount(1);
  expect(world.messages.length).toBe(before + 1);
  await closeAll(asha.context);
});

test('the message box is one line tall and grows with what is written', async ({ browser }) => {
  const asha = await person(browser, conversation(), 'asha');
  const box = asha.page.getByLabel('Message Ravi fixture');
  const height = async () => (await box.boundingBox())!.height;
  expect(await height()).toBe(46);
  await box.fill('a longer message that takes more than one line in the box, so the box grows with it');
  expect(await height()).toBeGreaterThan(60);
  await box.press('Enter');
  await expect.poll(height).toBe(46);
  await closeAll(asha.context);
});

test('on a desktop, the keys work from the options button: R replies, E opens the menu, Esc cancels', async ({
  browser,
}) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;
  await shot(page, 'dm-desktop-asha');
  const options = page.getByRole('button', { name: 'Options for Ravi fixture’s message' }).last();
  await options.focus();
  await page.keyboard.press('r');
  await expect(page.getByTestId('reply-chip')).toContainText('Replying to Ravi fixture');
  await expect(page.getByLabel('Message Ravi fixture')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  await options.focus();
  await page.keyboard.press('e');
  await expect(page.getByRole('dialog', { name: 'Message options' })).toBeVisible();
  await shot(page, 'dm-desktop-menu');
  // The menu takes the keyboard once it is open: a Tab before that is not its own.
  await expect(page.getByTestId('hold-menu')).toBeFocused();
  // No reaction is marked until the keyboard goes to one.
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('react-spark')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Message options' })).toHaveCount(0);
  await closeAll(asha.context);
});

/** The time under the newest run is inside the list, not under the message box, once the list has settled. */
async function expectNewestTimeAboveTheBox(page: Page, time: Locator) {
  await expect(time).toBeVisible();
  await expect
    .poll(async () => {
      const list = (await page.getByTestId('conversation-messages').boundingBox())!;
      const at = (await time.boundingBox())!;
      return list.y + list.height - (at.y + at.height);
    })
    .toBeGreaterThanOrEqual(0);
}

test('on a phone, after sending a reply the new message and its time sit above the box, not behind it', async ({
  browser,
}) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  await swipeRight(page, bubbleOf(page, 'who is on part 2?'), 90);
  await expect(page.getByTestId('reply-chip')).toBeVisible();
  // The reply bar takes some of the list's height, and the newest message stays in view over it.
  await expectNewestTimeAboveTheBox(page, page.getByTestId('message-time').last());
  const box = page.getByLabel('Message Ravi fixture');
  await box.fill('part 2 abhi start kiya');
  await box.press('Enter');
  await expect(page.getByTestId('reply-chip')).toHaveCount(0);
  await expect(page.getByText('part 2 abhi start kiya')).toBeVisible();
  await expectNewestTimeAboveTheBox(page, page.getByTestId('message-time').filter({ hasText: /Sent/i }));
  await closeAll(asha.context);
});

test('on a phone, a reaction under the newest message does not push its time behind the box', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha');
  const { page } = asha;
  const last = bubbleOf(page, 'asking again, the far side bulge?');
  await expect(last).toBeInViewport();
  await hold(page, last);
  await page.getByRole('dialog', { name: 'Message options' }).getByRole('button', { name: 'Heart' }).click();
  await expect(page.getByRole('button', { name: 'Heart, 1 person, including you' })).toBeVisible();
  await expectNewestTimeAboveTheBox(page, page.getByTestId('message-time').last());
  await closeAll(asha.context);
});

test('on a desktop a right-click on a bubble opens the same menu as holding it', async ({ browser }) => {
  const world = conversation();
  const asha = await person(browser, world, 'asha', desktop);
  const { page } = asha;
  await bubbleOf(page, 'who is on part 2?').click({ button: 'right' });
  const menu = page.getByRole('dialog', { name: 'Message options' });
  await expect(menu).toBeVisible();
  for (const name of ['Heart', 'Spark']) await expect(menu.getByRole('button', { name })).toBeVisible();
  for (const row of ['menu-reply', 'menu-copy', 'menu-report']) await expect(menu.getByTestId(row)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await closeAll(asha.context);
});

test('axe finds nothing serious at 390 x 844 and 1440 x 900, with replies, reactions, the menu and the list of who open', async ({
  browser,
}) => {
  for (const viewport of [phone, desktop]) {
    const world = conversation();
    const target = world.say('asha', 'a reply with a quote', { replyTo: 1, minutesAgo: 1 });
    world.react('ravi', target, 'spark', true);
    world.react('asha', target, 'heart', true);
    const asha = await person(browser, world, 'asha', viewport);
    const { page } = asha;
    await expect(page.getByTestId('quote-strip').last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Heart, 1 person, including you' })).toBeVisible();
    expect(await seriousViolations(page), `the list at ${String(viewport.width)}`).toEqual([]);
    await page.getByRole('button', { name: 'Spark, 1 person' }).click();
    await expect(page.getByRole('dialog', { name: 'Reactions' })).toBeVisible();
    await page.waitForTimeout(400);
    expect(await seriousViolations(page), `who reacted at ${String(viewport.width)}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Reactions' })).toHaveCount(0);
    await hold(page, page.getByTestId(`bubble-${String(target)}`));
    await page.waitForTimeout(400);
    expect(await seriousViolations(page), `the menu at ${String(viewport.width)}`).toEqual([]);
    await closeAll(asha.context);
  }
});
