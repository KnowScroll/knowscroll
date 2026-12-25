import type { FontFamilyDefinition } from 'expo-font';
import { fontFamily, fontWeightRange } from '@knowscroll/design-tokens';
import { bricolageGrotesque, dmMono, instrumentSans } from './app-font-files';

/**
 * The three bundled families from `packages/design-tokens/fonts/` (OFL; each licence travels with
 * its file). The reader never requests Google Fonts. Bricolage Grotesque and Instrument Sans are
 * variable fonts: the web gets their weight ranges as `@font-face` ranges, Android keeps the
 * whole `wght` axis, iOS reads it from the file, so `fontWeight` selects the instance. The web gets
 * them as WOFF2 (`app-font-files.web.ts`), since the first paint waits for all three.
 */
export const fontFamilies: FontFamilyDefinition[] = [
  { fontFamily: fontFamily.display, fontDefinitions: [{ path: bricolageGrotesque, weight: fontWeightRange.display }] },
  { fontFamily: fontFamily.text, fontDefinitions: [{ path: instrumentSans, weight: fontWeightRange.text }] },
  { fontFamily: fontFamily.mono, fontDefinitions: [{ path: dmMono, weight: fontWeightRange.mono }] },
];
