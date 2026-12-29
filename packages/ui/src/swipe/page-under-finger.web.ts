import type { PageEnds, SwipeStart } from './swipe';

/** A page can stop a pixel or two short of its end. */
const END_SLACK = 4;
/** A control that takes its own drag: a swipe never starts on one. */
const OWN_DRAG = 'input,select,textarea,[role="slider"],[contenteditable="true"]';

const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';

/** What scrolls between the finger and the frame, and whether it stands at its ends. */
export function pageUnder(target: Element, root: Element): Pick<SwipeStart, 'ends' | 'scrollsSideways'> {
  let ends: PageEnds = { top: true, end: true };
  let scrollsSideways = false;
  for (let node: Element | null = target; node !== null && node !== root; node = node.parentElement) {
    const tall = node.scrollHeight > node.clientHeight + 1;
    const broad = node.scrollWidth > node.clientWidth + 1;
    if (!tall && !broad) continue;
    const { overflowX, overflowY } = getComputedStyle(node);
    if (broad && scrolls(overflowX)) scrollsSideways = true;
    if (tall && scrolls(overflowY))
      ends = {
        top: ends.top && node.scrollTop <= END_SLACK,
        end: ends.end && node.scrollTop + node.clientHeight >= node.scrollHeight - END_SLACK,
      };
  }
  return { ends, scrollsSideways };
}

/** Whether the person is doing something else with this finger: moving a slider, stretching a selection, or looking closer. */
export function isBusyWith(target: Element, root: Element): boolean {
  if (target.closest(OWN_DRAG) !== null || isZoomed()) return true;
  const selection = getSelection();
  return selection !== null && !selection.isCollapsed && root.contains(selection.anchorNode);
}

/** Someone who has zoomed in moves about in the picture with one finger, and that is the browser's. */
export function isZoomed(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1.01;
}
