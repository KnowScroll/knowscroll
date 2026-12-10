/**
 * The fonts a live code picture draws with, as bytes (#895, D-480). The sandboxed frame has no network and its policy allows
 * fonts only as data, so it cannot ask for a font: the page sends it the files and the frame loads them with `FontFace`. The files
 * are the ones the app bundles (Patrick Hand and Source Serif 4, `packages/design-tokens/fonts/`, the "Ink sketch" pen's two faces).
 * The app owns the asset pipeline, so it registers a source once (`setLivePictureFontSource`, the client's `theme/picture-fonts.ts`);
 * without one the frame draws with the pen's fallback fonts, which the program draws with just the same.
 */

/** One face as the frame loads it: the family name the pen draws with, its weight (or a range) and the file's bytes. */
export interface LiveFontFace {
  readonly family: string;
  readonly weight: string;
  readonly data: ArrayBuffer;
}

export type LiveFontSource = () => Promise<readonly LiveFontFace[]>;

let source: LiveFontSource | undefined;
let loading: Promise<readonly LiveFontFace[]> | undefined;

/** Registers (or, with `undefined`, removes) the app's source of the live pictures' fonts. */
export function setLivePictureFontSource(next: LiveFontSource | undefined): void {
  source = next;
  loading = undefined;
}

/**
 * The faces to send a frame: read once and kept (the bytes do not change), and never a failure: a source that throws or is not
 * registered gives no faces, and the picture is drawn with the fallback fonts.
 */
export function livePictureFonts(): Promise<readonly LiveFontFace[]> {
  if (source === undefined) return Promise.resolve([]);
  loading ??= source().catch((): readonly LiveFontFace[] => {
    loading = undefined;
    return [];
  });
  return loading;
}
