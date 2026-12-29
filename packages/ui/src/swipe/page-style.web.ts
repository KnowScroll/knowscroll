import type { ViewStyle } from 'react-native';

/**
 * Web: up and down belongs to the page and a pinch to the browser, sideways to the frame. `touch-action` counts only on the element
 * that scrolls, so the frame cannot say it. A pull at the top must not load the page again.
 */
export const swipePage = {
  touchAction: 'var(--ks-swipe-page, pan-y pinch-zoom)',
  overscrollBehavior: 'contain',
} as object as ViewStyle;
