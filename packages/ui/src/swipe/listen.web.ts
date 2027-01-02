import type { SwipeDriver } from './driver.types';
import { isBusyWith, isZoomed, pageUnder } from './page-under-finger.web';
import type { Finger } from './swipe';
import { createWheel } from './wheel';

export interface Listening {
  readonly mouseDrags: boolean;
  readonly wheelTurns: boolean;
  /** Whether a finger that goes down here counts. */
  readonly startsIn: (target: Element) => boolean;
}

/** What `touch-action` is inside the frame while the person has zoomed in: everything is the browser's (`swipePage`). */
const ZOOMED = ['--ks-swipe-screen', '--ks-swipe-page'] as const;

const fingerOf = (event: PointerEvent): Finger => ({ x: event.clientX, y: event.clientY, at: event.timeStamp });

/** The pointer events of one finger. A second finger, or one the browser takes, ends the swipe. */
function followFinger(root: HTMLElement, driver: SwipeDriver, listening: () => Listening) {
  let pointer: number | undefined;
  /** A swipe that ends on a button is not a press of it. */
  let swallowsClick = false;

  const letGo = () => {
    pointer = undefined;
    driver.drop();
  };
  const down = (event: PointerEvent) => {
    // While the picture is still coming in, nobody aims at one of its controls: a quick finger is the next swipe, wherever it lands.
    const isAway = driver.isAway();
    driver.leaveBe();
    // A second finger is a pinch, and the first one is part of it.
    if (!event.isPrimary) {
      letGo();
      return;
    }
    swallowsClick = false;
    const { mouseDrags, startsIn } = listening();
    const { target } = event;
    const counts = event.button === 0 && (event.pointerType === 'touch' || mouseDrags);
    if (!counts || !(target instanceof Element) || !(isAway || startsIn(target)) || isBusyWith(target, root)) {
      letGo();
      return;
    }
    pointer = event.pointerId;
    driver.begin({
      finger: fingerOf(event),
      screenWidth: window.innerWidth,
      size: { width: root.clientWidth, height: root.clientHeight },
      ...pageUnder(target, root),
    });
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    const followed = driver.isFollowing();
    driver.move(fingerOf(event));
    // Only once it is a swipe: a tap must still reach the button under it.
    if (!followed && driver.isFollowing()) root.setPointerCapture(event.pointerId);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = undefined;
    swallowsClick = driver.isFollowing();
    driver.release(fingerOf(event));
  };
  const cancel = (event: PointerEvent) => {
    if (event.pointerId === pointer) letGo();
  };
  // A touch belongs to whatever it went down on. When the frame takes it over, that element loses it, and its event comes past here
  // too: it is not ours (#1106).
  const lost = (event: PointerEvent) => {
    if (event.target === root) cancel(event);
  };
  const click = (event: MouseEvent) => {
    // `detail` is 0 for the click of a key.
    if (!swallowsClick || event.detail === 0) return;
    swallowsClick = false;
    event.preventDefault();
    event.stopPropagation();
  };
  return { down, move, up, cancel, lost, click };
}

/**
 * Web: hands the fingers on the frame to the driver. Pointer events say where a finger is; one touch event is needed besides,
 * because only `touchmove` can keep a page still that is pulled past its end.
 */
export function listenTo(root: HTMLElement, driver: SwipeDriver, listening: () => Listening): () => void {
  const finger = followFinger(root, driver, listening);
  const wheel = createWheel();
  const stop = new AbortController();
  const { signal } = stop;

  const hold = (event: TouchEvent) => {
    if (event.cancelable && event.touches.length === 1 && driver.holdsPage()) event.preventDefault();
  };
  const roll = (event: WheelEvent) => {
    // With Ctrl it is a zoom.
    if (!listening().wheelTurns || event.ctrlKey || event.deltaY === 0 || !(event.target instanceof Element)) return;
    const { ends } = pageUnder(event.target, root);
    if (event.deltaY > 0 ? !ends.end : !ends.top) return;
    event.preventDefault();
    const way = wheel(event.deltaY, event.timeStamp);
    if (way !== undefined) driver.go(way);
  };
  const zoom = () => {
    for (const name of ZOOMED) {
      if (isZoomed()) root.style.setProperty(name, 'auto');
      else root.style.removeProperty(name);
    }
  };

  root.addEventListener('pointerdown', finger.down, { signal });
  root.addEventListener('pointermove', finger.move, { signal });
  root.addEventListener('pointerup', finger.up, { signal });
  root.addEventListener('pointercancel', finger.cancel, { signal });
  root.addEventListener('lostpointercapture', finger.lost, { signal });
  root.addEventListener('touchmove', hold, { signal, passive: false });
  root.addEventListener('click', finger.click, { signal, capture: true });
  // Whoever reads on, with the wheel or a key, needs no hint.
  root.addEventListener('wheel', driver.leaveBe, { signal, passive: true });
  window.addEventListener('keydown', driver.leaveBe, { signal, capture: true });
  root.addEventListener('wheel', roll, { signal, passive: false });
  window.visualViewport?.addEventListener('resize', zoom, { signal });
  return () => stop.abort();
}
