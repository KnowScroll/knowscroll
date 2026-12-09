import type { PictureFontFamily } from './types';

/**
 * How the app brings the fonts of the picture styles in. The files are bundled (`packages/design-tokens/fonts/`, OFL, each
 * licence beside its file) and the app, which owns the asset pipeline, knows how to turn them into a loaded font: it
 * registers a loader once (`registerPictureFonts` in the client's `theme/picture-fonts.ts`). Nothing loads until a styled
 * picture asks for a family, so no screen waits for a font it does not draw with, and the reader never calls Google Fonts.
 */
export type PictureFontLoader = (family: PictureFontFamily) => Promise<void>;

let loader: PictureFontLoader | undefined;

/** Registers (or, with `undefined`, removes) the app's loader of the picture fonts. */
export function setPictureFontLoader(next: PictureFontLoader | undefined): void {
  loader = next;
}

/** The registered loader, if the app registered one. */
export function pictureFontLoader(): PictureFontLoader | undefined {
  return loader;
}
