import { expect, test, type Page } from '@playwright/test';
import { conversation, talkFixture } from './talk-fixture';

/**
 * A chat that nobody touches runs no JavaScript to move something, in the production export over labelled HTTP fixtures: the
 * dot of the line "New since you were here" goes on moving, but the browser moves it. A page that asks for animation frames
 * runs JavaScript for each of them, 60 times a second for as long as the chat is open.
 */
declare global {
  interface Window {
    /** How many animation frames the page has asked for. */
    framesAsked: number;
  }
}

/** How many animation frames the page asks for while 30 are drawn. The 30 are this test's own and do not count. */
const framesAsked = (page: Page) =>
  page.evaluate(async () => {
    const before = window.framesAsked;
    for (let drawn = 1; drawn <= 30; drawn += 1) {
      await new Promise((next) => requestAnimationFrame(next));
      window.framesAsked -= 1;
    }
    return window.framesAsked - before;
  });

test('a chat with something new asks for no animation frame once it stands still, and its dot still moves', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.framesAsked = 0;
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => {
      window.framesAsked += 1;
      return ask(draw);
    };
  });
  await talkFixture(page, { width: 390, height: 844 }, { sharedCard: true });
  await page.goto(`/conversations/${conversation.conversationId}?m=${conversation.membershipId}&r=1`);
  const dot = page.getByTestId('new-since-dot');
  await expect(dot).toBeInViewport();
  await expect.poll(() => framesAsked(page)).toBe(0);
  /** What is drawn of the ring, the dot's first part: how strong it is and how wide. */
  const ring = () =>
    dot.evaluate((node) => {
      const { opacity, transform } = getComputedStyle(node.firstElementChild!);
      return { opacity, transform };
    });
  const before = await ring();
  await expect.poll(async () => (await ring()).opacity).not.toBe(before.opacity);
  await expect.poll(async () => (await ring()).transform).not.toBe(before.transform);
});
