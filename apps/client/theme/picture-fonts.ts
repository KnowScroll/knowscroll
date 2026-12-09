import { loadAsync, type FontFamilyDefinition } from 'expo-font';
import { setPictureFontLoader, type PictureFontFamily } from '@knowscroll/ui';
import patrickHand from '@knowscroll/design-tokens/fonts/PatrickHand.woff2';
import sourceSerif4 from '@knowscroll/design-tokens/fonts/SourceSerif4.woff2';

/**
 * The fonts of the picture styles, from `packages/design-tokens/fonts/` (OFL, latin subset; each licence travels with its
 * file). They are not in `useFonts` of the root layout: loading them there would delay every screen for fonts only a
 * styled picture draws with. The picture engine asks for a family when a style needs it (`loadPictureFonts`), and this
 * loader, registered once at start-up, brings that family in: registering costs nothing, no file is fetched until then.
 * Source Serif 4 is a variable font (weights 200 to 900); Patrick Hand has one weight, bold is the browser's.
 */
const families: Record<PictureFontFamily, FontFamilyDefinition> = {
  'Source Serif 4': { fontFamily: 'Source Serif 4', fontDefinitions: [{ path: sourceSerif4, weight: '200 900' }] },
  'Patrick Hand': { fontFamily: 'Patrick Hand', fontDefinitions: [{ path: patrickHand, weight: 400 }] },
};

export function registerPictureFonts(): void {
  setPictureFontLoader((family) => loadAsync([families[family]]));
}
