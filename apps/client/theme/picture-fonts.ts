import { loadAsync, type FontFamilyDefinition } from 'expo-font';
import {
  setLivePictureFontSource,
  setPictureFontLoader,
  type LiveFontFace,
  type PictureFontFamily,
} from '@knowscroll/ui';
import bricolageGrotesque from '@knowscroll/design-tokens/fonts/BricolageGrotesque.ttf';
import barlowCondensed500 from '@knowscroll/design-tokens/fonts/BarlowCondensed-500.woff2';
import barlowCondensed600 from '@knowscroll/design-tokens/fonts/BarlowCondensed-600.woff2';
import eduSaBeginner from '@knowscroll/design-tokens/fonts/EduSABeginner.woff2';
import fredoka from '@knowscroll/design-tokens/fonts/Fredoka.woff2';
import nunito from '@knowscroll/design-tokens/fonts/Nunito.woff2';
import oldStandardTt400 from '@knowscroll/design-tokens/fonts/OldStandardTT-400.woff2';
import oldStandardTt700 from '@knowscroll/design-tokens/fonts/OldStandardTT-700.woff2';
import patrickHand from '@knowscroll/design-tokens/fonts/PatrickHand.woff2';
import schoolbell from '@knowscroll/design-tokens/fonts/Schoolbell.woff2';
import sourceSerif4 from '@knowscroll/design-tokens/fonts/SourceSerif4.woff2';

/**
 * The fonts of the picture styles, from `packages/design-tokens/fonts/` (latin subset; each licence travels with its file:
 * OFL, and Apache 2.0 for Schoolbell). They are not in `useFonts` of the root layout: loading them there would delay every
 * screen for fonts only a styled picture draws with. The picture engine asks for a family when a style needs it
 * (`loadPictureFonts`), and this loader, registered once at start-up, brings that family in: registering costs nothing, no
 * file is fetched until then. Source Serif 4, Nunito, Fredoka and Edu SA Beginner are variable fonts (one file, a weight
 * range); Barlow Condensed and Old Standard TT are one file a weight; Patrick Hand and Schoolbell have one weight, bold is
 * the browser's. "Bricolage Grotesque" is the app's own display font (the variable `.ttf` the root layout registers as
 * `BricolageGrotesque`): the same file is registered again under the name the riso style draws with, so no byte is added.
 */
const families: Record<PictureFontFamily, FontFamilyDefinition> = {
  'Source Serif 4': { fontFamily: 'Source Serif 4', fontDefinitions: [{ path: sourceSerif4, weight: '200 900' }] },
  'Patrick Hand': { fontFamily: 'Patrick Hand', fontDefinitions: [{ path: patrickHand, weight: 400 }] },
  'Barlow Condensed': {
    fontFamily: 'Barlow Condensed',
    fontDefinitions: [
      { path: barlowCondensed500, weight: 500 },
      { path: barlowCondensed600, weight: 600 },
    ],
  },
  Schoolbell: { fontFamily: 'Schoolbell', fontDefinitions: [{ path: schoolbell, weight: 400 }] },
  'Bricolage Grotesque': {
    fontFamily: 'Bricolage Grotesque',
    fontDefinitions: [{ path: bricolageGrotesque, weight: '200 800' }],
  },
  'Old Standard TT': {
    fontFamily: 'Old Standard TT',
    fontDefinitions: [
      { path: oldStandardTt400, weight: 400 },
      { path: oldStandardTt700, weight: 700 },
    ],
  },
  Nunito: { fontFamily: 'Nunito', fontDefinitions: [{ path: nunito, weight: '500 800' }] },
  Fredoka: { fontFamily: 'Fredoka', fontDefinitions: [{ path: fredoka, weight: '400 700' }] },
  'Edu SA Beginner': { fontFamily: 'Edu SA Beginner', fontDefinitions: [{ path: eduSaBeginner, weight: '400 700' }] },
};

/** The two faces the live code pictures' pen draws with (the "Ink sketch" pen: handwriting, and a serif for figures). */
const LIVE_FAMILIES: readonly PictureFontFamily[] = ['Patrick Hand', 'Source Serif 4'];

/** The font files the page has registered for a family: the URL and the weight (or range) of each `@font-face` rule. */
function fontFilesOf(family: string): { readonly url: string; readonly weight: string }[] {
  const found: { url: string; weight: string }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // a sheet from another origin cannot be read
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style
        .getPropertyValue('font-family')
        .trim()
        .replace(/^["']|["']$/gu, '');
      const file = /url\((['"]?)([^'")]+)\1\)/u.exec(rule.style.getPropertyValue('src'));
      if (name === family && file?.[2] !== undefined)
        found.push({ url: file[2], weight: rule.style.getPropertyValue('font-weight') || '400' });
    }
  }
  return found;
}

/**
 * The bytes of those two faces, for the sandboxed frame of a live code picture (#895, D-480). The frame has no network and its policy
 * allows fonts only as data, so the page reads the bundled files (same origin, `connect-src 'self'`) and sends the bytes. The same
 * `expo-font` registration as above brings each family in and says where its file is, so no asset is named twice. A file that cannot
 * be read is left out: the picture is drawn with the pen's fallback fonts.
 */
async function liveFontFaces(): Promise<readonly LiveFontFace[]> {
  if (typeof document === 'undefined') return [];
  const faces: LiveFontFace[] = [];
  for (const family of LIVE_FAMILIES) {
    await loadAsync([families[family]]);
    for (const file of fontFilesOf(family)) {
      try {
        // eslint-disable-next-line no-restricted-globals -- A same-origin read of one of the two font files this app bundles, for the live frame; never a model or provider API.
        const response = await fetch(file.url);
        if (response.ok) faces.push({ family, weight: file.weight, data: await response.arrayBuffer() });
      } catch {
        // left out
      }
    }
  }
  return faces;
}

export function registerPictureFonts(): void {
  setPictureFontLoader((family) => loadAsync([families[family]]));
  setLivePictureFontSource(liveFontFaces);
}
