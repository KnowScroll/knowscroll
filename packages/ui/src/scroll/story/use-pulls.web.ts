import { useEffect, useRef, type RefObject } from 'react';
import { scrollableNodeOf } from './scroller';
import { endsOf, pullOf, type PullStart, type PullWay } from './pull';

/** A control that takes its own drag. */
const OWN_DRAG = 'input,select,textarea,[role="slider"],[contenteditable="true"]';

/**
 * Web: listens for pulls past the ends of the page. Only a finger: a mouse drag on the words selects them. Touch events and not pointer
 * events, because the browser takes the vertical move and cancels the pointer.
 */
export function usePulls(scroller: RefObject<unknown>, onPull: (way: PullWay) => void): void {
  const latest = useRef(onPull);
  useEffect(() => {
    latest.current = onPull;
  }, [onPull]);
  useEffect(() => {
    const node = scrollableNodeOf(scroller);
    if (node === null) return undefined;
    let start: PullStart | null = null;
    const begin = (event: TouchEvent) => {
      const [touch] = event.touches;
      const own = event.target instanceof Element && event.target.closest(OWN_DRAG) !== null;
      start =
        touch === undefined || event.touches.length > 1 || own
          ? null
          : {
              x: touch.clientX,
              y: touch.clientY,
              screenWidth: window.innerWidth,
              ...endsOf(node.scrollTop, node.clientHeight, node.scrollHeight),
            };
    };
    const finish = (event: TouchEvent) => {
      const [touch] = event.changedTouches;
      const way = start === null || touch === undefined ? null : pullOf(start, touch.clientX, touch.clientY);
      start = null;
      if (way !== null) latest.current(way);
    };
    const drop = () => {
      start = null;
    };
    node.addEventListener('touchstart', begin, { passive: true });
    node.addEventListener('touchend', finish, { passive: true });
    node.addEventListener('touchcancel', drop, { passive: true });
    return () => {
      node.removeEventListener('touchstart', begin);
      node.removeEventListener('touchend', finish);
      node.removeEventListener('touchcancel', drop);
    };
  }, [scroller]);
}
