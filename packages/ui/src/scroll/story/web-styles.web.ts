import { webStyle } from '../../display/web-only';

/** Styles that only a browser knows. React Native Web passes them to CSS. */

/** The lines of a title are about equally long. */
export const evenLines = webStyle({ textWrap: 'balance' });
/** No single word on the last line, and a word that is longer than the line is broken. */
export const wellBroken = webStyle({ textWrap: 'pretty', overflowWrap: 'anywhere' });
/** Up and down on the slider still scrolls the page. */
export const sidewaysOnly = webStyle({ touchAction: 'pan-y', cursor: 'grab' });
