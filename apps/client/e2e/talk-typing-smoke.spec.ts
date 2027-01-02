import { AxeBuilder } from './axe';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { FRIEND_TYPING_LASTS_MS } from '@knowscroll/contracts';
import { closesItsPages } from './closes-its-pages';
import { livePair } from './live-fixture';
import { openPair, pairConversation, pairWorld, type Who } from './talk-pair-fixture';

/**
 * Typing in a direct chat (D-507) in the production export: two people in one conversation over labelled fixtures, each in
 * their own browser, linked by a stand-in for the live connection.
 */
const phone = { width: 390, height: 844 };

async function two(browser: Browser) {
  const world = pairWorld();
  world.say('ravi', 'part 1 dekha?', { minutesAgo: 30 });
  world.say('asha', 'haan, moon ka bulge samajh aaya', { minutesAgo: 20 });
  const live = livePair();
  const open = async (who: Who) => {
    const context = await browser.newContext({ viewport: phone, hasTouch: true });
    const page = await context.newPage();
    await live.join(page, who);
    await openPair(page, world, who, phone);
    await expect(page.getByTestId('conversation-messages')).toBeVisible();
    await expect.poll(() => live.connected(who)).toBe(true);
    return page;
  };
  return { live, asha: await open('asha'), ravi: await open('ravi') };
}
const dotsOn = (page: Page) => page.getByTestId('friend-typing').getByTestId('typing-dot');
const boxOf = (page: Page, name: string) => page.getByRole('textbox', { name: `Message ${name} fixture` });

closesItsPages();

test('a friend sees dots while you write, and your message takes their place', async ({ browser }) => {
  const { live, asha, ravi } = await two(browser);
  const dots = dotsOn(asha);
  await expect(dots).toHaveCount(0);
  await boxOf(ravi, 'Asha').pressSequentially('ohh. that is the second bulge');
  await expect(dots).toHaveCount(3);
  // At the end of the chat, in view, in words for a screen reader, and only for the other person.
  await expect(dots.last()).toBeInViewport({ ratio: 1 });
  await expect(asha.getByTestId('friend-typing')).toHaveText('Ravi fixture is typing');
  await expect(dotsOn(ravi)).toHaveCount(0);
  // Many keys, one signal: which chat it is, and not a word of what is written.
  expect(live.said[0]).toEqual({ who: 'ravi', body: { conversation: pairConversation('ravi') } });
  expect(live.said.length).toBeLessThanOrEqual(2);
  const { violations } = await new AxeBuilder({ page: asha }).analyze();
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);

  // The scan took its time: a fresh signal, so that it is the message that ends the dots and not the clock.
  live.hear('asha');
  await expect(dots).toHaveCount(3);
  await ravi.getByRole('button', { name: 'Send message' }).click();
  await expect(ravi.getByTestId('message-time').last()).toContainText(/Sent/i);
  live.refresh('asha');
  await expect(asha.getByText('ohh. that is the second bulge')).toBeVisible();
  await expect(dots).toHaveCount(0, { timeout: 1_000 });
});

test('the dots go by themselves when nothing more is written', async ({ browser }) => {
  const { asha, ravi } = await two(browser);
  await boxOf(ravi, 'Asha').pressSequentially('hm');
  await expect(dotsOn(asha)).toHaveCount(3);
  await expect(dotsOn(asha)).toHaveCount(0, { timeout: FRIEND_TYPING_LASTS_MS + 5_000 });
});

test('messages glide up for the dots and for the message after them, and are never drawn further on and then back', async ({
  browser,
}) => {
  const world = pairWorld();
  for (let n = 12; n > 0; n -= 1)
    world.say(n % 2 === 0 ? 'ravi' : 'asha', `line ${String(n)} of a chat that is longer than a phone`, {
      minutesAgo: n * 12,
    });
  const live = livePair();
  const context = await browser.newContext({ viewport: phone, hasTouch: true });
  const page = await context.newPage();
  await live.join(page, 'asha');
  await openPair(page, world, 'asha', phone);
  await expect(page.getByTestId('conversation-messages')).toBeVisible();
  await expect.poll(() => live.connected('asha')).toBe(true);
  await page.waitForTimeout(800);
  // Where the first message stands in every picture the person sees. A browser tells its observers when everything is in its
  // place and just before it draws, the oldest observer first, so this one reads after the chat has put itself right. Any other
  // moment can be between a message that was added and the chat that makes room for it, which nobody sees.
  await page.evaluate(() => {
    const places: number[] = [];
    Object.assign(window, { places });
    const ticker = document.body.appendChild(document.createElement('i'));
    Object.assign(ticker.style, { position: 'fixed', display: 'block', height: '1px', width: '1px', opacity: '0' });
    new ResizeObserver(() => {
      const first = document.querySelector('[data-testid="message-time"]');
      if (first !== null) places.push(first.getBoundingClientRect().top);
    }).observe(ticker);
    let wide = false;
    const next = () => {
      wide = !wide;
      ticker.style.width = wide ? '2px' : '1px';
      requestAnimationFrame(next);
    };
    next();
  });
  live.hear('asha');
  await expect(dotsOn(page)).toHaveCount(3);
  await page.waitForTimeout(600);
  world.say('ravi', 'here is the answer', { minutesAgo: 0 });
  live.refresh('asha');
  await expect(page.getByText('here is the answer')).toBeVisible();
  await page.waitForTimeout(600);
  const places = await page.evaluate(() => (window as unknown as { places: number[] }).places);
  // Up by the dots and by what the message is higher than they are, and not once down on the way.
  expect(places[0]! - places.at(-1)!).toBeGreaterThan(50);
  const down = places.slice(1).map((place, n) => place - places[n]!);
  expect(Math.max(...down)).toBeLessThan(1);
});
