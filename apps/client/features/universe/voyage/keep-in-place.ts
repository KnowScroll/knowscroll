import { useEffect, type ComponentRef } from 'react';
import { Platform, type View, type ViewStyle } from 'react-native';

/**
 * Keeps the trial look's stage from scrolling (#995). A box that is only `hidden` still scrolls when the browser brings a
 * focused or clicked button into view, which took the 3D canvas off the screen and paused the frame loop for good.
 */

/**
 * On the web the stage is clipped, not only hidden: a clipped box never scrolls. (`clip` is not in React Native's style
 * types, and a browser without it keeps `hidden`, which {@link useKeepInPlace} backs up.) Null off the web.
 */
export const CLIPPED = Platform.OS === 'web' ? ({ overflow: 'clip' } as unknown as ViewStyle) : null;

/** What {@link keepInPlace} needs of a browser element. */
export interface Scrollable {
  scrollTop: number;
  scrollLeft: number;
  addEventListener(type: 'scroll', listener: () => void): void;
  removeEventListener(type: 'scroll', listener: () => void): void;
}

/**
 * Puts `element` back at 0, 0 whenever it is scrolled, for a browser that does not know `overflow: clip` and for anything
 * else that scrolls a hidden box. The scroll event lands before the next frame, so the canvas is never seen away. Returns
 * the function that stops it.
 */
export function keepInPlace(element: Scrollable): () => void {
  const back = () => {
    element.scrollTop = 0;
    element.scrollLeft = 0;
  };
  element.addEventListener('scroll', back);
  return () => element.removeEventListener('scroll', back);
}

/** {@link keepInPlace} for the stage in `root`, on the web only, while `active`. */
export function useKeepInPlace(root: { readonly current: ComponentRef<typeof View> | null }, active: boolean): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const element = root.current as unknown as Scrollable | null;
    if (!element?.addEventListener) return;
    return keepInPlace(element);
  }, [root, active]);
}
