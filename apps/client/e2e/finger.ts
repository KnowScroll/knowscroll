import type { Locator, Page } from '@playwright/test';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * A finger on the page, moved by the browser's own touch events, the path a phone takes. A mouse does not stand in for it: only a
 * touch is held by the button it went down on (#1106), and only a touch can be taken by the browser to scroll the page.
 */
export async function fingerDown(page: Page, at: Point) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  let from = at;
  return {
    async to(next: Point, steps = 6) {
      for (let step = 1; step <= steps; step += 1) {
        const along = step / steps;
        const point = { x: from.x + (next.x - from.x) * along, y: from.y + (next.y - from.y) * along };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
      }
      from = next;
    },
    async up() {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    },
  };
}

/** A swipe from a point by so many pixels, down and up again. */
export async function swipe(page: Page, from: Point, by: Partial<Point>) {
  const finger = await fingerDown(page, from);
  await finger.to({ x: from.x + (by.x ?? 0), y: from.y + (by.y ?? 0) });
  await finger.up();
}

/** Two fingers that go apart around a point, as a person does to look closer. */
export async function pinchOut(page: Page, around: Point) {
  const cdp = await page.context().newCDPSession(page);
  const fingers = (apart: number) => [
    { x: around.x, y: around.y - apart, id: 1 },
    { x: around.x, y: around.y + apart, id: 2 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(20).slice(0, 1) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(20) });
  for (let apart = 30; apart <= 200; apart += 10)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(apart) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

export async function middleOf(target: Locator): Promise<Point> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('the target is on the page');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
