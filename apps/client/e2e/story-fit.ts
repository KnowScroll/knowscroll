/** What the overlap check asks the page (`gallery-story-fit.spec.ts`). Each function runs in the browser, so it may use nothing from outside itself. */

/**
 * The paragraph that is read now, and how far down something opaque lies over the words that have been read: the picture, or at the end
 * the ground of the top row where the picture stands beside them. 0 when nothing does.
 */
export interface Reading {
  readonly id: string;
  readonly pictureTo: number;
}

/** What is wrong on the screen now, in words. */
export async function faultsNow(reading: Reading | undefined): Promise<string[]> {
  interface Box {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  }
  interface Piece {
    readonly name: string;
    readonly node: Element;
    readonly boxes: readonly Box[];
  }
  // The page has taken the jump in, the picture and the controls have been placed, and the browser has drawn them.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const { innerWidth: width, innerHeight: height } = window;
  const root = document.querySelector('[data-testid="story-reader"], [data-testid="story-cover"]')!;

  const opacityOf = (node: Element): number => {
    let opacity = 1;
    for (let each: Element | null = node; each !== null; each = each.parentElement)
      opacity *= Number(getComputedStyle(each).opacity);
    return opacity;
  };
  /** Words for a screen reader alone lie in a box of one pixel. */
  const isForEars = (node: Element) => node.closest('[data-testid]') !== null && node.clientWidth <= 1;
  const seen = (box: Box) => box.right > 0 && box.left < width && box.bottom > 0 && box.top < height;
  /** Each line of the words, as high as its line height: the box a browser gives is as high as the font could be. */
  const linesIn = (node: Element): Box[] => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const line = Number.parseFloat(getComputedStyle(node).lineHeight);
    return [...range.getClientRects()]
      .filter((box) => box.width > 1 && box.height > 1)
      .map(({ left, right, top, bottom, height: high }) => {
        const over = Math.max(0, (high - line) / 2);
        return { left, right, top: top + over, bottom: bottom - over };
      });
  };
  /** Words that have been read slide away behind the picture. A quotation stands before it. */
  const uncovered = (node: Element, box: Box): Box => {
    const row = node.closest('[data-ks-words]');
    if (row === null || row.getAttribute('data-ks-words') === 'quote') return box;
    return { left: box.left, right: box.right, bottom: box.bottom, top: Math.max(box.top, reading?.pictureTo ?? 0) };
  };
  /** The title in the row at the top is one line and may end in dots: the whole of it is on the cover. */
  const isShortened = (node: Element) => getComputedStyle(node).textOverflow === 'ellipsis';

  const texts: Piece[] = [...root.querySelectorAll('div[dir="auto"], h1, h2')]
    .filter((node) => !isForEars(node) && opacityOf(node) > 0.1)
    .map((node) => ({ name: `"${(node.textContent ?? '').slice(0, 24)}"`, node, boxes: linesIn(node) }));
  const controls: Piece[] = [...root.querySelectorAll('button, [role="button"], [role="slider"]')]
    .filter((node) => opacityOf(node) > 0.1 && node.getAttribute('data-testid') !== 'story-next')
    .map((node) => ({
      name: `the control ${node.getAttribute('aria-label') ?? ''}`,
      node,
      boxes: [node.getBoundingClientRect()],
    }));
  const pieces = [...texts, ...controls].map((piece) => ({
    ...piece,
    boxes: piece.boxes
      .filter(seen)
      .map((box) => uncovered(piece.node, box))
      .filter((box) => box.bottom > box.top),
  }));

  const faults: string[] = [];
  const touch = (one: Box, two: Box) =>
    Math.min(one.right, two.right) - Math.max(one.left, two.left) > 1 &&
    Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 1;
  pieces.forEach((one, at) => {
    for (const two of pieces.slice(at + 1)) {
      if (one.node.contains(two.node) || two.node.contains(one.node)) continue;
      if (one.boxes.some((box) => two.boxes.some((other) => touch(box, other))))
        faults.push(`${one.name} touches ${two.name}`);
    }
  });
  for (const { name, node, boxes } of pieces) {
    if (isShortened(node)) continue;
    if (boxes.some((box) => box.left < -0.5 || box.right > width + 0.5)) faults.push(`${name} leaves the side`);
    if (node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== 'visible')
      faults.push(`${name} is cut off at the side`);
  }
  return faults;
}

/** How far the words of a paragraph reach out of the screen, at the top and at the foot. 0 when they are all there. */
export function outside(node: Element): { above: number; below: number } {
  const range = document.createRange();
  range.selectNodeContents(node);
  const { top, bottom } = range.getBoundingClientRect();
  return { above: Math.max(0, Math.round(-top)), below: Math.max(0, Math.round(bottom - window.innerHeight)) };
}

/** How a title breaks: its lines, and how many of its words stand on the last one. */
export function lastLineOf(node: Element): { lines: number; words: number; wordsOnLast: number } {
  const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode() as Text;
  const range = document.createRange();
  const tops = [...text.data.matchAll(/[^\s\u00a0]+/g)].map((word) => {
    range.setStart(text, word.index);
    range.setEnd(text, word.index + word[0].length);
    return Math.round([...range.getClientRects()].at(-1)!.top);
  });
  const lines = [...new Set(tops)];
  return { lines: lines.length, words: tops.length, wordsOnLast: tops.filter((top) => top === lines.at(-1)).length };
}
