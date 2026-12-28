import type { ViewStyle, TextStyle } from 'react-native';

/** Styles that only a browser knows. React Native Web passes them to CSS. */

/** The lines of a title are about equally long. */
export const evenLines = { textWrap: 'balance' } as TextStyle;
/** No single word on the last line, and a word that is longer than the line is broken. */
export const wellBroken = { textWrap: 'pretty', overflowWrap: 'anywhere' } as TextStyle;
/** The browser may not load the page again when a finger pulls down at its top. */
export const ownScroll = { overscrollBehavior: 'contain' } as ViewStyle;
/** Up and down on the slider still scrolls the page. */
export const sidewaysOnly = { touchAction: 'pan-y', cursor: 'grab' } as object;
