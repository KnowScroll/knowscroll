import type { PictureStyle } from './types';

/** Native has no styled pictures yet: no font is loaded and the answer is no, so a caller falls back. */
export function loadPictureFonts(_style: PictureStyle, _timeoutMs?: number): Promise<boolean> {
  return Promise.resolve(false);
}
