import type { Picture } from './driver.types';
import type { Offset } from './swipe';

const transformOf = ({ x, y }: Offset): string => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;

/** A slide starts at once and comes softly to rest (the standard curve of the motion tokens). */
const EASING = 'cubic-bezier(0.2, 0, 0, 1)';

/**
 * Web: the picture is an element whose transform is written straight to its style. A React render for every move of a finger
 * would cost more than the drawing.
 */
export function pictureOf(element: HTMLElement): Picture {
  let sliding: Animation | undefined;
  const put = (offset: Offset) => {
    sliding?.cancel();
    sliding = undefined;
    // At rest there is no transform at all: it would hold a layer, and take whatever is fixed to the screen inside it along.
    element.style.transform = offset.x === 0 && offset.y === 0 ? '' : transformOf(offset);
  };
  const at = (): Offset => {
    const { transform } = getComputedStyle(element);
    if (transform === '' || transform === 'none') return { x: 0, y: 0 };
    const { m41, m42 } = new DOMMatrixReadOnly(transform);
    return { x: m41, y: m42 };
  };
  return {
    size: () => ({ width: element.offsetWidth, height: element.offsetHeight }),
    at,
    put,
    slide: (to, ms, { from = at(), done } = {}) => {
      put(to);
      if (ms === 0 || (from.x === to.x && from.y === to.y)) {
        done?.();
        return;
      }
      const slide = element.animate([{ transform: transformOf(from) }, { transform: transformOf(to) }], {
        duration: ms,
        easing: EASING,
      });
      sliding = slide;
      slide.onfinish = () => {
        if (sliding !== slide) return;
        sliding = undefined;
        done?.();
      };
    },
  };
}
