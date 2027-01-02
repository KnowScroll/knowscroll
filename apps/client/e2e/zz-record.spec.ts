import { expect, test, type Page } from '@playwright/test';
import { livePair } from './live-fixture';
import { openPair, pairWorld } from './talk-pair-fixture';

/**
 * Whom a chat follows to its newest message, in the production export: a person who reads the latest, and not one who has
 * gone up, by whatever way. Two people over labelled fixtures, with a stand-in for the live connection. The message
 * comes when the list stands still again. One that comes at the same moment as a gesture, and content that grows before
 * the app has heard of it, are in `use-follow-end.test.ts`, where their order is certain.
 */
const phone = { width: 390, height: 844 };
const list = (page: Page) => page.getByTestId('conversation-messages');
const place = (page: Page) => list(page).evaluate((node) => node.scrollTop);

/** The list has stopped: it stands in the same place for some drawn frames. */
const rests = (page: Page) =>
  list(page).evaluate(async (node) => {
    for (let still = 0, before = node.scrollTop; still < 10; before = node.scrollTop) {
      await new Promise((drawn) => requestAnimationFrame(drawn));
      still = node.scrollTop === before ? still + 1 : 0;
    }
  });

const ways: Record<string, (page: Page, by: number) => Promise<void>> = {
  'the wheel': async (page, by) => {
    await list(page).hover();
    await page.mouse.wheel(0, by);
  },
  'the keys': async (page, by) => {
    await page
      .getByRole('button', { name: /^Options for/ })
      .last()
      .focus();
    await page.keyboard.press(by < 0 ? 'PageUp' : 'End');
  },
  'a finger': async (page, by) => {
    const session = await page.context().newCDPSession(page);
    const touch = { x: 195, y: 420, yDistance: -by, speed: 2400, gestureSourceType: 'touch' } as const;
    await session.send('Input.synthesizeScrollGesture', touch);
  },
};

for (const [way, goes] of Object.entries(ways))
  test(`a chat leaves you alone when you have gone up with ${way} and messages come, and follows you again at its end`, async ({
    browser,
  }) => {
    const world = pairWorld();
    for (let n = 30; n > 0; n -= 1)
      world.say(n % 2 === 0 ? 'ravi' : 'asha', `line ${String(n)} of a chat that is longer than a phone`, {
        minutesAgo: n * 2,
      });
    const live = livePair();
    const context = await browser.newContext({ viewport: phone, hasTouch: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const log: string[] = [];
      const say = (words: string) => void log.push(`${performance.now().toFixed(0)} ${words}`);
      Object.assign(window, { log, __follow: say });
      const name = (node: EventTarget | null) =>
        node instanceof Element ? (node.closest('[data-testid]')?.getAttribute('data-testid') ?? node.tagName) : 'document';
      const top = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
      Object.defineProperty(Element.prototype, 'scrollTop', {
        ...top,
        set(this: HTMLElement, to: number) {
          say(`SET ${name(this)} to ${to} (was ${top.get!.call(this)}, content ${(this.firstElementChild as HTMLElement | null)?.offsetHeight})`);
          top.set!.call(this, to);
        },
      });
      for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointercancel', 'contextmenu', 'selectstart', 'scroll', 'resize'])
        window.addEventListener(type, (event) => {
          const finger = (event as TouchEvent).changedTouches?.[0];
          say(`${type} ${finger === undefined ? '' : `${finger.clientX.toFixed(0)},${finger.clientY.toFixed(0)} `}on ${name(event.target)}${event.cancelable ? '' : ' (not cancelable)'}`);
        }, { capture: true, passive: true });
      let last = -1;
      let before = performance.now();
      const look = () => {
        const now = performance.now();
        if (now - before > 100) say(`no frame for ${(now - before).toFixed(0)} ms`);
        before = now;
        const list = document.querySelector('[data-testid="conversation-messages"]');
        const at = list === null ? -1 : (top.get!.call(list) as number);
        if (at !== last) say(`frame: top ${(last = at)}`);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await live.join(page, 'asha');
    await openPair(page, world, 'asha', phone);
    await expect.poll(() => live.connected('asha')).toBe(true);
    await expect(page.getByText('line 1 of a chat')).toBeInViewport({ ratio: 1 });
    const hears = (words: string) => {
      world.say('ravi', words);
      live.refresh('asha');
    };

    const end = await place(page);
    const note = (words: string) => page.evaluate((said) => (window as unknown as { __follow: (w: string) => void }).__follow(said), words);
    await note(`TEST begins, end ${String(end)}`);
    let answered = false;
    const gesture = goes(page, -400).then(async () => {
      answered = true;
      await note('TEST the gesture call has returned');
    });
    await Promise.race([gesture, new Promise((done) => setTimeout(done, 20_000))]);
    const went = await expect.poll(() => place(page)).toBeLessThan(end - 200).then(() => true, () => false);
    const kept = await page.evaluate(() => (window as unknown as { log: string[] }).log);
    if (!went || test.info().repeatEachIndex < 5)
      console.log(`${went ? 'GREEN' : 'RED'} ${String(test.info().repeatEachIndex)} returned ${String(answered)} :: ${kept.join(' ; ')}`);
    expect(went).toBe(true);
    await rests(page);
    const read = await place(page);
    hears('and this one while you read');
    await expect(page.getByText('and this one while you read')).toBeAttached();
    await rests(page);
    expect(await place(page)).toBe(read);
    await expect(page.getByText('and this one while you read')).not.toBeInViewport();

    await goes(page, 4000);
    await expect(page.getByText('and this one while you read')).toBeInViewport({ ratio: 1 });
    await rests(page);
    hears('now you are at the end');
    await expect(page.getByText('now you are at the end')).toBeInViewport({ ratio: 1 });
    await context.close();
  });
