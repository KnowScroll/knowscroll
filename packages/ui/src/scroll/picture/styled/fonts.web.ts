import { pictureFontLoader } from './font-loader';
import type { PictureFontFamily, PictureStyle } from './types';

/** How long a style's fonts may take before its pictures are drawn by today's renderer instead. */
export const PICTURE_FONT_TIMEOUT_MS = 3000;

const requested = new Map<PictureFontFamily, Promise<void>>();
/** The styles whose fonts have loaded in this page: a picture of one is built at once, before its first paint. */
const ready = new Set<string>();

/** Whether a style's fonts have already loaded in this page, so a picture of it needs no waiting to be measured. */
export function pictureFontsAreLoaded(style: PictureStyle): boolean {
  return ready.has(style.id);
}

/** Asks the app's loader for a family once; a failed request is forgotten, so the next picture tries again. */
function request(family: PictureFontFamily): Promise<void> {
  const known = requested.get(family);
  if (known !== undefined) return known;
  const load = pictureFontLoader();
  const started = load === undefined ? Promise.resolve() : load(family);
  const tracked = started.catch((error: unknown) => {
    requested.delete(family);
    throw error;
  });
  requested.set(family, tracked);
  return tracked;
}

/**
 * Loads the fonts a style draws with, and says whether they are usable: every font string the style lists has a face in
 * the document and the face has loaded. Resolves `false`, never throws, when a font fails or takes longer than
 * `timeoutMs` (3 s): the caller then draws with today's renderer.
 */
export async function loadPictureFonts(style: PictureStyle, timeoutMs = PICTURE_FONT_TIMEOUT_MS): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  const work = (async (): Promise<boolean> => {
    await Promise.all(style.fonts.map(request));
    const faces = await Promise.all(style.fontLoad.map((font) => document.fonts.load(font)));
    return faces.every((matched) => matched.length > 0);
  })().catch(() => false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const usable = await Promise.race([work, late]);
  clearTimeout(timer);
  if (usable) ready.add(style.id);
  return usable;
}
